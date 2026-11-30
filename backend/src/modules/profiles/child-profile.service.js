const mongoose = require('mongoose');
const ChildProfile = require('./child-profile.model');
const Guardian = require('../auth/guardian.model');
const {
  hashPassword
} = require('../auth/password.service');
const { CHILD_AVATAR_IDS } = require('./child-profile.constants');

const PIN_PATTERN = /^\d{6}$/;
const TEMPORARY_PIN_LIFETIME_MS = 24 * 60 * 60 * 1000;
const KNOWN_SERVICE_ERRORS = new Set([
  'FAMILY_NOT_FOUND',
  'INVALID_AVATAR',
  'INVALID_NICKNAME',
  'INVALID_PROFILE_ID',
  'INVALID_TEMPORARY_PIN',
  'NICKNAME_ALREADY_EXISTS',
  'NO_PROFILE_CHANGES',
  'PROFILE_NOT_FOUND',
  'PROFILE_RATE_LIMIT_UNAVAILABLE',
  'PROFILE_STORAGE_UNAVAILABLE',
  'PROFILE_UPDATE_CONFLICT',
  'TEMPORARY_PIN_MISMATCH',
  'TOO_MANY_REQUESTS'
]);

function createServiceError(code, details = {}) {
  const error = new Error(code);
  error.code = code;
  Object.assign(error, details);
  return error;
}

function normalizeNickname(nickname) {
  return nickname.trim().toLowerCase();
}

function validateNickname(nickname) {
  if (
    typeof nickname !== 'string' ||
    nickname.trim().length < 2 ||
    nickname.trim().length > 20
  ) {
    throw createServiceError('INVALID_NICKNAME');
  }
}

function validateAvatar(avatarId) {
  if (
    typeof avatarId !== 'string' ||
    !CHILD_AVATAR_IDS.includes(avatarId.trim())
  ) {
    throw createServiceError('INVALID_AVATAR');
  }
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

function isNicknameIndexConflict(error) {
  return error?.code === 11000 && (
    error.keyPattern?.nicknameNormalized ||
    String(error.message).includes('uniq_active_family_nickname_normalized')
  );
}

async function getGuardianFamilyId(guardianId) {
  const guardian = await Guardian.findById(guardianId).select('familyId');
  return guardian?.familyId || null;
}

async function reserveRateLimit(rateLimiter, operation, identifier) {
  if (!rateLimiter) return null;

  let result;
  try {
    result = await rateLimiter.consume(operation, String(identifier));
  } catch {
    throw createServiceError('PROFILE_RATE_LIMIT_UNAVAILABLE');
  }

  if (!result.allowed) {
    throw createServiceError('TOO_MANY_REQUESTS', {
      retryAfter: result.retryAfter
    });
  }

  return result.reservation;
}

async function runWithRateLimit(
  rateLimiter,
  operation,
  identifier,
  action
) {
  const reservation = await reserveRateLimit(
    rateLimiter,
    operation,
    identifier
  );

  try {
    return await action();
  } catch (error) {
    if (
      reservation &&
      !KNOWN_SERVICE_ERRORS.has(error.code)
    ) {
      try {
        await rateLimiter.refund(reservation);
      } catch (refundError) {
        console.error(
          'No se pudo devolver el cupo de perfiles del Guardián.',
          refundError
        );
        throw createServiceError('PROFILE_RATE_LIMIT_UNAVAILABLE');
      }
      throw createServiceError('PROFILE_STORAGE_UNAVAILABLE', { cause: error });
    }

    throw error;
  }
}

function toProfileDto(profile) {
  return {
    id: String(profile._id),
    nickname: profile.nickname,
    avatarId: profile.avatarId,
    mustChangePin: profile.mustChangePin
  };
}

async function listChildProfiles(guardianId) {
  const familyId = await getGuardianFamilyId(guardianId);

  if (!familyId) return [];

  const profiles = await ChildProfile.find({ familyId, active: true })
    .select('_id nickname avatarId mustChangePin createdAt updatedAt')
    .sort({ createdAt: 1 })
    .lean();

  return profiles.map(toProfileDto);
}

async function createChildProfile(
  guardianId,
  { nickname, avatarId, temporaryPin, confirmationPin } = {},
  rateLimiter
) {
  const familyId = await getGuardianFamilyId(guardianId);

  if (!familyId) {
    throw createServiceError('FAMILY_NOT_FOUND');
  }

  validateNickname(nickname);
  validateAvatar(avatarId);
  validateTemporaryPin(temporaryPin, confirmationPin);

  return runWithRateLimit(
    rateLimiter,
    'create',
    guardianId,
    async () => {
      const pinHash = await hashPassword(temporaryPin);
      let profile;

      try {
        profile = await ChildProfile.create({
          familyId,
          nickname: nickname.trim(),
          nicknameNormalized: normalizeNickname(nickname),
          avatarId: avatarId.trim(),
          pinHash,
          mustChangePin: true,
          temporaryPinExpiresAt: getTemporaryPinExpiresAt(),
          active: true,
          pinVersion: 1,
          authVersion: 0,
          profileVersion: 0
        });
      } catch (error) {
        if (isNicknameIndexConflict(error)) {
          throw createServiceError('NICKNAME_ALREADY_EXISTS');
        }
        throw error;
      }

      return toProfileDto(profile);
    }
  );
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
  if (!familyId) throw createServiceError('FAMILY_NOT_FOUND');

  const existingProfile = await ChildProfile.findOne({
    _id: profileId,
    familyId,
    active: true
  }).select('_id profileVersion').lean();

  if (!existingProfile) {
    throw createServiceError('PROFILE_NOT_FOUND');
  }

  const updates = {};

  if (nickname !== undefined) {
    validateNickname(nickname);
    updates.nickname = nickname.trim();
    updates.nicknameNormalized = normalizeNickname(nickname);
  }

  if (avatarId !== undefined) {
    validateAvatar(avatarId);
    updates.avatarId = avatarId.trim();
  }

  if (Object.keys(updates).length === 0) {
    throw createServiceError('NO_PROFILE_CHANGES');
  }

  const profileFilter = {
    _id: profileId,
    familyId,
    active: true,
    ...(existingProfile.profileVersion === undefined
      ? { $or: [{ profileVersion: 0 }, { profileVersion: { $exists: false } }] }
      : { profileVersion: existingProfile.profileVersion })
  };
  let profile;

  try {
    profile = await ChildProfile.findOneAndUpdate(
      profileFilter,
      {
        $set: updates,
        $inc: { profileVersion: 1 }
      },
      { new: true, runValidators: true }
    ).select('_id nickname avatarId mustChangePin').lean();
  } catch (error) {
    if (isNicknameIndexConflict(error)) {
      throw createServiceError('NICKNAME_ALREADY_EXISTS');
    }
    throw error;
  }

  if (!profile) {
    const stillExists = await ChildProfile.exists({
      _id: profileId,
      familyId,
      active: true
    });
    if (!stillExists) throw createServiceError('PROFILE_NOT_FOUND');
    throw createServiceError('PROFILE_UPDATE_CONFLICT');
  }

  return toProfileDto(profile);
}

async function resetChildProfilePin(
  guardianId,
  profileId,
  { temporaryPin, confirmationPin } = {},
  rateLimiter
) {
  if (!mongoose.isValidObjectId(profileId)) {
    throw createServiceError('INVALID_PROFILE_ID');
  }

  const familyId = await getGuardianFamilyId(guardianId);
  if (!familyId) throw createServiceError('FAMILY_NOT_FOUND');
  validateTemporaryPin(temporaryPin, confirmationPin);

  const existingProfile = await ChildProfile.findOne({
    _id: profileId,
    familyId,
    active: true
  }).select('_id profileVersion').lean();

  if (!existingProfile) {
    throw createServiceError('PROFILE_NOT_FOUND');
  }

  return runWithRateLimit(
    rateLimiter,
    'reset',
    profileId,
    async () => {
      const profileFilter = {
        _id: profileId,
        familyId,
        active: true,
        ...(existingProfile.profileVersion === undefined
          ? { $or: [{ profileVersion: 0 }, { profileVersion: { $exists: false } }] }
          : { profileVersion: existingProfile.profileVersion })
      };
      const pinHash = await hashPassword(temporaryPin);
      const profile = await ChildProfile.findOneAndUpdate(
        profileFilter,
        {
          $set: {
            pinHash,
            mustChangePin: true,
            temporaryPinExpiresAt: getTemporaryPinExpiresAt()
          },
          $inc: {
            profileVersion: 1,
            pinVersion: 1
          }
        },
        { new: true, runValidators: true }
      ).select('_id nickname avatarId mustChangePin').lean();

      if (!profile) {
        const stillExists = await ChildProfile.exists({
          _id: profileId,
          familyId,
          active: true
        });
        if (!stillExists) throw createServiceError('PROFILE_NOT_FOUND');
        throw createServiceError('PROFILE_UPDATE_CONFLICT');
      }

      return toProfileDto(profile);
    }
  );
}

async function deleteChildProfile(guardianId, profileId) {
  if (!mongoose.isValidObjectId(profileId)) {
    throw createServiceError('INVALID_PROFILE_ID');
  }

  const familyId = await getGuardianFamilyId(guardianId);
  if (!familyId) throw createServiceError('FAMILY_NOT_FOUND');

  const profile = await ChildProfile.findOneAndUpdate(
    { _id: profileId, familyId, active: true },
    {
      $set: { active: false },
      $unset: { temporaryPinExpiresAt: 1 },
      $inc: { pinVersion: 1, profileVersion: 1 }
    },
    { new: true }
  ).select('_id').lean();

  if (!profile) throw createServiceError('PROFILE_NOT_FOUND');
  return { id: profile._id };
}

module.exports = {
  listChildProfiles,
  createChildProfile,
  updateChildProfile,
  resetChildProfilePin,
  deleteChildProfile
};
