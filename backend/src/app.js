const express = require('express');
const { createRouteRateLimiters, sendRouteRateLimitError } = require('./config/route-rate-limit');
const path = require('node:path');
const { getDatabaseStatus } = require('./config/database');
const { requireAllowedOrigin } = require('./config/origin');
const learningRoutes = require('./modules/learning/learning.routes');
const childLearningRoutes = require('./modules/learning/child-learning.routes');
const authRoutes = require('./modules/auth/auth.routes');
const { createAuthRateLimiters } = require('./modules/auth/auth-rate-limit');
const createGuardianRoutes = require('./modules/profiles/guardian.routes');
const createChildAuthRoutes = require('./modules/profiles/child-auth.routes');
const childProgressRoutes = require('./modules/progress/child-progress.routes');
const {
  createGuardianProfileRateLimiters
} = require('./modules/profiles/guardian-profile-rate-limit');
const {
  createChildFamilySelectionRateLimiter
} = require('./modules/profiles/child-family-select-rate-limit');

const frontendDist = path.resolve(__dirname, '../../frontend/dist');

const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' https://challenges.cloudflare.com",
  "style-src 'self' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "frame-src https://challenges.cloudflare.com",
  "form-action 'self'"
].join('; ');

function createApp({
  sessionMiddleware,
  routeRateLimiters = createRouteRateLimiters(),
  authRateLimiters = createAuthRateLimiters(),
  childPinRateLimiter,
  childFamilySelectionRateLimiter = createChildFamilySelectionRateLimiter(),
  childPinChangeRateLimiter,
  guardianProfileRateLimiters = createGuardianProfileRateLimiters(),
  learningCatalogPublished = false
} = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': contentSecurityPolicy,
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff'
    });
    next();
  });

  if (process.env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
  }

  app.use(['/api/auth', '/api/guardian', '/api/child'], (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.use(requireAllowedOrigin);
  app.use(express.json());

  if (sessionMiddleware) {
    app.use(sessionMiddleware);
  }

  app.use('/api/lecciones', learningRoutes);
  app.use('/api/child/learning', childLearningRoutes);
  app.use('/api/auth', authRoutes(authRateLimiters, routeRateLimiters));
  app.use('/api/guardian', createGuardianRoutes(guardianProfileRateLimiters, routeRateLimiters));
  app.use(
    '/api/child',
    createChildAuthRoutes(
      childPinRateLimiter,
      childFamilySelectionRateLimiter,
      routeRateLimiters,
      childPinChangeRateLimiter
    )
  );
  app.use('/api/child', childProgressRoutes);

  app.get('/health', (req, res) => {
    res.status(200).json({
      status: 'healthy',
      server: 'running',
      commit: process.env.RENDER_GIT_COMMIT || 'local',
      database: getDatabaseStatus(),
      ...(learningCatalogPublished && { learningCatalog: 'published' })
    });
  });

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Ruta de API no encontrada' });
  });

  app.use(express.static(frontendDist));

  app.use((req, res) => {
    res.status(404).type('text/plain').send('Recurso no encontrado');
  });

  app.use(sendRouteRateLimitError);
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);

    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'INVALID_INPUT' });
    }

    if (error.type === 'entity.too.large') {
      return res.status(413).json({ error: 'PAYLOAD_TOO_LARGE' });
    }

    return res.status(500).json({ error: 'INTERNAL_SERVER_ERROR' });
  });

  return app;
}

const app = createApp();
app.createApp = createApp;

module.exports = app;
