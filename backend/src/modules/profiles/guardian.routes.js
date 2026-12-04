
const express = require('express');
const { createRouteRateLimiters } = require('../../config/route-rate-limit');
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

function createGuardianRoutes(guardianProfileRateLimiters, routeLimits = createRouteRateLimiters()) {
  const router = express.Router();
  const useRateLimiter = attachRateLimiter(guardianProfileRateLimiters);

  router.get('/family', routeLimits.guardianRead, requireGuardianSession, getGuardianFamilyController);
  router.get('/profiles', routeLimits.guardianRead, requireGuardianSession, listChildProfilesController);
  router.get('/profiles/:profileId/progress', routeLimits.guardianRead, requireGuardianSession, getGuardianProfileProgress);

  router.post(
    '/profiles',
    routeLimits.guardianWrite,
    requireGuardianSession,
    useRateLimiter,
    createChildProfileController
  );

  router.patch(
    '/profiles/:profileId',
    routeLimits.guardianWrite,
    requireGuardianSession,
    updateChildProfileController
  );

  router.post(
    '/profiles/:profileId/pin/reset',
    routeLimits.guardianWrite,
    requireGuardianSession,
    useRateLimiter,
    resetChildProfilePinController
  );

  router.delete(
    '/profiles/:profileId',
    routeLimits.guardianWrite,
    requireGuardianSession,
    deleteChildProfileController
  );

  return router;
}

module.exports = createGuardianRoutes;
