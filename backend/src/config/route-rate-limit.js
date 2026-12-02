const { createHmac, randomBytes } = require('node:crypto');
const {
  RateLimiterMemory,
  RateLimiterMongo,
  RateLimiterRes
} = require('rate-limiter-flexible');
const { getClientIp } = require('./client-ip');

const ROUTE_RATE_LIMITS = {
  oauthStart: { points: 30, duration: 900 },
  oauthCallback: { points: 30, duration: 900 },
  childLogin: { points: 30, duration: 900 },
  childSession: { points: 120, duration: 60 },
  childPinChange: { points: 10, duration: 900 },
  guardianRead: { points: 120, duration: 60 },
  guardianWrite: { points: 30, duration: 900 }
};

function createRouteRateLimiters({
  storeClient,
  dbName,
  secret = randomBytes(32),
  policies = ROUTE_RATE_LIMITS,
  renderIngress = process.env.RENDER === 'true'
} = {}) {
  const indexes = [];

  function createMiddleware(name, policy) {
    const options = {
      ...policy,
      keyPrefix: `route_${name}`
    };

    const limiter = storeClient
      ? new RateLimiterMongo({
          ...options,
          storeClient,
          dbName,
          disableIndexesCreation: true
        })
      : new RateLimiterMemory(options);

    if (storeClient) {
      indexes.push(limiter.createIndexes());
    }

    return async (req, res, next) => {
      try {
        const ip = getClientIp(req, renderIngress);

        const key = createHmac('sha256', secret)
          .update(JSON.stringify([name, ip]))
          .digest('hex');

        await limiter.consume(key);
        return next();
      } catch (error) {
        if (error instanceof RateLimiterRes) {
          const retryAfter = Math.max(
            1,
            Math.ceil(error.msBeforeNext / 1000)
          );

          res.set('Retry-After', String(retryAfter));

          return res.status(429).json({
            error: 'TOO_MANY_REQUESTS',
            retryAfter
          });
        }

        return res.status(503).json({
          error: 'AUTH_SERVICE_UNAVAILABLE'
        });
      }
    };
  }

  return {
    oauthStart: createMiddleware('oauthStart', policies.oauthStart),
    oauthCallback: createMiddleware('oauthCallback', policies.oauthCallback),
    childLogin: createMiddleware('childLogin', policies.childLogin),
    childSession: createMiddleware('childSession', policies.childSession),
    childPinChange: createMiddleware('childPinChange', policies.childPinChange),
    guardianRead: createMiddleware('guardianRead', policies.guardianRead),
    guardianWrite: createMiddleware('guardianWrite', policies.guardianWrite),
    ready: Promise.all(indexes)
  };
}

module.exports = {
  createRouteRateLimiters,
  ROUTE_RATE_LIMITS
};
