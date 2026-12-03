const express = require('express');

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
const { getChildProgress } = require('../learning/learning-progress');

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
  childPinChangeRateLimiterInstance = {
    consume: async () => ({ allowed: true })
  }
) {
  const router = express.Router();

  router.post(
    '/family/select',
    allowChildFamilyLookup,
    familySelectionRateLimit(childFamilySelectionRateLimiter),
    selectChildFamilyController
  );
  router.post(
    '/family/lookup',
    allowChildFamilyLookup,
    familySelectionRateLimit(childFamilySelectionRateLimiter),
    selectChildFamilyController
  );

  router.get('/session', requireChildSession, getChildSessionController);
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
  router.get('/me/progress', requireCompletedChildSetup, async (req, res, next) => {
    try {
      const progress = await getChildProgress(req.childProfile._id);
      return res.json({ progress });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/login', (req, res, next) => {
    res.locals.childPinRateLimiter = childPinRateLimiter;
    next();
  }, requireFamilySelection, loginChildController);
  router.post('/pin/verify', (req, res, next) => {
    res.locals.childPinRateLimiter = childPinRateLimiter;
    next();
  }, requirePinVerificationSelection, loginChildController);

  router.post('/logout', logoutChildController);

  router.post(
    '/change-pin',
    requireChildSession,
    requireChildPinChange,
    childPinChangeRateLimit(childPinChangeRateLimiterInstance),
    changeChildPinController
  );
  router.post(
    '/pin/change',
    requireChildSession,
    requireChildPinChange,
    childPinChangeRateLimit(childPinChangeRateLimiterInstance),
    changeChildPinController
  );

  return router;
}

module.exports = createChildAuthRoutes;
