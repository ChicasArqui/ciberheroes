const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { createRouteRateLimiters } = require('../../config/route-rate-limit');
const {
  registerGuardianController,
  loginGuardianController,
  logoutGuardianController,
  requestGuardianPasswordResetController,
  resetGuardianPasswordController
} = require('./auth.controller');
const { getPasswordResetMailConfig } = require('./password-reset-mail.service');
const { createSocialAuth } = require('./social-auth');

function createAuthRoutes(rateLimiters, routeLimits = createRouteRateLimiters()) {
  const router = express.Router();
  const { passport, providers, frontendUrl } = createSocialAuth();
  router.use(passport.initialize());

  router.post('/register', rateLimiters.register, registerGuardianController);
  const loginIpLimit = rateLimit(rateLimiters.loginIpOptions());
  router.post('/login', loginIpLimit, rateLimiters.login, loginGuardianController);
  router.post(
    '/password-reset/request',
    rateLimiters.passwordReset,
    requestGuardianPasswordResetController
  );
  router.post(
    '/password-reset/confirm',
    rateLimiters.passwordResetConfirm,
    resetGuardianPasswordController
  );
  router.post('/logout', logoutGuardianController);

  router.get('/providers', (req, res) => {
    res.json({
      passwordReset: Boolean(getPasswordResetMailConfig()),
      google: Boolean(providers.google),
      facebook: Boolean(providers.facebook)
    });
  });

  const socialProviders = [
    { name: 'google', config: providers.google, scope: ['profile', 'email'] },
    { name: 'facebook', config: providers.facebook, scope: ['email'] }
  ];

  for (const { name: provider, config, scope } of socialProviders) {
    router.get(`/${provider}`, routeLimits.oauthStart, (req, res, next) => {
      if (!config) {
        return res.status(503).json({ error: 'SOCIAL_AUTH_UNAVAILABLE' });
      }
      return passport.authenticate(provider, { scope })(req, res, next);
    });
    router.get(`/${provider}/callback`, routeLimits.oauthCallback, (req, res, next) => {
      if (!config) {
        return res.status(503).json({ error: 'SOCIAL_AUTH_UNAVAILABLE' });
      }

      return passport.authenticate(provider, { session: false }, (error, result) => {
        if (error || !result) {
          console.warn('SOCIAL_AUTH_FAILED', {
            provider,
            code: error?.code || 'UNKNOWN'
          });
          const loginUrl = new URL(frontendUrl || '/', frontendUrl || 'http://localhost');
          const errorCode = error?.code === 'SOCIAL_ACCOUNT_LINK_REQUIRED'
            ? 'SOCIAL_ACCOUNT_LINK_REQUIRED'
            : 'SOCIAL_LOGIN_FAILED';
          loginUrl.hash = `guardian-login?oauthError=${errorCode}`;
          return res.redirect(loginUrl.toString());
        }

        if (!req.session?.regenerate) {
          return res.status(503).json({ error: 'SESSION_SERVICE_UNAVAILABLE' });
        }

        return req.session.regenerate((sessionError) => {
          if (sessionError) return next(sessionError);
          req.session.guardianId = result.guardian.id;
          req.session.authVersion = result.authVersion || 0;
          req.session.sessionRole = 'guardian';
          return req.session.save((saveError) => {
            if (saveError) return next(saveError);
            const spaceUrl = new URL(frontendUrl || '/', frontendUrl || 'http://localhost');
            spaceUrl.hash = 'guardian-space';
            return res.redirect(spaceUrl.toString());
          });
        });
      })(req, res, next);
    });
  }

  return router;
}

module.exports = createAuthRoutes;
