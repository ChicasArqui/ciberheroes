const mongoose = require('mongoose');
const ChildProfile = require('./child-profile.model');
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

async function authenticateChild(
  profileId,
  temporaryPin,
  rateLimiter,
  ip
) {
  // Validar las credenciales antes de consultar el limitador.
  if (
    !mongoose.isValidObjectId(profileId) ||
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

  // Contabilizar el intento por IP y perfil.
  const limit = await rateLimiter.consume(normalizedProfileId, ip);

  if (!limit.allowed) {
    const error = createAuthError('TOO_MANY_REQUESTS');
    error.retryAfter = limit.retryAfter;
    throw error;
  }

  const profile = await ChildProfile.findById(normalizedProfileId)
    .select('+pinHash');

  if (!profile) {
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
    mustChangePin: profile.mustChangePin
  };
}

async function changeChildPin(profileId, newPin, confirmationPin) {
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

  if (!currentProfile || !currentProfile.mustChangePin) {
    throw createAuthError('PIN_CHANGE_NOT_ALLOWED');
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

  // Evitar actualizar si el PIN temporal cambió durante la operación.
  const profile = await ChildProfile.findOneAndUpdate(
    {
      _id: profileId,
      mustChangePin: true,
      pinHash: currentProfile.pinHash
    },
    {
      $set: {
        pinHash,
        mustChangePin: false
      }
    },
    { new: true, runValidators: true }
  )
    .select('_id nickname avatarId mustChangePin')
    .lean();

  if (!profile) {
    throw createAuthError('PIN_CHANGE_NOT_ALLOWED');
  }

  return {
    profileId: profile._id,
    nickname: profile.nickname,
    avatarId: profile.avatarId,
    mustChangePin: profile.mustChangePin
  };
}

module.exports = {
  authenticateChild,
  changeChildPin
};
