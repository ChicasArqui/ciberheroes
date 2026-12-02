const { createHmac, randomBytes } = require('node:crypto');
const {
  RateLimiterMemory,
  RateLimiterMongo,
  RateLimiterRes
} = require('rate-limiter-flexible');
const { normalizeIp } = require('../../config/client-ip');

const CHILD_FAMILY_SELECT_IP_POLICY = {
  points: 10,
  duration: 60,
  blockDuration: 60
};

const CHILD_FAMILY_SELECT_GLOBAL_POLICY = {
  points: 120,
  duration: 60,
  blockDuration: 60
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

  const indexes = [];

  function createLimiter(keyPrefix, policy) {
    if (!storeClient) return new RateLimiterMemory({ ...policy, keyPrefix });

    if (!dbName) throw new Error('CHILD_FAMILY_SELECT_LIMITER_DB_NOT_CONFIGURED');
    const limiter = new RateLimiterMongo({
      ...policy,
      keyPrefix,
      storeClient,
      dbName,
      disableIndexesCreation: true
    });
    indexes.push(limiter.createIndexes());
    return limiter;
  }

  const ipLimiter = createLimiter(
    'child_family_select_ip',
    CHILD_FAMILY_SELECT_IP_POLICY
  );
  const globalLimiter = createLimiter(
    'child_family_select_global',
    CHILD_FAMILY_SELECT_GLOBAL_POLICY
  );

  function keyFor(type, value) {
    return createHmac('sha256', secret)
      .update(JSON.stringify([type, value]))
      .digest('hex');
  }

  async function consume(ip) {
    const normalizedIp = normalizeIp(ip);
    try {
      await ipLimiter.consume(keyFor('ip', normalizedIp));
      await globalLimiter.consume(keyFor('global', 'all'));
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
    ready: Promise.all(indexes),
    consume
  };
}

module.exports = {
  createChildFamilySelectionRateLimiter,
  CHILD_FAMILY_SELECT_IP_POLICY,
  CHILD_FAMILY_SELECT_GLOBAL_POLICY
};
