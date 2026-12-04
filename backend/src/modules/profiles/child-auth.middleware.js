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

function flowHasExpired(session) {
  const expiration = new Date(session?.flowExpiresAt).getTime();
  return !Number.isFinite(expiration) || expiration <= Date.now();
}

function allowChildFamilyLookup(req, res, next) {
  const session = req.session;

  if (
    session?.guardianId ||
    session?.childProfileId ||
    session?.sessionRole === 'guardian' ||
    session?.sessionRole === 'child'
  ) {
    return res.status(403).json({ error: 'INVALID_SESSION_STATE' });
  }

  return next();
}

async function requirePinVerificationSelection(req, res, next) {
  const session = req.session;
  const hasSelection = Boolean(
    session?.familySelectionId &&
    session.familyId &&
    session.sessionRole === 'child-selection' &&
    !session.childProfileId &&
    !session.guardianId
  );

  if (!hasSelection) {
    return res.status(401).json({
      error: 'INVALID_CREDENTIALS',
      resetSelection: true
    });
  }

  if (flowHasExpired(session)) {
    try {
      await destroyChildSession(req, res);
      return res.status(401).json({
        error: 'INVALID_CREDENTIALS',
        resetSelection: true
      });
    } catch (error) {
      return next(error);
    }
  }

  return next();
}

async function rejectExpiredSession(req, res, next, error) {
  try {
    await destroyChildSession(req, res);
    return res.status(401).json({ error });
  } catch (destroyError) {
    return next(destroyError);
  }
}

async function requireFamilySelection(req, res, next) {
  const session = req.session;
  if (
    !session?.familySelectionId ||
    !session.familyId ||
    session.sessionRole !== 'child-selection' ||
    session.childProfileId ||
    session.guardianId
  ) {
    return res.status(401).json({ error: 'FAMILY_SELECTION_REQUIRED' });
  }

  if (flowHasExpired(session)) {
    return rejectExpiredSession(req, res, next, 'FAMILY_SELECTION_EXPIRED');
  }

  return next();
}

async function validateChildSession(req, res, next) {
  if (
    !req.session?.childProfileId ||
    req.session.guardianId ||
    req.session.familySelectionId ||
    (req.session.sessionRole && req.session.sessionRole !== 'child')
  ) {
    return rejectUnauthenticatedChild(res);
  }

  if (flowHasExpired(req.session)) {
    return rejectExpiredSession(req, res, next, 'SESSION_EXPIRED');
  }

  try {
    const profile = await ChildProfile.findById(req.session.childProfileId)
      .select('_id active pinVersion authVersion nickname avatarId mustChangePin scale equippedAccessoryId equippedAccessoryPosition')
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
  requireFamilySelection,
  requireChildSession,
  requireChildPinChange,
  requireCompletedChildSetup,
  destroyChildSession,
  allowChildFamilyLookup,
  requirePinVerificationSelection
};
