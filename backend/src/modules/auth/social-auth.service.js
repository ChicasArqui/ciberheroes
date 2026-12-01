const mongoose = require('mongoose');
const Guardian = require('./guardian.model');
const GuardianIdentity = require('./guardian-identity.model');
const Family = require('../profiles/family.model');
const { isValidGuardianEmail } = require('./auth.validation');
const { generateFamilyCode } = require('../profiles/family-code.service');

function createSocialAuthError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function toGuardianResult(guardian) {
  return {
    authVersion: guardian.authVersion || 0,
    guardian: {
      id: guardian._id.toString(),
      email: guardian.email
    }
  };
}

async function findExistingIdentity(provider, providerId) {
  const identity = await GuardianIdentity.findOne({ provider, providerId })
    .populate({ path: 'guardianId', select: '+authVersion' });
  if (!identity?.guardianId) return null;
  return toGuardianResult(identity.guardianId);
}

async function authenticateSocialGuardian({
  provider,
  providerId,
  email,
  emailVerified
} = {}) {
  if (!['google', 'facebook'].includes(provider) ||
      typeof providerId !== 'string' || !providerId ||
      !isValidGuardianEmail(email) ||
      (provider === 'google' && emailVerified !== true)) {
    throw createSocialAuthError('SOCIAL_IDENTITY_UNAVAILABLE');
  }

  const existing = await findExistingIdentity(provider, providerId);
  if (existing) return existing;

  const normalizedEmail = email.trim().toLowerCase();
  if (await Guardian.exists({ email: normalizedEmail })) {
    throw createSocialAuthError('SOCIAL_ACCOUNT_LINK_REQUIRED');
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const session = await mongoose.startSession();

    try {
      let guardianResult;
      await session.withTransaction(async () => {
        const [family] = await Family.create(
          [{ familyCode: generateFamilyCode() }],
          { session }
        );
        const [guardian] = await Guardian.create(
          [{ email: normalizedEmail, familyId: family._id }],
          { session }
        );
        await GuardianIdentity.create(
          [{ provider, providerId, guardianId: guardian._id }],
          { session }
        );
        guardianResult = toGuardianResult(guardian);
      });
      return guardianResult;
    } catch (error) {
      if (error.code === 11000 && error.keyPattern?.familyCode) {
        if (attempt < 4) continue;
        throw createSocialAuthError('FAMILY_CODE_GENERATION_FAILED');
      }

      if (error.code === 11000 && error.keyPattern?.email) {
        throw createSocialAuthError('SOCIAL_ACCOUNT_LINK_REQUIRED');
      }

      if (error.code === 11000 && error.keyPattern?.providerId) {
        const concurrentIdentity = await findExistingIdentity(provider, providerId);
        if (concurrentIdentity) return concurrentIdentity;
      }

      throw error;
    } finally {
      await session.endSession();
    }
  }

  throw createSocialAuthError('FAMILY_CODE_GENERATION_FAILED');
}

module.exports = { authenticateSocialGuardian };
