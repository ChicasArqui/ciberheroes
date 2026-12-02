const { createHmac } = require('node:crypto');
const { RateLimiterMongo, RateLimiterRes } = require('rate-limiter-flexible');
const { normalizeIp } = require('../../config/client-ip');
const mongoose = require('mongoose');
const { COLLECTION, createChildPinProfileQuota } = require('./child-pin-profile-quota');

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

  let profileQuota;
  let ipLimiter;
  if (storeClient) {
    const db = typeof storeClient.db === 'function'
      ? storeClient.db(dbName ?? RateLimiterMongo.getDbName())
      : storeClient;
    profileQuota = createChildPinProfileQuota(db.collection(COLLECTION), CHILD_PIN_POLICY);
    ipLimiter = new RateLimiterMongo({
      ...CHILD_PIN_IP_POLICY,
      keyPrefix: 'child_pin_ip',
      storeClient,
      dbName,
      disableIndexesCreation: true
    });
    indexes.push(profileQuota.createIndexes(), ipLimiter.createIndexes());
  }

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
    if (!profileQuota) throw new Error('CHILD_PIN_LIMITER_NOT_CONFIGURED');
    const normalizedProfileId = normalizeProfileId(profileId);
    return profileQuota.reserve(`${COLLECTION}:${hashKey('profile', normalizedProfileId)}`);
  }

  async function consume(profileId, ip) {
    const ipResult = await consumeIp(ip);
    if (!ipResult.allowed) return ipResult;
    return consumeProfile(profileId);
  }

  return {
    ready: Promise.all(indexes),
    consume,
    consumeIp,
    consumeProfile
  };
}

module.exports = {
  createChildPinRateLimiter,
  CHILD_PIN_POLICY,
  CHILD_PIN_IP_POLICY
};
