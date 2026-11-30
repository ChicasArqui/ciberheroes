const Guardian = require('./guardian.model');

function requireGuardianSession(req, res, next) {
  if (!req.session?.guardianId) {
    return res.status(401).json({
      error: 'AUTHENTICATION_REQUIRED'
    });
  }

  return Guardian.findById(req.session.guardianId)
    .select('+authVersion')
    .then((guardian) => {
      if (!guardian || (req.session.authVersion || 0) !== (guardian.authVersion || 0)) {
        return res.status(401).json({
          error: 'AUTHENTICATION_REQUIRED'
        });
      }

      return next();
    })
    .catch(next);
}

module.exports = { requireGuardianSession };