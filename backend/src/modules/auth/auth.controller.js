const {
  registerGuardian,
  loginGuardian
} = require('./auth.service');
const {
  requestGuardianPasswordReset,
  resetGuardianPassword
} = require('./password-reset.service');

function registrationWithoutSession(req, res, result) {
  clearGuardianCookie(res);
  const complete = () => {
    // Evitar que express-session vuelva a guardar una sesión incompleta al responder.
    req.session = null;
    return res.status(201).json({
      guardian: result.guardian,
      sessionCreated: false
    });
  };
  if (req.session?.destroy) return req.session.destroy(complete);
  return complete();
}

async function registerGuardianController(req, res) {
  try {
    const result = await registerGuardian(req.body);

    req.session.regenerate((sessionError) => {
      if (sessionError) {
        return registrationWithoutSession(req, res, result);
      }

      req.session.guardianId = result.guardian.id;
      req.session.authVersion = result.authVersion || 0;
      req.session.sessionRole = 'guardian';

      req.session.save((saveError) => {
        if (saveError) {
          return registrationWithoutSession(req, res, result);
        }

        return res.status(201).json({ guardian: result.guardian });
      });
    });
  } catch (error) {
    if (error.code === 'INVALID_INPUT') {
      return res.status(400).json({ error: 'INVALID_INPUT' });
    }

    if (error.code === 'EMAIL_ALREADY_EXISTS') {
      return res.status(409).json({ error: 'EMAIL_ALREADY_EXISTS' });
    }

    return res.status(500).json({
      error: 'INTERNAL_SERVER_ERROR'
    });
  }
}

async function loginGuardianController(req, res) {
  try {
    const result = await loginGuardian(req.body);
    await res.locals.settleLoginAttempt?.('success');

    req.session.regenerate((sessionError) => {
      if (sessionError) {
        return res.status(500).json({
          error: 'INTERNAL_SERVER_ERROR'
        });
      }

      req.session.guardianId = result.guardian.id;
      req.session.authVersion = result.authVersion || 0;
      req.session.sessionRole = 'guardian';

      req.session.save((saveError) => {
        if (saveError) {
          return res.status(500).json({
            error: 'INTERNAL_SERVER_ERROR'
          });
        }

        return res.status(200).json({ guardian: result.guardian });
      });
    });
  } catch (error) {
    try {
      await res.locals.settleLoginAttempt?.(
        error.code === 'INVALID_CREDENTIALS' ? 'failure' : 'error'
      );
    } catch {
      return res.status(503).json({ error: 'AUTH_SERVICE_UNAVAILABLE' });
    }
    if (error.code === 'INVALID_INPUT') {
      return res.status(400).json({ error: 'INVALID_INPUT' });
    }

    if (error.code === 'INVALID_CREDENTIALS') {
      return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
    }

    return res.status(500).json({
      error: 'INTERNAL_SERVER_ERROR'
    });
  }
}

function clearGuardianCookie(res) {
  const isProduction = process.env.NODE_ENV === 'production';

  res.clearCookie('ciberheroes.sid', {
    path: '/',
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax'
  });
}

function logoutGuardianController(req, res) {
  const childLogout = req.get('X-Logout-Scope') === 'child';
  if (
    childLogout &&
    (req.session?.guardianId || req.session?.sessionRole === 'guardian')
  ) {
    return res.status(200).json({ message: 'Sesión cerrada' });
  }

  if (!req.session) {
    clearGuardianCookie(res);
    return res.status(200).json({
      message: 'Sesión cerrada'
    });
  }

  return req.session.destroy((error) => {
    clearGuardianCookie(res);

    if (error) {
      return res.status(500).json({
        error: 'INTERNAL_SERVER_ERROR'
      });
    }

    return res.status(200).json({
      message: 'Sesión cerrada'
    });
  });
}

async function requestGuardianPasswordResetController(req, res) {
  try {
    await requestGuardianPasswordReset(req.body);
    return res.status(202).json({
      message: 'Si el correo está registrado, recibirás instrucciones para restablecer tu contraseña.'
    });
  } catch (error) {
    if (error.code === 'EMAIL_SERVICE_NOT_CONFIGURED') {
      return res.status(503).json({ error: 'EMAIL_SERVICE_UNAVAILABLE' });
    }

    return res.status(500).json({ error: 'INTERNAL_SERVER_ERROR' });
  }
}

async function resetGuardianPasswordController(req, res) {
  try {
    await resetGuardianPassword(req.body);
    return res.status(200).json({
      message: 'La contraseña se actualizó. Inicia sesión con tu nueva contraseña.'
    });
  } catch (error) {
    if (error.code === 'INVALID_INPUT') {
      return res.status(400).json({ error: 'INVALID_INPUT' });
    }

    if (error.code === 'INVALID_OR_EXPIRED_RESET_TOKEN') {
      return res.status(400).json({ error: 'INVALID_OR_EXPIRED_RESET_TOKEN' });
    }

    return res.status(500).json({ error: 'INTERNAL_SERVER_ERROR' });
  }
}

module.exports = {
  registerGuardianController,
  loginGuardianController,
  logoutGuardianController,
  requestGuardianPasswordResetController,
  resetGuardianPasswordController
};
