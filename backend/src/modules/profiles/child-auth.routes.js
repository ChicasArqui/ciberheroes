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
  requireChildPinChange
} = require('./child-auth.middleware');

function createChildAuthRoutes(childPinRateLimiter) {
  const router = express.Router();

  router.post('/family/select', selectChildFamilyController);
  router.get('/session', requireChildSession, getChildSessionController);

  router.post('/login', (req, res, next) => {
    res.locals.childPinRateLimiter = childPinRateLimiter;
    next();
  }, requireFamilySelection, loginChildController);

  router.post('/logout', logoutChildController);

  router.post(
    '/change-pin',
    requireChildSession,
    requireChildPinChange,
    changeChildPinController
  );

  return router;
}

module.exports = createChildAuthRoutes;
