const mongoose = require('mongoose');
const ChildProfile = require('./child-profile.model');
const Guardian = require('../auth/guardian.model');
const {
  hashPassword
} = require('../auth/password.service');
const { CHILD_AVATAR_IDS } = require('./child-profile.constants');
const {
  validateAccessoryForAvatar
} = require('./child-accessory.service');

const PIN_PATTERN = /^\d{6}$/;
const ACCESSORY_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const PERSONALIZATION_FIELDS = new Set([
  'nickname',
  'avatarId',
  'scale',
  'equippedAccessoryId',
  'equippedAccessoryPosition'
]);
const CHILD_PROFILE_SCALES = new Set([0.8, 1, 1.2]);
const ACCESSORY_POSITION_BOUNDS = Object.freeze({ min: 5, max: 95 });
const DEFAULT_ACCESSORY_POSITION = Object.freeze({ x: 50, y: 25 });
const TEMPORARY_PIN_LIFETIME_MS = 24 * 60 * 60 * 1000;
const KNOWN_SERVICE_ERRORS = new Set([
  'ACCESSORY_CATALOG_UNAVAILABLE',
  'ACCESSORY_NOT_OWNED',
  'FAMILY_NOT_FOUND',
  'INCOMPATIBLE_ACCESSORY',
  'INVALID_INPUT',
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

function validatePersonalizationInput(input) {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).length === 0 ||
    Object.keys(input).some((field) => !PERSONALIZATION_FIELDS.has(field))
  ) {
    throw createServiceError('INVALID_INPUT');
  }

  const updates = {};
  if (Object.hasOwn(input, 'nickname')) {
    try {
      validateNickname(input.nickname);
    } catch (error) {
      if (error.code === 'INVALID_NICKNAME') {
        throw createServiceError('INVALID_INPUT');
      }
      throw error;
    }
    updates.nickname = input.nickname.trim();
    updates.nicknameNormalized = normalizeNickname(input.nickname);
  }

  if (Object.hasOwn(input, 'avatarId')) {
    try {
      validateAvatar(input.avatarId);
    } catch (error) {
      if (error.code === 'INVALID_AVATAR') {
        throw createServiceError('INVALID_INPUT');
      }
      throw error;
    }
    updates.avatarId = input.avatarId.trim();
  }

  if (Object.hasOwn(input, 'scale')) {
    if (!CHILD_PROFILE_SCALES.has(input.scale)) {
      throw createServiceError('INVALID_INPUT');
    }
    updates.scale = input.scale;
  }

  if (Object.hasOwn(input, 'equippedAccessoryId')) {
    const { equippedAccessoryId } = input;
    if (
      equippedAccessoryId !== null &&
      (
        typeof equippedAccessoryId !== 'string' ||
        !ACCESSORY_ID_PATTERN.test(equippedAccessoryId)
      )
    ) {
      throw createServiceError('INVALID_INPUT');
    }
    updates.equippedAccessoryId = equippedAccessoryId;
  }

  if (Object.hasOwn(input, 'equippedAccessoryPosition')) {
    const position = input.equippedAccessoryPosition;
    if (
      !position ||
      typeof position !== 'object' ||
      Array.isArray(position) ||
      Object.keys(position).length !== 2 ||
      !Number.isFinite(position.x) ||
      !Number.isFinite(position.y) ||
      position.x < ACCESSORY_POSITION_BOUNDS.min ||
      position.x > ACCESSORY_POSITION_BOUNDS.max ||
      position.y < ACCESSORY_POSITION_BOUNDS.min ||
      position.y > ACCESSORY_POSITION_BOUNDS.max
    ) {
      throw createServiceError('INVALID_INPUT');
    }
    updates.equippedAccessoryPosition = {
      x: position.x,
      y: position.y
    };
  }

  return updates;
}

function toPersonalizationDto(profile) {
  const position = profile.equippedAccessoryPosition ?? DEFAULT_ACCESSORY_POSITION;
  return {
    id: String(profile._id),
    nickname: profile.nickname,
    avatarId: profile.avatarId,
    scale: profile.scale ?? 1,
    equippedAccessoryId: profile.equippedAccessoryId ?? null,
    equippedAccessoryPosition: {
      x: position.x ?? DEFAULT_ACCESSORY_POSITION.x,
      y: position.y ?? DEFAULT_ACCESSORY_POSITION.y
    }
  };
}

async function getChildPersonalization(profileId) {
  if (!mongoose.isValidObjectId(profileId)) {
    throw createServiceError('INVALID_PROFILE_ID');
  }

  const profile = await ChildProfile.findOne({
    _id: profileId,
    active: true
  })
    .select('_id nickname avatarId scale equippedAccessoryId equippedAccessoryPosition')
    .lean();

  if (!profile) throw createServiceError('PROFILE_NOT_FOUND');
  return toPersonalizationDto(profile);
}

async function updateChildPersonalization(profileId, input) {
  const updates = validatePersonalizationInput(input);
  if (!mongoose.isValidObjectId(profileId)) {
    throw createServiceError('INVALID_PROFILE_ID');
  }

  const existingProfile = await ChildProfile.findOne({
    _id: profileId,
    active: true
  })
    .select('_id profileVersion avatarId equippedAccessoryId')
    .lean();

  if (!existingProfile) throw createServiceError('PROFILE_NOT_FOUND');

  if (
    Object.hasOwn(updates, 'equippedAccessoryId') &&
    updates.equippedAccessoryId !== existingProfile.equippedAccessoryId &&
    !Object.hasOwn(updates, 'equippedAccessoryPosition')
  ) {
    updates.equippedAccessoryPosition = { ...DEFAULT_ACCESSORY_POSITION };
  }

  const equippedAccessoryId = Object.hasOwn(updates, 'equippedAccessoryId')
    ? updates.equippedAccessoryId
    : existingProfile.equippedAccessoryId;
  const avatarId = updates.avatarId ?? existingProfile.avatarId;
  if (
    equippedAccessoryId &&
    (
      Object.hasOwn(updates, 'equippedAccessoryId') ||
      Object.hasOwn(updates, 'equippedAccessoryPosition') ||
      updates.avatarId !== undefined && updates.avatarId !== existingProfile.avatarId
    )
  ) {
    await validateAccessoryForAvatar(profileId, equippedAccessoryId, avatarId);
  }

  const profileFilter = {
    _id: profileId,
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
    )
      .select('_id nickname avatarId scale equippedAccessoryId equippedAccessoryPosition')
      .lean();
  } catch (error) {
    if (isNicknameIndexConflict(error)) {
      throw createServiceError('NICKNAME_ALREADY_EXISTS');
    }
    throw error;
  }

  if (!profile) {
    const stillExists = await ChildProfile.exists({
      _id: profileId,
      active: true
    });
    if (!stillExists) throw createServiceError('PROFILE_NOT_FOUND');
    throw createServiceError('PROFILE_UPDATE_CONFLICT');
  }

  return toPersonalizationDto(profile);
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
      } catch {
        console.error('PROFILE_RATE_LIMIT_REFUND_FAILED');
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
  }).select('_id profileVersion avatarId equippedAccessoryId').lean();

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

  if (
    avatarId !== undefined &&
    avatarId.trim() !== existingProfile.avatarId &&
    existingProfile.equippedAccessoryId
  ) {
    await validateAccessoryForAvatar(
      profileId,
      existingProfile.equippedAccessoryId,
      avatarId.trim()
    );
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
  getChildPersonalization,
  updateChildPersonalization,
  resetChildProfilePin,
  deleteChildProfile
};
