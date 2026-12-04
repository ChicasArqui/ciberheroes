const crypto = require('node:crypto');
const {
  authenticateChild,
  getChildProfilesForFamily,
  changeChildPin
} = require('./child-auth.service');
const { getClientIp } = require('../../config/client-ip');
const { destroyChildSession } = require('./child-auth.middleware');

const SELECTION_FLOW_MS = 10 * 60 * 1000;
const CHILD_SESSION_MS = 60 * 60 * 1000;

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((error) => {
      if (error) return reject(error);
      resolve();
    });
  });
}

function setSessionFlow(session, duration) {
  const expiresAt = new Date(Date.now() + duration);
  session.flowExpiresAt = expiresAt.toISOString();
  if (session.cookie) session.cookie.maxAge = duration;
}

function regenerateSession(req, initializeSession) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) {
        error.code = 'SESSION_UPDATE_FAILED';
        return reject(error);
      }

      initializeSession(req.session);

      saveSession(req).then(resolve).catch((saveError) => {
        saveError.code = 'SESSION_UPDATE_FAILED';
        reject(saveError);
      });
    });
  });
}

function regenerateChildSelectionSession(req, familyId) {
  return regenerateSession(req, (session) => {
    session.sessionRole = 'child-selection';
    session.familySelectionId = crypto.randomBytes(24).toString('hex');
    session.familyId = String(familyId);
    setSessionFlow(session, SELECTION_FLOW_MS);
  });
}

function regenerateChildSession(req, profile) {
  return regenerateSession(req, (session) => {
    session.sessionRole = 'child';
    session.childProfileId = String(profile.profileId);
    session.mustChangePin = profile.mustChangePin;
    session.childPinVersion = profile.pinVersion;
    setSessionFlow(
      session,
      profile.mustChangePin ? SELECTION_FLOW_MS : CHILD_SESSION_MS
    );
  });
}

function toChildProfileDto(profile) {
  const dto = {
    id: String(profile.profileId ?? profile._id ?? profile.id),
    nickname: profile.nickname,
    avatarId: profile.avatarId,
    mustChangePin: profile.mustChangePin
  };
  if (
    profile.scale !== undefined ||
    profile.equippedAccessoryId !== undefined ||
    profile.equippedAccessoryPosition !== undefined
  ) {
    dto.scale = profile.scale ?? 1;
    dto.equippedAccessoryId = profile.equippedAccessoryId ?? null;
    dto.equippedAccessoryPosition = profile.equippedAccessoryPosition ?? {
      x: 50,
      y: 25
    };
  }
  return dto;
}

async function selectChildFamilyController(req, res) {
  try {
    const selection = await getChildProfilesForFamily(req.body?.familyCode);
    await regenerateChildSelectionSession(req, selection.familyId);

    return res.status(200).json({ profiles: selection.profiles });
  } catch (error) {
    if (error.code === 'INVALID_INPUT') {
      return res.status(400).json({ error: 'INVALID_INPUT' });
    }

    if (error.code === 'FAMILY_NOT_FOUND') {
      return res.status(404).json({ error: 'FAMILY_NOT_FOUND' });
    }

    if (error.code === 'SESSION_UPDATE_FAILED') {
      return res.status(503).json({ error: 'FAMILY_LOOKUP_UNAVAILABLE' });
    }

    return res.status(500).json({ error: 'FAMILY_LOOKUP_FAILED' });
  }
}

async function loginChildController(req, res) {
  try {
    const { profileId, pin } = req.body || {};

    const profile = await authenticateChild(
      profileId,
      pin,
      res.locals.childPinRateLimiter,
      getClientIp(req),
      req.session.familyId
    );

    await regenerateChildSession(req, profile);

    return res.status(200).json({
      status: profile.mustChangePin ? 'PIN_CHANGE_REQUIRED' : 'VERIFIED',
      profile: toChildProfileDto(profile)
    });
  } catch (error) {
    if (error.code === 'SESSION_UPDATE_FAILED') {
      try {
        await destroyChildSession(req, res);
      } catch {
        // La cookie se limpia aunque el almacén de sesiones no responda.
      }
      return res.status(503).json({ error: 'SESSION_UPDATE_FAILED' });
    }

    if (error.code === 'INVALID_INPUT') {
      return res.status(400).json({ error: 'INVALID_INPUT' });
    }

    if (error.code === 'TOO_MANY_REQUESTS') {
      res.set('Retry-After', String(error.retryAfter));
      return res.status(429).json({
        error: 'TOO_MANY_REQUESTS',
        retryAfter: error.retryAfter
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

    if (error.code === 'CHILD_RATE_LIMITER_UNAVAILABLE') {
      return res.status(503).json({ error: 'AUTH_SERVICE_UNAVAILABLE' });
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
    await regenerateChildSession(req, profile);

    return res.status(200).json({
      status: 'PIN_CHANGED',
      profile: toChildProfileDto(profile)
    });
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
  if (
    !req.session ||
    req.session.guardianId ||
    (!req.session.childProfileId && !req.session.familySelectionId)
  ) {
    return res.status(401).json({
      error: 'CHILD_AUTHENTICATION_REQUIRED'
    });
  }

  try {
    await destroyChildSession(req, res);
    return res.status(200).json({ message: 'Sesión cerrada' });
  } catch {
    return res.status(500).json({
      error: 'INTERNAL_SERVER_ERROR'
    });
  }
}

function getChildSessionController(req, res) {
  return res.status(200).json({
    profile: toChildProfileDto({
      _id: req.childProfile._id,
      nickname: req.childProfile.nickname,
      avatarId: req.childProfile.avatarId,
      mustChangePin: req.childProfile.mustChangePin,
      scale: req.childProfile.scale,
      equippedAccessoryId: req.childProfile.equippedAccessoryId,
      equippedAccessoryPosition: req.childProfile.equippedAccessoryPosition
    })
  });
}

module.exports = {
  selectChildFamilyController,
  loginChildController,
  changeChildPinController,
  logoutChildController,
  getChildSessionController
};
