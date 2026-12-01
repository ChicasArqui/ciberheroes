const { Passport } = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const FacebookStrategy = require('passport-facebook').Strategy;
const { authenticateSocialGuardian } = require('./social-auth.service');

function getSocialProviderConfigs(env = process.env) {
  const apiBase = env.PUBLIC_API_URL?.trim() ||
    (env.NODE_ENV === 'production' ? '' : 'http://localhost:3000');

  const providerSettings = [
    {
      provider: 'google',
      clientID: env.GOOGLE_CLIENT_ID?.trim(),
      clientSecret: env.GOOGLE_CLIENT_SECRET?.trim(),
      configuredCallbackURL: env.GOOGLE_CALLBACK_URL?.trim()
    },
    {
      provider: 'facebook',
      clientID: env.FACEBOOK_CLIENT_ID?.trim(),
      clientSecret: env.FACEBOOK_CLIENT_SECRET?.trim(),
      configuredCallbackURL: env.FACEBOOK_CALLBACK_URL?.trim()
    }
  ];

  const providers = {};
  for (const setting of providerSettings) {
    let callbackURL = setting.configuredCallbackURL;
    if (!callbackURL && apiBase) {
      try {
        callbackURL = new URL(`/api/auth/${setting.provider}/callback`, apiBase).toString();
      } catch {
        callbackURL = '';
      }
    }

    let validCallback = false;
    try {
      const callback = new URL(callbackURL);
      validCallback = ['http:', 'https:'].includes(callback.protocol) &&
        !callback.username && !callback.password &&
        !callback.search && !callback.hash &&
        callback.pathname === `/api/auth/${setting.provider}/callback` &&
        (env.NODE_ENV !== 'production' || callback.protocol === 'https:');
    } catch {
      validCallback = false;
    }

    if (setting.clientID && setting.clientSecret && validCallback) {
      providers[setting.provider] = {
        clientID: setting.clientID,
        clientSecret: setting.clientSecret,
        callbackURL
      };
    }
  }
  return providers;
}

function getFrontendUrl(env = process.env) {
  const configuredUrl = env.FRONTEND_URL?.trim() ||
    (env.NODE_ENV === 'production' ? '' : 'http://localhost:5173');
  try {
    const frontendUrl = new URL(configuredUrl);
    if (!['http:', 'https:'].includes(frontendUrl.protocol) ||
        frontendUrl.username || frontendUrl.password ||
        (env.NODE_ENV === 'production' && frontendUrl.protocol !== 'https:')) {
      return null;
    }
    frontendUrl.search = '';
    frontendUrl.hash = '';
    return frontendUrl;
  } catch {
    return null;
  }
}

function createSocialAuth(env = process.env) {
  const passport = new Passport();
  const providers = getSocialProviderConfigs(env);
  const frontendUrl = getFrontendUrl(env);

  if (providers.google && frontendUrl) {
    passport.use('google', new GoogleStrategy({
      ...providers.google,
      state: true,
      scope: ['profile', 'email']
    }, async (accessToken, refreshToken, profile, done) => {
      try {
        const result = await authenticateSocialGuardian({
          provider: 'google',
          providerId: profile.id,
          email: profile.emails?.[0]?.value,
          emailVerified: profile._json?.email_verified === true
        });
        return done(null, result);
      } catch (error) {
        return done(error);
      }
    }));
  }

  if (providers.facebook && frontendUrl) {
    passport.use('facebook', new FacebookStrategy({
      ...providers.facebook,
      state: true,
      profileFields: ['id', 'displayName', 'emails'],
      scope: ['email']
    }, async (accessToken, refreshToken, profile, done) => {
      try {
        const result = await authenticateSocialGuardian({
          provider: 'facebook',
          providerId: profile.id,
          email: profile.emails?.[0]?.value
        });
        return done(null, result);
      } catch (error) {
        return done(error);
      }
    }));
  }

  return {
    passport,
    providers: {
      google: providers.google && frontendUrl ? providers.google : undefined,
      facebook: providers.facebook && frontendUrl ? providers.facebook : undefined
    },
    frontendUrl
  };
}

module.exports = { createSocialAuth, getFrontendUrl, getSocialProviderConfigs };
