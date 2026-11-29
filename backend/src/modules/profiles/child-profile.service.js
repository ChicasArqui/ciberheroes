const mongoose = require('mongoose');
const ChildProfile = require('./child-profile.model');
const Guardian = require('../auth/guardian.model');
const {
  hashPassword,
  verifyPassword
} = require('../auth/password.service');
const { CHILD_AVATAR_IDS } = require('./child-profile.constants');

const PIN_PATTERN = /^\d{6}$/;

function createServiceError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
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

  const existingProfiles = await ChildProfile.find({ familyId })
    .select('+pinHash');

  for (const existingProfile of existingProfiles) {
    if (await verifyPassword(temporaryPin, existingProfile.pinHash)) {
      throw createServiceError('DUPLICATE_TEMPORARY_PIN');
    }
  }

  const pinHash = await hashPassword(temporaryPin);

  const profile = await ChildProfile.create({
    familyId,
    nickname: nickname.trim(),
    avatarId: avatarId.trim(),
    pinHash,
    mustChangePin: true
  });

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
  { nickname, avatarId } = {}
) {
  if (!mongoose.isValidObjectId(profileId)) {
    throw createServiceError('INVALID_PROFILE_ID');
  }

  const familyId = await getGuardianFamilyId(guardianId);

  if (!familyId) {
    throw createServiceError('FAMILY_NOT_FOUND');
  }

  const updates = {};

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

  if (Object.keys(updates).length === 0) {
    throw createServiceError('NO_PROFILE_CHANGES');
  }

  const profile = await ChildProfile.findOneAndUpdate(
    { _id: profileId, familyId },
    { $set: updates },
    { new: true, runValidators: true }
  )
    .select('_id nickname avatarId mustChangePin createdAt updatedAt')
    .lean();

  if (!profile) {
    throw createServiceError('PROFILE_NOT_FOUND');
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
