const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const app = require('./app');
const { createRouteRateLimiters } = require('./config/route-rate-limit');
const { connectDB } = require('./config/database');
const { createSessionMiddleware } = require('./config/session');
const { isValidOrigin } = require('./config/origin');
const mongoose = require('mongoose');

const { createAuthRateLimiters } = require('./modules/auth/auth-rate-limit');
const { ensureAuthIndexes } = require('./modules/auth/auth-indexes');
const {
  createChildPinRateLimiter
} = require('./modules/profiles/child-auth-rate-limit');
const {
  createChildFamilySelectionRateLimiter
} = require('./modules/profiles/child-family-select-rate-limit');
const {
  createChildPinChangeRateLimiter
} = require('./modules/profiles/child-pin-change-rate-limit');
const {
  createGuardianProfileRateLimiters
} = require('./modules/profiles/guardian-profile-rate-limit');
const {
  ensureChildProfileIndexes
} = require('./modules/profiles/child-profile-indexes');

const PORT = process.env.PORT || 3000;

async function startServer() {
  if (!isValidOrigin(process.env.APP_ORIGIN)) {
    throw new Error('APP_ORIGIN_NOT_CONFIGURED');
  }

  await connectDB();
  await ensureChildProfileIndexes();
  await ensureAuthIndexes();

  const storeClient = mongoose.connection.getClient();
  const dbName = mongoose.connection.name;
  const secret = process.env.SESSION_SECRET;

  if (!secret) {
    throw new Error('SESSION_SECRET_NOT_CONFIGURED');
  }

  const sessionMiddleware = createSessionMiddleware();

  const authRateLimiters = createAuthRateLimiters({
    storeClient,
    dbName,
    secret
  });

  const childPinRateLimiter = createChildPinRateLimiter({
    storeClient,
    dbName,
    secret
  });
  const childFamilySelectionRateLimiter = createChildFamilySelectionRateLimiter({
    storeClient,
    dbName,
    secret
  });
  const childPinChangeRateLimiter = createChildPinChangeRateLimiter({
    storeClient,
    dbName,
    secret
  });
  const guardianProfileRateLimiters = createGuardianProfileRateLimiters({
    storeClient,
    dbName,
    secret
  });

  const routeRateLimiters = createRouteRateLimiters({
    storeClient,
    dbName,
    secret
  });

  await Promise.all([
    routeRateLimiters.ready,
    authRateLimiters.ready,
    childPinRateLimiter.ready,
    childFamilySelectionRateLimiter.ready,
    childPinChangeRateLimiter.ready,
    guardianProfileRateLimiters.ready
  ]);

  const serverApp = app.createApp({
    sessionMiddleware,
    routeRateLimiters,
    authRateLimiters,
    childPinRateLimiter,
    childFamilySelectionRateLimiter,
    childPinChangeRateLimiter,
    guardianProfileRateLimiters
  });

  serverApp.listen(PORT, '0.0.0.0', () => {
    console.log(`CiberHeroes API en puerto ${PORT}`);
  });
}

if (require.main === module) {
  startServer().catch(() => {
    console.error('No se pudo iniciar: revisa MongoDB, los índices y la sesión.');
    process.exitCode = 1;
  });
}

module.exports = { startServer };
