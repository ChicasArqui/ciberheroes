const { createHmac, randomBytes } = require('node:crypto');
const {
  RateLimiterMemory,
  RateLimiterMongo,
  RateLimiterRes
} = require('rate-limiter-flexible');
const mongoose = require('mongoose');

const PROFILE_CREATE_POLICY = {
  points: 5,
  duration: 15 * 60,
  blockDuration: 15 * 60
};

const PROFILE_RESET_POLICY = {
  points: 5,
  duration: 15 * 60,
  blockDuration: 15 * 60
};

function createGuardianProfileRateLimiters({
  storeClient,
  dbName,
  secret = process.env.CHILD_PROFILE_RATE_LIMIT_SECRET ||
    process.env.SESSION_SECRET ||
    (!storeClient ? randomBytes(32).toString('hex') : undefined)
} = {}) {
  if (typeof secret !== 'string' || secret.length < 32) {
    throw new Error('GUARDIAN_PROFILE_RATE_LIMIT_SECRET_NOT_CONFIGURED');
  }

  const indexes = [];

  function createLimiter(name, policy) {
    const options = {
      ...policy,
      keyPrefix: `guardian_profile_${name}`
    };

    if (!storeClient) return new RateLimiterMemory(options);

    const limiter = new RateLimiterMongo({
      ...options,
      storeClient,
      dbName,
      disableIndexesCreation: true
    });

    indexes.push(limiter.createIndexes());
    return limiter;
  }

  const createLimiterByGuardian = createLimiter(
    'create',
    PROFILE_CREATE_POLICY
  );
  const resetLimiterByProfile = createLimiter(
    'reset',
    PROFILE_RESET_POLICY
  );

  const keyFor = (operation, identifier) => createHmac('sha256', secret)
    .update(JSON.stringify([operation, identifier]))
    .digest('hex');

  function getLimiter(operation) {
    if (operation === 'create') return createLimiterByGuardian;
    if (operation === 'reset') return resetLimiterByProfile;
    throw new Error('GUARDIAN_PROFILE_RATE_LIMIT_OPERATION_INVALID');
  }

  function normalizeIdentifier(operation, identifier) {
    if (operation === 'create') {
      if (typeof identifier !== 'string' || !identifier.trim()) {
        throw new Error('GUARDIAN_PROFILE_RATE_LIMIT_IDENTIFIER_INVALID');
      }
      return identifier.trim();
    }

    if (operation === 'reset' && mongoose.isValidObjectId(identifier)) {
      return new mongoose.Types.ObjectId(identifier).toHexString();
    }

    throw new Error('GUARDIAN_PROFILE_RATE_LIMIT_IDENTIFIER_INVALID');
  }

  async function consume(operation, identifier) {
    const normalizedIdentifier = normalizeIdentifier(operation, identifier);
    const key = keyFor(operation, normalizedIdentifier);

    try {
      await getLimiter(operation).consume(key);
      return {
        allowed: true,
        reservation: { operation, key }
      };
    } catch (error) {
      if (error instanceof RateLimiterRes) {
        return {
          allowed: false,
          retryAfter: Math.max(1, Math.ceil(error.msBeforeNext / 1000))
        };
      }
      throw error;
    }
  }

  async function refund(reservation) {
    if (
      !reservation ||
      typeof reservation.key !== 'string' ||
      !['create', 'reset'].includes(reservation.operation)
    ) {
      throw new Error('GUARDIAN_PROFILE_RATE_LIMIT_RESERVATION_INVALID');
    }

    await getLimiter(reservation.operation).reward(reservation.key);
  }

  return {
    ready: Promise.all(indexes),
    consume,
    refund
  };
}

module.exports = {
  createGuardianProfileRateLimiters,
  PROFILE_CREATE_POLICY,
  PROFILE_RESET_POLICY
};
