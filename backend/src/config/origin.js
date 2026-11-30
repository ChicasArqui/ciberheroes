const MUTATING_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

function parseOrigin(value) {
  if (typeof value !== 'string' || value.length === 0) return null;

  try {
    const url = new URL(value);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.origin !== value
    ) {
      return null;
    }

    return url.origin;
  } catch {
    return null;
  }
}

function isValidOrigin(value) {
  return parseOrigin(value) === value;
}

function requireAllowedOrigin(req, res, next) {
  if (!MUTATING_METHODS.has(req.method)) return next();

  const requestOrigin = parseOrigin(req.get('Origin'));
  const appOrigin = parseOrigin(process.env.APP_ORIGIN);

  if (!requestOrigin || !appOrigin || requestOrigin !== appOrigin) {
    return res.status(403).json({ error: 'ORIGIN_NOT_ALLOWED' });
  }

  return next();
}

module.exports = { isValidOrigin, requireAllowedOrigin };
