
const express = require('express');
const {
  requireGuardianSession
} = require('../auth/guardian-auth.middleware');

const {
  getGuardianFamilyController
} = require('./family.controller');
const getGuardianProfileProgress = require('./guardian-progress.controller');

const {
  listChildProfilesController,
  createChildProfileController,
  updateChildProfileController,
  resetChildProfilePinController,
  deleteChildProfileController
} = require('./child-profile.controller');

function attachRateLimiter(rateLimiter) {
  return (req, res, next) => {
    req.rateLimiter = rateLimiter;
    next();
  };
}

function createGuardianRoutes(guardianProfileRateLimiters) {
  const router = express.Router();
  const useRateLimiter = attachRateLimiter(guardianProfileRateLimiters);

  router.get('/family', requireGuardianSession, getGuardianFamilyController);
  router.get('/profiles', requireGuardianSession, listChildProfilesController);
  router.get('/profiles/:profileId/progress', requireGuardianSession, getGuardianProfileProgress);

  router.post(
    '/profiles',
    requireGuardianSession,
    useRateLimiter,
    createChildProfileController
  );

  router.patch(
    '/profiles/:profileId',
    requireGuardianSession,
    updateChildProfileController
  );

  router.post(
    '/profiles/:profileId/pin/reset',
    requireGuardianSession,
    useRateLimiter,
    resetChildProfilePinController
  );

  router.delete(
    '/profiles/:profileId',
    requireGuardianSession,
    deleteChildProfileController
  );

  return router;
}

module.exports = createGuardianRoutes;
