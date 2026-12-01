const { createHmac, randomBytes } = require('node:crypto');
const {
  RateLimiterMemory,
  RateLimiterMongo,
  RateLimiterRes
} = require('rate-limiter-flexible');
const { normalizeIp } = require('../../config/client-ip');

const CHILD_FAMILY_SELECT_POLICY = {
  points: 12,
  duration: 15 * 60,
  blockDuration: 15 * 60
};

function createChildFamilySelectionRateLimiter({
  storeClient,
  dbName,
  secret = process.env.SESSION_SECRET ||
    (!storeClient ? randomBytes(32).toString('hex') : undefined)
} = {}) {
  if (typeof secret !== 'string' || secret.length < 32) {
    throw new Error('CHILD_FAMILY_SELECT_LIMITER_SECRET_NOT_CONFIGURED');
  }

  const options = {
    ...CHILD_FAMILY_SELECT_POLICY,
    keyPrefix: 'child_family_select_ip'
  };
  let limiter;
  let ready = Promise.resolve();

  if (storeClient) {
    limiter = new RateLimiterMongo({
      ...options,
      storeClient,
      dbName,
      disableIndexesCreation: true
    });
    ready = limiter.createIndexes();
  } else {
    limiter = new RateLimiterMemory(options);
  }

  function keyFor(ip) {
    return createHmac('sha256', secret)
      .update(JSON.stringify(['family-select', normalizeIp(ip)]))
      .digest('hex');
  }

  async function consume(ip) {
    try {
      await limiter.consume(keyFor(ip));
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

  return { ready, consume };
}

module.exports = {
  createChildFamilySelectionRateLimiter,
  CHILD_FAMILY_SELECT_POLICY
};
