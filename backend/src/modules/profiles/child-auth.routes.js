const express = require('express');
const { createRouteRateLimiters } = require('../../config/route-rate-limit');

const {
  selectChildFamilyController,
  loginChildController,
  changeChildPinController,
  logoutChildController,
  getChildSessionController
} = require('./child-auth.controller');

const {
  requireFamilySelection,
  requireChildSession,
  requireChildPinChange
} = require('./child-auth.middleware');
const { getClientIp } = require('../../config/client-ip');

function familySelectionRateLimit(rateLimiter) {
  return async (req, res, next) => {
    try {
      const result = await rateLimiter.consume(getClientIp(req));
      if (!result.allowed) {
        res.set('Retry-After', String(result.retryAfter));
        return res.status(429).json({
          error: 'TOO_MANY_REQUESTS',
          retryAfter: result.retryAfter
        });
      }
      return next();
    } catch {
      return res.status(503).json({
        error: 'AUTH_SERVICE_UNAVAILABLE'
      });
    }
  };
}

function createChildAuthRoutes(
  childPinRateLimiter,
  childFamilySelectionRateLimiter,
  routeLimits = createRouteRateLimiters()
) {
  const router = express.Router();

  router.post(
    '/family/select',
    familySelectionRateLimit(childFamilySelectionRateLimiter),
    selectChildFamilyController
  );
  router.get('/session', routeLimits.childSession, requireChildSession, getChildSessionController);

  router.post('/login', routeLimits.childLogin, (req, res, next) => {
    res.locals.childPinRateLimiter = childPinRateLimiter;
    next();
  }, requireFamilySelection, loginChildController);

  router.post('/logout', logoutChildController);

  router.post(
    '/change-pin',
    routeLimits.childPinChange,
    requireChildSession,
    requireChildPinChange,
    changeChildPinController
  );

  return router;
}

module.exports = createChildAuthRoutes;
