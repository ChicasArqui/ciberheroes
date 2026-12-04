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
  requireCompletedChildSetup,
  requireChildPinChange,
  allowChildFamilyLookup,
  requirePinVerificationSelection
} = require('./child-auth.middleware');
const { getClientIp } = require('../../config/client-ip');
const {
  getChildPersonalizationController,
  getChildAccessoriesController,
  getChildShopController,
  redeemChildAccessoryController,
  getChildRedemptionReceiptController,
  updateChildPersonalizationController
} = require('./child-profile.controller');

function familySelectionRateLimit(rateLimiter) {
  return async (req, res, next) => {
    try {
      const result = await rateLimiter.consume(getClientIp(req));
      if (!result.allowed) {
        res.set('Retry-After', String(result.retryAfter));
        return res.status(429).json({
          error: 'FAMILY_LOOKUP_RATE_LIMITED',
          retryAfter: result.retryAfter
        });
      }
      return next();
    } catch {
      return res.status(503).json({
        error: 'FAMILY_LOOKUP_UNAVAILABLE'
      });
    }
  };
}

function childPinChangeRateLimit(rateLimiter) {
  return async (req, res, next) => {
    try {
      const result = await rateLimiter.consume(req.session.childProfileId);
      if (!result.allowed) {
        res.set('Retry-After', String(result.retryAfter));
        return res.status(429).json({
          error: 'TOO_MANY_REQUESTS',
          retryAfter: result.retryAfter
        });
      }
      return next();
    } catch {
      return res.status(503).json({ error: 'AUTH_SERVICE_UNAVAILABLE' });
    }
  };
}

function createChildAuthRoutes(
  childPinRateLimiter,
  childFamilySelectionRateLimiter,
  routeLimits = createRouteRateLimiters(),
  childPinChangeRateLimiterInstance = {
    consume: async () => ({ allowed: true })
  }
) {
  const router = express.Router();

  router.post(
    ['/family/select', '/family/lookup'],
    allowChildFamilyLookup,
    familySelectionRateLimit(childFamilySelectionRateLimiter),
    selectChildFamilyController
  );
  router.get('/session', routeLimits.childSession, requireChildSession, getChildSessionController);

  router.get(
    '/me/profile',
    requireCompletedChildSetup,
    getChildPersonalizationController
  );
  router.get(
    '/me/accessories',
    requireCompletedChildSetup,
    getChildAccessoriesController
  );
  router.get('/me/shop', requireCompletedChildSetup, getChildShopController);
  router.post(
    '/me/shop/redemptions',
    requireCompletedChildSetup,
    redeemChildAccessoryController
  );
  router.get(
    '/me/shop/redemptions/:requestId',
    requireCompletedChildSetup,
    getChildRedemptionReceiptController
  );
  router.patch(
    '/me/profile',
    requireCompletedChildSetup,
    updateChildPersonalizationController
  );

  router.post('/login', routeLimits.childLogin, (req, res, next) => {
    res.locals.childPinRateLimiter = childPinRateLimiter;
    next();
  }, requireFamilySelection, loginChildController);
  router.post('/pin/verify', routeLimits.childLogin, (req, res, next) => {
    res.locals.childPinRateLimiter = childPinRateLimiter;
    next();
  }, requirePinVerificationSelection, loginChildController);

  router.post('/logout', logoutChildController);

  router.post(
    ['/change-pin', '/pin/change'],
    routeLimits.childPinChange,
    requireChildSession,
    requireChildPinChange,
    childPinChangeRateLimit(childPinChangeRateLimiterInstance),
    changeChildPinController
  );

  return router;
}

module.exports = createChildAuthRoutes;
