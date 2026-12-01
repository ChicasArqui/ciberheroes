const mockPassport = {
  initialize: jest.fn(() => (req, res, next) => next()),
  authenticate: jest.fn((provider, options, callback) => (req, res) => {
    if (callback) {
      if (req.query.authError) {
        return callback(Object.assign(new Error('social failure'), {
          code: req.query.authError
        }), null);
      }
      if (req.query.noResult) return callback(null, null);
      return callback(null, {
        authVersion: 3,
        guardian: { id: 'guardian-social' }
      });
    }
    return res.status(204).end();
  })
};
const mockProviders = {
  google: { clientID: 'google-client' },
  facebook: undefined
};
const mockFrontendUrl = new URL('https://frontend.example.test/');

jest.mock('../src/modules/auth/social-auth', () => ({
  createSocialAuth: jest.fn(() => ({
    passport: mockPassport,
    providers: mockProviders,
    frontendUrl: mockFrontendUrl
  }))
}));

jest.mock('../src/modules/auth/password-reset-mail.service', () => ({
  getPasswordResetMailConfig: jest.fn(() => ({ configured: true })),
  sendPasswordResetEmail: jest.fn()
}));

const request = require('./helpers/supertest');
const baseApp = require('../src/app');
const { createSocialAuth } = require('../src/modules/auth/social-auth');
const { getPasswordResetMailConfig } = require('../src/modules/auth/password-reset-mail.service');

let app;
let session;

function createSessionMiddleware() {
  return (req, res, next) => {
    session = {
      regenerate(callback) {
        callback(null);
      },
      save(callback) {
        callback(null);
      }
    };
    req.session = session;
    next();
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockProviders.google = { clientID: 'google-client' };
  mockProviders.facebook = undefined;
  app = baseApp.createApp({ sessionMiddleware: createSessionMiddleware() });
});

test('publica únicamente los proveedores configurados y disponibilidad de recuperación', async () => {
  getPasswordResetMailConfig.mockReturnValueOnce(null);
  const response = await request(app).get('/api/auth/providers').expect(200);
  expect(response.body).toEqual({ passwordReset: false, google: true, facebook: false });
  expect(createSocialAuth).toHaveBeenCalled();
});

test('publica la recuperación habilitada sin exponer la configuración de Gmail', async () => {
  getPasswordResetMailConfig.mockReturnValueOnce({
    clientId: 'private-client-id',
    clientSecret: 'private-client-secret',
    refreshToken: 'private-refresh-token'
  });

  const response = await request(app).get('/api/auth/providers').expect(200);

  expect(response.body).toEqual({ passwordReset: true, google: true, facebook: false });
  expect(JSON.stringify(response.body)).not.toContain('private-');
});

test('inicia el flujo de Google y rechaza el acceso social deshabilitado', async () => {
  await request(app).get('/api/auth/google').expect(204);
  expect(mockPassport.authenticate).toHaveBeenCalledWith(
    'google',
    { scope: ['profile', 'email'] }
  );
  await request(app).get('/api/auth/facebook').expect(503, {
    error: 'SOCIAL_AUTH_UNAVAILABLE'
  });
});

test('habilita Facebook solo cuando existe su configuración y completa el login', async () => {
  mockProviders.facebook = { clientID: 'facebook-client' };
  app = baseApp.createApp({ sessionMiddleware: createSessionMiddleware() });

  await request(app).get('/api/auth/facebook').expect(204);
  expect(mockPassport.authenticate).toHaveBeenCalledWith(
    'facebook',
    { scope: ['email'] }
  );
  const response = await request(app).get('/api/auth/facebook/callback').expect(302);
  expect(response.headers.location).toBe('https://frontend.example.test/#guardian-space');
});

test('la callback de proveedor deshabilitado permanece cerrada', async () => {
  await request(app).get('/api/auth/facebook/callback').expect(503, {
    error: 'SOCIAL_AUTH_UNAVAILABLE'
  });
});

test('una callback exitosa regenera y guarda una sesión antes de redirigir', async () => {
  const response = await request(app).get('/api/auth/google/callback').expect(302);
  expect(response.headers.location).toBe('https://frontend.example.test/#guardian-space');
  expect(session.guardianId).toBe('guardian-social');
  expect(session.authVersion).toBe(3);
  expect(mockPassport.authenticate).toHaveBeenCalledWith(
    'google',
    { session: false },
    expect.any(Function)
  );
});

test('no crea sesión si la cuenta social ya está asociada a otro correo', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const response = await request(app)
    .get('/api/auth/google/callback?authError=SOCIAL_ACCOUNT_LINK_REQUIRED')
    .expect(302);
  expect(response.headers.location).toBe(
    'https://frontend.example.test/#guardian-login?oauthError=SOCIAL_ACCOUNT_LINK_REQUIRED'
  );
  expect(warn).toHaveBeenCalledWith('SOCIAL_AUTH_FAILED', {
    provider: 'google',
    code: 'SOCIAL_ACCOUNT_LINK_REQUIRED'
  });
  warn.mockRestore();
});

test('maneja errores externos, identidades vacías y fallos al persistir la sesión', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const failure = await request(app)
    .get('/api/auth/google/callback?authError=UNKNOWN')
    .expect(302);
  expect(failure.headers.location).toContain('oauthError=SOCIAL_LOGIN_FAILED');
  await request(app)
    .get('/api/auth/google/callback?noResult=1')
    .expect(302);
  warn.mockRestore();

  const noSessionApp = baseApp.createApp();
  await request(noSessionApp).get('/api/auth/google/callback')
    .expect(503, { error: 'SESSION_SERVICE_UNAVAILABLE' });
});

test('rechaza errores al regenerar o guardar la sesión social', async () => {
  const sessionError = new Error('session store failed');
  const failingApp = baseApp.createApp({
    sessionMiddleware(req, res, next) {
      req.session = {
        regenerate(callback) {
          callback(sessionError);
        },
        save(callback) {
          callback(sessionError);
        }
      };
      next();
    }
  });

  await request(failingApp).get('/api/auth/google/callback').expect(500);

  const saveFailingApp = baseApp.createApp({
    sessionMiddleware(req, res, next) {
      req.session = {
        regenerate(callback) {
          callback(null);
        },
        save(callback) {
          callback(sessionError);
        }
      };
      next();
    }
  });
  await request(saveFailingApp).get('/api/auth/google/callback').expect(500);
});
