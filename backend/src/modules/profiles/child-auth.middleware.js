const ChildProfile = require('./child-profile.model');

const CHILD_SESSION_COOKIE = 'ciberheroes.sid';

function clearChildSessionCookie(res) {
  res.clearCookie(CHILD_SESSION_COOKIE, {
    path: '/',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax'
  });
}

function destroyChildSession(req, res) {
  clearChildSessionCookie(res);

  if (!req.session?.destroy) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    req.session.destroy((error) => {
      if (error) return reject(error);
      resolve();
    });
  });
}

function rejectUnauthenticatedChild(res) {
  return res.status(401).json({
    error: 'CHILD_AUTHENTICATION_REQUIRED'
  });
}

async function validateChildSession(req, res, next) {
  // Las sesiones del Guardián comparten la misma cookie; nunca se destruyen aquí.
  if (!req.session?.childProfileId || req.session.guardianId) {
    return rejectUnauthenticatedChild(res);
  }

  try {
    const profile = await ChildProfile.findById(req.session.childProfileId)
      .select('_id active pinVersion authVersion')
      .lean();

    const sessionVersion = Number(
      req.session.childPinVersion ??
        (req.session.childAuthVersion === undefined
          ? 0
          : Number(req.session.childAuthVersion) + 1)
    );
    const profileVersion = Number(
      profile?.pinVersion ?? ((profile?.authVersion ?? 0) + 1)
    );

    if (!profile || profile.active === false || sessionVersion !== profileVersion) {
      await destroyChildSession(req, res);
      return rejectUnauthenticatedChild(res);
    }

    req.childProfile = profile;
    return next();
  } catch (error) {
    return next(error);
  }
}

function requireChildSession(req, res, next) {
  return validateChildSession(req, res, next);
}

function requireChildPinChange(req, res, next) {
  if (!req.session?.childProfileId) {
    return res.status(401).json({
      error: 'CHILD_AUTHENTICATION_REQUIRED'
    });
  }

  if (req.session.mustChangePin !== true) {
    return res.status(403).json({
      error: 'PIN_CHANGE_NOT_REQUIRED'
    });
  }

  return next();
}

function requireCompletedChildSetup(req, res, next) {
  return validateChildSession(req, res, (error) => {
    if (error) return next(error);

    if (req.session.mustChangePin !== false) {
      return res.status(403).json({
        error: 'PIN_CHANGE_REQUIRED'
      });
    }

    return next();
  });
}

module.exports = {
  requireChildSession,
  requireChildPinChange,
  requireCompletedChildSetup,
  destroyChildSession
};
