const { createHmac } = require('node:crypto');
const mongoose = require('mongoose');
const ChildProfile = require('./child-profile.model');
const Guardian = require('../auth/guardian.model');
const {
  hashPassword,
  verifyPassword
} = require('../auth/password.service');
const { CHILD_AVATAR_IDS } = require('./child-profile.constants');

const PIN_PATTERN = /^\d{6}$/;
const TEMPORARY_PIN_LIFETIME_MS = 24 * 60 * 60 * 1000;
const TEMPORARY_PIN_INDEX = 'uniq_family_active_temporary_pin';

function createServiceError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function validateTemporaryPin(temporaryPin, confirmationPin) {
  if (typeof temporaryPin !== 'string' || !PIN_PATTERN.test(temporaryPin)) {
    throw createServiceError('INVALID_TEMPORARY_PIN');
  }

  if (
    typeof confirmationPin !== 'string' ||
    !PIN_PATTERN.test(confirmationPin)
  ) {
    throw createServiceError('INVALID_TEMPORARY_PIN');
  }

  if (temporaryPin !== confirmationPin) {
    throw createServiceError('TEMPORARY_PIN_MISMATCH');
  }
}

function getTemporaryPinExpiresAt() {
  return new Date(Date.now() + TEMPORARY_PIN_LIFETIME_MS);
}

function getTemporaryPinFingerprint(familyId, temporaryPin) {
  const secret = process.env.CHILD_TEMPORARY_PIN_HMAC_SECRET || process.env.SESSION_SECRET;
  if (typeof secret !== 'string' || secret.length < 32) {
    throw createServiceError('TEMPORARY_PIN_UNIQUENESS_UNAVAILABLE');
  }

  return createHmac('sha256', secret)
    .update(JSON.stringify([String(familyId), temporaryPin]))
    .digest('hex');
}

async function releaseExpiredTemporaryPinReservations(familyId, now) {
  await ChildProfile.updateMany(
    {
      familyId,
      mustChangePin: true,
      temporaryPinFingerprint: { $type: 'string' },
      temporaryPinExpiresAt: { $lte: now }
    },
    { $unset: { temporaryPinFingerprint: 1 } }
  );
}

function isTemporaryPinIndexConflict(error) {
  return error?.code === 11000 && (
    error.keyPattern?.temporaryPinFingerprint ||
    String(error.message).includes(TEMPORARY_PIN_INDEX)
  );
}

async function assertTemporaryPinIsUnique(
  familyId,
  temporaryPin,
  excludedProfileId,
  now
) {
  const filter = {
    familyId,
    mustChangePin: true,
    temporaryPinExpiresAt: { $gt: now },
    ...(excludedProfileId ? { _id: { $ne: excludedProfileId } } : {})
  };
  const existingProfiles = await ChildProfile.find(filter).select('+pinHash');

  for (const existingProfile of existingProfiles) {
    if (await verifyPassword(temporaryPin, existingProfile.pinHash)) {
      throw createServiceError('DUPLICATE_TEMPORARY_PIN');
    }
  }
}

async function createProfileWithPinReservation(profileData, familyId) {
  try {
    return await ChildProfile.create(profileData);
  } catch (error) {
    if (!isTemporaryPinIndexConflict(error)) throw error;

    await releaseExpiredTemporaryPinReservations(familyId, new Date());
    try {
      return await ChildProfile.create(profileData);
    } catch (retryError) {
      if (isTemporaryPinIndexConflict(retryError)) {
        throw createServiceError('DUPLICATE_TEMPORARY_PIN');
      }
      throw retryError;
    }
  }
}

async function getGuardianFamilyId(guardianId) {
  const guardian = await Guardian.findById(guardianId).select('familyId');

  return guardian?.familyId || null;
}

async function listChildProfiles(guardianId) {
  const familyId = await getGuardianFamilyId(guardianId);

  if (!familyId) return [];

  return ChildProfile.find({ familyId })
    .select('_id nickname avatarId mustChangePin createdAt updatedAt')
    .sort({ createdAt: 1 })
    .lean();
}

async function createChildProfile(
  guardianId,
  { nickname, avatarId, temporaryPin, confirmationPin } = {}
) {
  const familyId = await getGuardianFamilyId(guardianId);

  if (!familyId) {
    throw createServiceError('FAMILY_NOT_FOUND');
  }

  if (
    typeof nickname !== 'string' ||
    nickname.trim().length < 2 ||
    nickname.trim().length > 20
  ) {
    throw createServiceError('INVALID_NICKNAME');
  }

  if (
    typeof avatarId !== 'string' ||
    !CHILD_AVATAR_IDS.includes(avatarId.trim())
  ) {
    throw createServiceError('INVALID_AVATAR');
  }

  validateTemporaryPin(temporaryPin, confirmationPin);
  const fingerprint = getTemporaryPinFingerprint(familyId, temporaryPin);
  const checkTime = new Date();
  await releaseExpiredTemporaryPinReservations(familyId, checkTime);
  await assertTemporaryPinIsUnique(familyId, temporaryPin, null, checkTime);

  const pinHash = await hashPassword(temporaryPin);
  const expiresAt = getTemporaryPinExpiresAt();

  const profile = await createProfileWithPinReservation({
    familyId,
    nickname: nickname.trim(),
    avatarId: avatarId.trim(),
    pinHash,
    mustChangePin: true,
    temporaryPinExpiresAt: expiresAt,
    temporaryPinFingerprint: fingerprint,
    authVersion: 0,
    profileVersion: 0
  }, familyId);

  return {
    id: profile._id,
    nickname: profile.nickname,
    avatarId: profile.avatarId,
    mustChangePin: profile.mustChangePin
  };
}

async function updateChildProfile(
  guardianId,
  profileId,
  { nickname, avatarId, temporaryPin, confirmationPin } = {}
) {
  if (!mongoose.isValidObjectId(profileId)) {
    throw createServiceError('INVALID_PROFILE_ID');
  }

  const familyId = await getGuardianFamilyId(guardianId);

  if (!familyId) {
    throw createServiceError('FAMILY_NOT_FOUND');
  }

  const existingProfile = await ChildProfile.findOne({
    _id: profileId,
    familyId
  }).select('_id profileVersion').lean();

  if (!existingProfile) {
    throw createServiceError('PROFILE_NOT_FOUND');
  }

  const updates = {};
  const resetTemporaryPin = temporaryPin !== undefined || confirmationPin !== undefined;

  if (nickname !== undefined) {
    if (
      typeof nickname !== 'string' ||
      nickname.trim().length < 2 ||
      nickname.trim().length > 20
    ) {
      throw createServiceError('INVALID_NICKNAME');
    }

    updates.nickname = nickname.trim();
  }

  if (avatarId !== undefined) {
    if (
      typeof avatarId !== 'string' ||
      !CHILD_AVATAR_IDS.includes(avatarId.trim())
    ) {
      throw createServiceError('INVALID_AVATAR');
    }

    updates.avatarId = avatarId.trim();
  }

  if (resetTemporaryPin) {
    validateTemporaryPin(temporaryPin, confirmationPin);
    const fingerprint = getTemporaryPinFingerprint(familyId, temporaryPin);
    const checkTime = new Date();
    await releaseExpiredTemporaryPinReservations(familyId, checkTime);
    await assertTemporaryPinIsUnique(
      familyId,
      temporaryPin,
      profileId,
      checkTime
    );

    updates.pinHash = await hashPassword(temporaryPin);
    updates.mustChangePin = true;
    updates.temporaryPinExpiresAt = getTemporaryPinExpiresAt();
    updates.temporaryPinFingerprint = fingerprint;
  }

  if (Object.keys(updates).length === 0) {
    throw createServiceError('NO_PROFILE_CHANGES');
  }

  const profileVersion = existingProfile.profileVersion ?? 0;
  const profileFilter = {
    _id: profileId,
    familyId,
    ...(existingProfile.profileVersion === undefined
      ? { $or: [{ profileVersion: 0 }, { profileVersion: { $exists: false } }] }
      : { profileVersion })
  };
  const update = {
    $set: updates,
    $inc: { profileVersion: 1, ...(resetTemporaryPin ? { authVersion: 1 } : {}) }
  };
  const updateOptions = { new: true, runValidators: true };
  let profile;

  try {
    profile = await ChildProfile.findOneAndUpdate(
      profileFilter, update, updateOptions
    ).select('_id nickname avatarId mustChangePin createdAt updatedAt').lean();
  } catch (error) {
    if (!resetTemporaryPin || !isTemporaryPinIndexConflict(error)) throw error;
    await releaseExpiredTemporaryPinReservations(familyId, new Date());
    try {
      profile = await ChildProfile.findOneAndUpdate(
        profileFilter, update, updateOptions
      ).select('_id nickname avatarId mustChangePin createdAt updatedAt').lean();
    } catch (retryError) {
      if (isTemporaryPinIndexConflict(retryError)) {
        throw createServiceError('DUPLICATE_TEMPORARY_PIN');
      }
      throw retryError;
    }
  }

  if (!profile) {
    const stillExists = await ChildProfile.exists({ _id: profileId, familyId });
    if (!stillExists) throw createServiceError('PROFILE_NOT_FOUND');
    throw createServiceError('PROFILE_UPDATE_CONFLICT');
  }

  return {
    id: profile._id,
    nickname: profile.nickname,
    avatarId: profile.avatarId,
    mustChangePin: profile.mustChangePin
  };
}

async function deleteChildProfile(guardianId, profileId) {
  if (!mongoose.isValidObjectId(profileId)) throw createServiceError('INVALID_PROFILE_ID');
  const familyId = await getGuardianFamilyId(guardianId);
  if (!familyId) throw createServiceError('FAMILY_NOT_FOUND');
  const profile = await ChildProfile.findOneAndDelete({ _id: profileId, familyId }).select('_id').lean();
  if (!profile) throw createServiceError('PROFILE_NOT_FOUND');
  return { id: profile._id };
}

module.exports = {
  listChildProfiles,
  createChildProfile,
  updateChildProfile,
  deleteChildProfile
};
