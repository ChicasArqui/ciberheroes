const { rateLimit } = require('express-rate-limit');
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

class RouteRateLimitUnavailableError extends Error {}

function sendRouteRateLimitError(error, req, res, next) {
  if (!(error instanceof RouteRateLimitUnavailableError) || res.headersSent) {
    return next(error);
  }
  return res.status(503).json({ error: 'AUTH_SERVICE_UNAVAILABLE' });
}

function createRateLimitOptions(limiter, policy, getKey) {
  return {
    windowMs: policy.duration * 1000,
    limit: policy.points,
    standardHeaders: false,
    legacyHeaders: false,
    passOnStoreError: false,
    // The HMAC key generator uses the application's existing IP normalization.
    validate: { keyGeneratorIpFallback: false },
    keyGenerator(req) {
      try {
        return getKey(req);
      } catch {
        throw new RouteRateLimitUnavailableError();
      }
    },
    store: {
      async increment(key) {
        let result;
        try {
          result = await limiter.consume(key);
        } catch (error) {
          if (!(error instanceof RateLimiterRes)) {
            throw new RouteRateLimitUnavailableError();
          }
          result = error;
        }
        return {
          totalHits: result.consumedPoints,
          resetTime: new Date(Date.now() + result.msBeforeNext)
        };
      },
      decrement(key) {
        return limiter.reward(key);
      },
      resetKey(key) {
        return limiter.delete(key);
      }
    },
    handler(req, res) {
      const retryAfter = Math.max(
        1,
        Math.ceil((req.rateLimit.resetTime.getTime() - Date.now()) / 1000)
      );
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({ error: 'TOO_MANY_REQUESTS', retryAfter });
    }
  };
}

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

    function getKey(req) {
      const ip = getClientIp(req, renderIngress);
      return createHmac('sha256', secret)
        .update(JSON.stringify([name, ip]))
        .digest('hex');
    }

    return rateLimit(createRateLimitOptions(limiter, policy, getKey));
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
  createRateLimitOptions,
  createRouteRateLimiters,
  ROUTE_RATE_LIMITS,
  sendRouteRateLimitError
};
