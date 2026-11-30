const {
  authenticateChild,
  changeChildPin
} = require('./child-auth.service');
const { getClientIp } = require('../../config/client-ip');
const { destroyChildSession } = require('./child-auth.middleware');

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((error) => {
      if (error) return reject(error);
      resolve();
    });
  });
}

function regenerateChildSession(req, profile) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) return reject(error);

      req.session.childProfileId = String(profile.profileId);
      req.session.mustChangePin = profile.mustChangePin;
      req.session.childPinVersion = profile.pinVersion;

      saveSession(req).then(resolve).catch(reject);
    });
  });
}

async function loginChildController(req, res) {
  try {
    const { profileId, pin } = req.body || {};

    const profile = await authenticateChild(
      profileId,
      pin,
      res.locals.childPinRateLimiter,
      getClientIp(req)
    );

    await regenerateChildSession(req, profile);

    return res.status(200).json({
      profile: {
        id: String(profile.profileId),
        nickname: profile.nickname,
        avatarId: profile.avatarId,
        mustChangePin: profile.mustChangePin
      }
    });
  } catch (error) {
    if (error.code === 'TOO_MANY_REQUESTS') {
      res.set('Retry-After', String(error.retryAfter));
      return res.status(429).json({
        error: 'TOO_MANY_REQUESTS'
      });
    }

    if (error.code === 'INVALID_CREDENTIALS') {
      return res.status(401).json({
        error: 'INVALID_CREDENTIALS'
      });
    }

    if (error.code === 'CLIENT_IP_INVALID') {
      return res.status(503).json({
        error: 'AUTH_SERVICE_UNAVAILABLE'
      });
    }

    return res.status(500).json({
      error: 'INTERNAL_SERVER_ERROR'
    });
  }
}

async function changeChildPinController(req, res) {
  let pinWasChanged = false;

  try {
    const profile = await changeChildPin(
      req.session.childProfileId,
      req.body?.newPin,
      req.body?.confirmationPin,
      req.session.childPinVersion ??
        (req.session.childAuthVersion === undefined
          ? null
          : Number(req.session.childAuthVersion) + 1)
    );

    pinWasChanged = true;
    req.session.mustChangePin = false;
    req.session.childPinVersion = profile.pinVersion;

    await saveSession(req);

    return res.status(200).json({ profile });
  } catch (error) {
    if (pinWasChanged) {
      // El PIN definitivo ya está guardado en MongoDB.
      // Se invalida la sesión para permitir un nuevo inicio
      // de sesión con el PIN definitivo si falla su persistencia.
      try {
        await destroyChildSession(req, res);
      } catch {
        // La cookie ya se limpió; no se devuelve éxito si el store falló.
      }

      return res.status(503).json({
        error: 'SESSION_UPDATE_FAILED',
        message: 'Inicia sesión nuevamente con tu nuevo PIN.'
      });
    }

    if (
      error.code === 'TEMPORARY_PIN_EXPIRED' ||
      error.code === 'CHILD_SESSION_INVALIDATED' ||
      error.code === 'PROFILE_NOT_FOUND'
    ) {
      try {
        await destroyChildSession(req, res);
      } catch {
        // No permitir continuar usando una sesión con PIN vencido o revocado.
      }

      const status = error.code === 'TEMPORARY_PIN_EXPIRED' ? 403 : 401;
      return res.status(status).json({ error: error.code });
    }

    const statusByCode = {
      INVALID_PIN: 400,
      PIN_MISMATCH: 400,
      PIN_MUST_DIFFER_FROM_TEMPORARY: 400,
      PIN_UPDATE_CONFLICT: 409,
      PIN_CHANGE_NOT_ALLOWED: 403
    };

    return res.status(statusByCode[error.code] || 500).json({
      error: statusByCode[error.code]
        ? error.code
        : 'INTERNAL_SERVER_ERROR'
    });
  }
}

async function logoutChildController(req, res) {
  if (!req.session?.childProfileId || req.session.guardianId) {
    return res.status(401).json({
      error: 'CHILD_AUTHENTICATION_REQUIRED'
    });
  }

  try {
    await destroyChildSession(req, res);
    return res.status(200).json({ message: 'CHILD_SESSION_CLOSED' });
  } catch {
    return res.status(500).json({
      error: 'INTERNAL_SERVER_ERROR'
    });
  }
}

module.exports = {
  loginChildController,
  changeChildPinController,
  logoutChildController
};
