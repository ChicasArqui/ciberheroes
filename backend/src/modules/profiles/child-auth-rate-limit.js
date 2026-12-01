const { createHmac } = require('node:crypto');
const { RateLimiterMongo, RateLimiterRes } = require('rate-limiter-flexible');
const { normalizeIp } = require('../../config/client-ip');
const mongoose = require('mongoose');

const CHILD_PIN_POLICY = {
  points: 5,
  duration: 15 * 60,
  blockDuration: 15 * 60
};

const CHILD_PIN_IP_POLICY = {
  points: 30,
  duration: 15 * 60,
  blockDuration: 15 * 60
};

function createChildPinRateLimiter({
  storeClient,
  dbName,
  secret
} = {}) {
  if (typeof secret !== 'string' || secret.length < 32) {
    throw new Error('CHILD_PIN_LIMITER_SECRET_NOT_CONFIGURED');
  }

  const indexes = [];

  function createLimiter(name, policy) {
    const options = {
      ...policy,
      keyPrefix: `child_pin_${name}`
    };

    if (!storeClient) {
      return null;
    }

    const limiter = new RateLimiterMongo({
      ...options,
      storeClient,
      dbName,
      disableIndexesCreation: true
    });

    indexes.push(limiter.createIndexes());

    return limiter;
  }

  const profileLimiter = createLimiter(
    'profile',
    CHILD_PIN_POLICY
  );

  const ipLimiter = createLimiter(
    'ip',
    CHILD_PIN_IP_POLICY
  );

  function hashKey(type, value) {
    return createHmac('sha256', secret)
      .update(JSON.stringify([type, String(value)]))
      .digest('hex');
  }

  function normalizeProfileId(profileId) {
    if (!mongoose.isValidObjectId(profileId)) {
      const error = new Error('CHILD_PIN_LIMITER_INVALID_PROFILE');
      error.code = 'CHILD_PIN_LIMITER_INVALID_PROFILE';
      throw error;
    }

    return new mongoose.Types.ObjectId(profileId).toHexString();
  }

  async function consumeIp(ip) {
    if (!ipLimiter) throw new Error('CHILD_PIN_LIMITER_NOT_CONFIGURED');
    if (!ip) throw new Error('CHILD_PIN_LIMITER_INVALID_KEY');
    try {
      await ipLimiter.consume(hashKey('ip', normalizeIp(ip)));
      return { allowed: true };
    } catch (error) {
      if (error instanceof RateLimiterRes) {
        return {
          allowed: false,
          retryAfter: Math.max(
            1,
            Math.ceil(error.msBeforeNext / 1000)
          )
        };
      }

      throw error;
    }
  }

  async function consumeProfile(profileId) {
    if (!profileLimiter) throw new Error('CHILD_PIN_LIMITER_NOT_CONFIGURED');
    const normalizedProfileId = normalizeProfileId(profileId);
    try {
      await profileLimiter.consume(hashKey('profile', normalizedProfileId));
      return { allowed: true };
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

  async function consume(profileId, ip) {
    const ipResult = await consumeIp(ip);
    if (!ipResult.allowed) return ipResult;
    return consumeProfile(profileId);
  }

  async function reward(profileId) {
    if (!profileLimiter) {
      throw new Error('CHILD_PIN_LIMITER_NOT_CONFIGURED');
    }

    if (!profileId) {
      throw new Error('CHILD_PIN_LIMITER_INVALID_PROFILE');
    }

    const normalizedProfileId = normalizeProfileId(profileId);

    // El éxito reinicia el contador del perfil,
    // pero no elimina el historial de la dirección IP.
    await profileLimiter.delete(
      hashKey('profile', normalizedProfileId)
    );
  }

  return {
    ready: Promise.all(indexes),
    consume,
    consumeIp,
    consumeProfile,
    reward
  };
}

module.exports = {
  createChildPinRateLimiter,
  CHILD_PIN_POLICY,
  CHILD_PIN_IP_POLICY
};
