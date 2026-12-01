jest.mock('nodemailer', () => ({
  createTransport: jest.fn()
}));

const nodemailer = require('nodemailer');
const {
  createPasswordResetUrl,
  getPasswordResetMailConfig,
  sendPasswordResetEmail
} = require('../src/modules/auth/password-reset-mail.service');

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

test('acepta SMTP autenticado y construye el enlace de recuperación en el hash', () => {
  const config = getPasswordResetMailConfig({
    NODE_ENV: 'development',
    SMTP_HOST: 'smtp.example.test',
    SMTP_PORT: '587',
    SMTP_SECURE: 'false',
    SMTP_FROM: 'CiberHéroes <no-reply@example.test>',
    SMTP_USER: 'sender',
    SMTP_PASSWORD: 'secret',
    FRONTEND_URL: 'http://localhost:5173?ignored=yes#old'
  });

  expect(config).toMatchObject({
    host: 'smtp.example.test',
    port: 587,
    secure: false,
    auth: { user: 'sender', pass: 'secret' }
  });
  expect(config.frontendUrl.search).toBe('');
  expect(config.frontendUrl.hash).toBe('');
  expect(createPasswordResetUrl('token-safe', config))
    .toBe('http://localhost:5173/#guardian-reset-password?token=token-safe');
});

test.each([
  ['host ausente', { SMTP_PORT: '587', SMTP_FROM: 'sender@example.test', FRONTEND_URL: 'http://localhost' }],
  ['puerto inválido', { SMTP_HOST: 'smtp.example.test', SMTP_PORT: '70000', SMTP_FROM: 'sender@example.test', FRONTEND_URL: 'http://localhost' }],
  ['auth parcial', { SMTP_HOST: 'smtp.example.test', SMTP_PORT: '587', SMTP_FROM: 'sender@example.test', SMTP_USER: 'sender', FRONTEND_URL: 'http://localhost' }],
  ['url inválida', { SMTP_HOST: 'smtp.example.test', SMTP_PORT: '587', SMTP_FROM: 'sender@example.test', FRONTEND_URL: 'javascript:alert(1)' }],
  ['credenciales en url', { SMTP_HOST: 'smtp.example.test', SMTP_PORT: '587', SMTP_FROM: 'sender@example.test', FRONTEND_URL: 'https://user:pass@example.test' }]
])('rechaza la configuración con %s', (_case, env) => {
  expect(getPasswordResetMailConfig(env)).toBeNull();
});

test('requiere HTTPS en producción', () => {
  const config = {
    SMTP_HOST: 'smtp.example.test',
    SMTP_PORT: '587',
    SMTP_FROM: 'sender@example.test',
    FRONTEND_URL: 'http://frontend.example.test'
  };
  expect(getPasswordResetMailConfig({ ...config, NODE_ENV: 'production' })).toBeNull();
  expect(getPasswordResetMailConfig({
    ...config,
    NODE_ENV: 'production',
    FRONTEND_URL: 'https://frontend.example.test'
  })).not.toBeNull();
});

test('envía el enlace con transporte SMTP autenticado', async () => {
  jest.replaceProperty(process, 'env', {
    ...process.env,
    SMTP_HOST: 'smtp.example.test',
    SMTP_PORT: '587',
    SMTP_SECURE: 'false',
    SMTP_FROM: 'sender@example.test',
    SMTP_USER: 'sender',
    SMTP_PASSWORD: 'secret',
    FRONTEND_URL: 'https://frontend.example.test'
  });
  const sendMail = jest.fn().mockResolvedValue({});
  nodemailer.createTransport.mockReturnValue({ sendMail });

  await sendPasswordResetEmail('guardian@example.test', 'token-safe');

  expect(nodemailer.createTransport).toHaveBeenCalledWith({
    host: 'smtp.example.test',
    port: 587,
    secure: false,
    auth: { user: 'sender', pass: 'secret' }
  });
  expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
    to: 'guardian@example.test',
    text: expect.stringContaining('#guardian-reset-password?token=token-safe')
  }));
});

test('falla explícitamente si SMTP no está configurado', async () => {
  const environment = { ...process.env };
  delete environment.SMTP_HOST;
  jest.replaceProperty(process, 'env', environment);
  await expect(sendPasswordResetEmail('guardian@example.test', 'token-safe'))
    .rejects.toMatchObject({ code: 'EMAIL_SERVICE_NOT_CONFIGURED' });
});
