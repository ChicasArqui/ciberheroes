jest.mock('../src/modules/auth/password-reset.service', () => ({
  requestGuardianPasswordReset: jest.fn(),
  resetGuardianPassword: jest.fn()
}));

const request = require('./helpers/supertest');
const baseApp = require('../src/app');
const {
  requestGuardianPasswordReset,
  resetGuardianPassword
} = require('../src/modules/auth/password-reset.service');
const { createAuthRateLimiters } = require('../src/modules/auth/auth-rate-limit');

let app;

beforeEach(() => {
  jest.clearAllMocks();
  app = baseApp.createApp({ authRateLimiters: createAuthRateLimiters() });
  requestGuardianPasswordReset.mockResolvedValue(undefined);
  resetGuardianPassword.mockResolvedValue(undefined);
});

test('responde con el mismo mensaje genérico para solicitudes válidas', async () => {
  const response = await request(app)
    .post('/api/auth/password-reset/request')
    .send({ email: 'guardian@example.com' })
    .expect(202);

  expect(response.body.message).toMatch(/Si el correo está registrado/);
  expect(response.body).not.toHaveProperty('emailExists');
});

test('expone que el envío de correo debe configurarse sin revelar datos de la cuenta', async () => {
  requestGuardianPasswordReset.mockRejectedValue(
    Object.assign(new Error('EMAIL_SERVICE_NOT_CONFIGURED'), {
      code: 'EMAIL_SERVICE_NOT_CONFIGURED'
    })
  );

  await request(app)
    .post('/api/auth/password-reset/request')
    .send({ email: 'guardian@example.com' })
    .expect(503, { error: 'EMAIL_SERVICE_UNAVAILABLE' });
});

test('responde con error de servidor cuando la solicitud falla por otra causa', async () => {
    requestGuardianPasswordReset.mockRejectedValue(new Error('database unavailable'));
    await request(app)
      .post('/api/auth/password-reset/request')
      .send({ email: 'guardian@example.com' })
      .expect(500, { error: 'INTERNAL_SERVER_ERROR' });
});

test('limita solicitudes de recuperación por correo normalizado', async () => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await request(app)
      .post('/api/auth/password-reset/request')
      .send({ email: 'guardian@example.com' })
      .expect(202);
  }
  await request(app)
    .post('/api/auth/password-reset/request')
    .send({ email: ' GUARDIAN@EXAMPLE.COM ' })
    .expect(429);
  expect(requestGuardianPasswordReset).toHaveBeenCalledTimes(5);
});

test('limita intentos de confirmación por IP antes de procesar tokens', async () => {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    await request(app)
      .post('/api/auth/password-reset/confirm')
      .send({ token: 'token', password: 'pass', confirmationPassword: 'pass' })
      .expect(200);
  }
  await request(app)
    .post('/api/auth/password-reset/confirm')
    .send({ token: 'token', password: 'pass', confirmationPassword: 'pass' })
    .expect(429);
  expect(resetGuardianPassword).toHaveBeenCalledTimes(10);
});

test.each([
  ['INVALID_INPUT', 400],
  ['INVALID_OR_EXPIRED_RESET_TOKEN', 400],
  ['DATABASE_UNAVAILABLE', 500]
])('mapea errores de confirmación: %s', async (code, status) => {
  resetGuardianPassword.mockRejectedValue(Object.assign(new Error(code), { code }));
  await request(app)
    .post('/api/auth/password-reset/confirm')
    .send({ token: 'token', password: 'pass', confirmationPassword: 'pass' })
    .expect(status);
});
