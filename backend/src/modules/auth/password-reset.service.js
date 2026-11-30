const { createHash, randomBytes } = require('node:crypto');
const mongoose = require('mongoose');
const Guardian = require('./guardian.model');
const PasswordResetToken = require('./password-reset-token.model');
const { isValidGuardianEmail, isValidGuardianPassword } = require('./auth.validation');
const { hashPassword } = require('./password.service');
const {
  getPasswordResetMailConfig,
  sendPasswordResetEmail
} = require('./password-reset-mail.service');

const PASSWORD_RESET_TOKEN_TTL_MS = 30 * 60 * 1000;

function createError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function hashResetToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

async function deliverPasswordResetEmail(email, token, tokenHash) {
  try {
    await sendPasswordResetEmail(email, token);
  } catch (error) {
    try {
      await PasswordResetToken.deleteOne({ tokenHash, usedAt: null });
    } catch (cleanupError) {
      console.error('PASSWORD_RESET_TOKEN_CLEANUP_FAILED', {
        code: cleanupError.code || 'UNKNOWN'
      });
    }

    console.error('PASSWORD_RESET_EMAIL_DELIVERY_FAILED', {
      code: error.code || 'UNKNOWN'
    });
  }
}

async function requestGuardianPasswordReset({ email } = {}) {
  if (!getPasswordResetMailConfig()) {
    throw createError('EMAIL_SERVICE_NOT_CONFIGURED');
  }

  if (!isValidGuardianEmail(email)) return;

  const normalizedEmail = email.trim().toLowerCase();
  const guardian = await Guardian.findOne({ email: normalizedEmail }).select('_id');
  if (!guardian) return;

  const token = randomBytes(32).toString('base64url');
  const tokenHash = hashResetToken(token);
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TOKEN_TTL_MS);

  await PasswordResetToken.deleteMany({
    guardianId: guardian._id,
    usedAt: null
  });
  await PasswordResetToken.create({
    guardianId: guardian._id,
    tokenHash,
    expiresAt
  });

  setImmediate(() => deliverPasswordResetEmail(normalizedEmail, token, tokenHash));
}

async function resetGuardianPassword({
  token,
  password,
  confirmationPassword
} = {}) {
  if (typeof token !== 'string' || token.length < 32 || token.length > 128 ||
      !isValidGuardianPassword(password) || password !== confirmationPassword) {
    throw createError('INVALID_INPUT');
  }

  const tokenHash = hashResetToken(token);
  const passwordHash = await hashPassword(password);
  const now = new Date();
  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      const resetRecord = await PasswordResetToken.findOneAndUpdate({
        tokenHash,
        usedAt: null,
        expiresAt: { $gt: now }
      }, {
        $set: { usedAt: now }
      }, {
        new: true,
        session
      });

      if (!resetRecord) throw createError('INVALID_OR_EXPIRED_RESET_TOKEN');

      const update = await Guardian.updateOne({
        _id: resetRecord.guardianId
      }, {
        $set: { passwordHash },
        $inc: { authVersion: 1 }
      }, { session });

      if (update.matchedCount !== 1) {
        throw createError('INVALID_OR_EXPIRED_RESET_TOKEN');
      }

      await PasswordResetToken.updateMany({
        guardianId: resetRecord.guardianId,
        tokenHash: { $ne: tokenHash },
        usedAt: null
      }, {
        $set: { usedAt: now }
      }, { session });
    });
  } finally {
    await session.endSession();
  }
}

module.exports = {
  PASSWORD_RESET_TOKEN_TTL_MS,
  hashResetToken,
  requestGuardianPasswordReset,
  resetGuardianPassword
};
