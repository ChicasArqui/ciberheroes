const { createHmac } = require('node:crypto');
const mongoose = require('mongoose');
const { RateLimiterMongo, RateLimiterRes } = require('rate-limiter-flexible');

const CHILD_PIN_CHANGE_POLICY = {
  points: 5,
  duration: 15 * 60,
  blockDuration: 15 * 60
};

function createChildPinChangeRateLimiter({ storeClient, dbName, secret } = {}) {
  if (!storeClient || !dbName) {
    throw new Error('CHILD_PIN_CHANGE_LIMITER_STORE_NOT_CONFIGURED');
  }
  if (typeof secret !== 'string' || secret.length < 32) {
    throw new Error('CHILD_PIN_CHANGE_LIMITER_SECRET_NOT_CONFIGURED');
  }

  const limiter = new RateLimiterMongo({
    ...CHILD_PIN_CHANGE_POLICY,
    keyPrefix: 'child_pin_change_profile',
    storeClient,
    dbName,
    disableIndexesCreation: true
  });

  function keyFor(profileId) {
    if (!mongoose.isValidObjectId(profileId)) {
      const error = new Error('CHILD_PIN_CHANGE_LIMITER_INVALID_PROFILE');
      error.code = 'CHILD_PIN_CHANGE_LIMITER_INVALID_PROFILE';
      throw error;
    }

    const normalizedId = new mongoose.Types.ObjectId(profileId).toHexString();
    return createHmac('sha256', secret)
      .update(JSON.stringify(['pin-change', normalizedId]))
      .digest('hex');
  }

  async function consume(profileId) {
    try {
      await limiter.consume(keyFor(profileId));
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

  return {
    ready: limiter.createIndexes(),
    consume
  };
}

module.exports = {
  createChildPinChangeRateLimiter,
  CHILD_PIN_CHANGE_POLICY
};
