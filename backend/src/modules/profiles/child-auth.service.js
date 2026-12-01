const mongoose = require('mongoose');
const ChildProfile = require('./child-profile.model');
const Family = require('./family.model');
const {
  hashPassword,
  verifyPassword
} = require('../auth/password.service');

const PIN_PATTERN = /^\d{6}$/;

function createAuthError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function isTemporaryPinExpired(profile, now = Date.now()) {
  const expiresAt = profile.temporaryPinExpiresAt;
  const expiration = expiresAt instanceof Date
    ? expiresAt.getTime()
    : new Date(expiresAt).getTime();

  return !Number.isFinite(expiration) || expiration <= now;
}

async function authenticateChild(
  profileId,
  temporaryPin,
  rateLimiter,
  ip,
  familyId
) {
  // Validar las credenciales antes de consultar el limitador.
  if (
    !mongoose.isValidObjectId(profileId) ||
    !mongoose.isValidObjectId(familyId) ||
    typeof temporaryPin !== 'string' ||
    !PIN_PATTERN.test(temporaryPin)
  ) {
    throw createAuthError('INVALID_CREDENTIALS');
  }

  const normalizedProfileId =
    new mongoose.Types.ObjectId(profileId).toHexString();

  if (typeof ip !== 'string' || !ip.trim()) {
    throw createAuthError('INVALID_CREDENTIALS');
  }

  const profile = await ChildProfile.findOne({
    _id: normalizedProfileId,
    familyId,
    active: true
  })
    .select('+pinHash');

  if (!profile) {
    throw createAuthError('INVALID_CREDENTIALS');
  }

  // Contabilizar solo intentos dirigidos a perfiles de la familia seleccionada.
  const limit = await rateLimiter.consume(normalizedProfileId, ip);

  if (!limit.allowed) {
    const error = createAuthError('TOO_MANY_REQUESTS');
    error.retryAfter = limit.retryAfter;
    throw error;
  }

  if (
    profile.mustChangePin &&
    isTemporaryPinExpired(profile)
  ) {
    throw createAuthError('INVALID_CREDENTIALS');
  }

  const validPin = await verifyPassword(
    temporaryPin,
    profile.pinHash
  );

  if (!validPin) {
    throw createAuthError('INVALID_CREDENTIALS');
  }

  await rateLimiter.reward(normalizedProfileId);

  return {
    profileId: profile._id,
    nickname: profile.nickname,
    avatarId: profile.avatarId,
    mustChangePin: profile.mustChangePin,
    pinVersion: profile.pinVersion ?? ((profile.authVersion ?? 0) + 1)
  };
}

async function getChildProfilesForFamily(familyCode) {
  if (typeof familyCode !== 'string') {
    throw createAuthError('INVALID_INPUT');
  }

  const normalizedCode = familyCode.trim().toUpperCase();
  if (!/^[A-Z0-9]{8}$/.test(normalizedCode)) {
    throw createAuthError('INVALID_INPUT');
  }

  const family = await Family.findOne({ familyCode: normalizedCode })
    .select('_id')
    .lean();

  if (!family) {
    throw createAuthError('FAMILY_NOT_FOUND');
  }

  const profiles = await ChildProfile.find({
    familyId: family._id,
    active: true
  })
    .select('_id nickname avatarId')
    .sort({ nicknameNormalized: 1 })
    .lean();

  return {
    familyId: String(family._id),
    profiles: profiles.map((profile) => ({
      id: String(profile._id),
      nickname: profile.nickname,
      avatarId: profile.avatarId
    }))
  };
}

async function changeChildPin(
  profileId,
  newPin,
  confirmationPin,
  sessionPinVersion
) {
  if (!mongoose.isValidObjectId(profileId)) {
    throw createAuthError('INVALID_PROFILE');
  }

  if (
    typeof newPin !== 'string' ||
    typeof confirmationPin !== 'string' ||
    !PIN_PATTERN.test(newPin) ||
    !PIN_PATTERN.test(confirmationPin)
  ) {
    throw createAuthError('INVALID_PIN');
  }

  if (newPin !== confirmationPin) {
    throw createAuthError('PIN_MISMATCH');
  }

  // Recuperar el perfil y su PIN temporal actual.
  const currentProfile = await ChildProfile.findById(profileId)
    .select('+pinHash');

  if (!currentProfile || currentProfile.active === false) {
    throw createAuthError('PROFILE_NOT_FOUND');
  }

  const currentPinVersion =
    currentProfile.pinVersion ?? ((currentProfile.authVersion ?? 0) + 1);

  if (!currentProfile.mustChangePin) {
    throw createAuthError('PIN_CHANGE_NOT_ALLOWED');
  }

  if (
    sessionPinVersion !== undefined &&
    sessionPinVersion !== null &&
    currentPinVersion !== Number(sessionPinVersion)
  ) {
    throw createAuthError('CHILD_SESSION_INVALIDATED');
  }

  if (isTemporaryPinExpired(currentProfile)) {
    throw createAuthError('TEMPORARY_PIN_EXPIRED');
  }

  // El PIN definitivo debe ser diferente del PIN temporal.
  const isSameAsTemporaryPin = await verifyPassword(
    newPin,
    currentProfile.pinHash
  );

  if (isSameAsTemporaryPin) {
    throw createAuthError('PIN_MUST_DIFFER_FROM_TEMPORARY');
  }

  const pinHash = await hashPassword(newPin);
  const updateTime = new Date();

  if (isTemporaryPinExpired(currentProfile, updateTime.getTime())) {
    throw createAuthError('TEMPORARY_PIN_EXPIRED');
  }

  // Evitar actualizar si el PIN temporal cambió durante la operación.
  const profile = await ChildProfile.findOneAndUpdate(
    {
      _id: profileId,
      active: true,
      mustChangePin: true,
      pinHash: currentProfile.pinHash,
      ...(currentProfile.pinVersion === undefined
        ? {
          $or: [
            { pinVersion: currentPinVersion },
            { pinVersion: { $exists: false } }
          ]
        }
        : { pinVersion: currentPinVersion }),
      temporaryPinExpiresAt: { $gt: updateTime }
    },
    {
      $set: {
        pinHash,
        mustChangePin: false,
        pinVersion: currentPinVersion + 1
      },
      $unset: {
        temporaryPinExpiresAt: 1
      },
      $inc: { profileVersion: 1 }
    },
    { new: true, runValidators: true }
  )
    .select('_id nickname avatarId mustChangePin pinVersion')
    .lean();

  if (!profile) {
    const latestProfile = await ChildProfile.findById(profileId)
      .select('active mustChangePin temporaryPinExpiresAt');

    if (!latestProfile || latestProfile.active === false) {
      throw createAuthError('PROFILE_NOT_FOUND');
    }
    if (
      latestProfile.mustChangePin &&
      isTemporaryPinExpired(latestProfile, Date.now())
    ) {
      throw createAuthError('TEMPORARY_PIN_EXPIRED');
    }
    throw createAuthError('PIN_UPDATE_CONFLICT');
  }

  return {
    profileId: profile._id,
    nickname: profile.nickname,
    avatarId: profile.avatarId,
    mustChangePin: profile.mustChangePin,
    pinVersion: profile.pinVersion
  };
}

module.exports = {
  authenticateChild,
  getChildProfilesForFamily,
  changeChildPin
};
