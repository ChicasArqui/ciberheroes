jest.mock('google-auth-library', () => ({
  OAuth2Client: jest.fn()
}));

const { OAuth2Client } = require('google-auth-library');
const { OAuth2Client: RealOAuth2Client } = jest.requireActual('google-auth-library');
const {
  createPasswordResetUrl,
  getPasswordResetMailConfig,
  sendPasswordResetEmail
} = require('../src/modules/auth/password-reset-mail.service');

const configuredEnvironment = {
  NODE_ENV: 'development',
  GMAIL_CLIENT_ID: 'client-id',
  GMAIL_CLIENT_SECRET: 'client-secret',
  GMAIL_REFRESH_TOKEN: 'refresh-token',
  GMAIL_SENDER_EMAIL: 'sender@example.test',
  FRONTEND_URL: 'http://localhost:5173?ignored=yes#old'
};

let oauth2Client;

function configureProcessEnvironment() {
  jest.replaceProperty(process, 'env', {
    ...process.env,
    ...configuredEnvironment,
    FRONTEND_URL: 'https://frontend.example.test'
  });
}

function decodeMimeBodies(rawMessage) {
  return rawMessage
    .split('Content-Transfer-Encoding: base64\r\n\r\n')
    .slice(1)
    .map(part => part.split('\r\n--')[0].replace(/\r\n/g, ''))
    .map(body => Buffer.from(body, 'base64').toString('utf8'));
}

function getMimeHeader(rawMessage, name) {
  const lines = rawMessage.split('\r\n');
  const headerLine = lines.find(line => line.startsWith(`${name}:`));
  if (!headerLine) return '';

  let value = headerLine.slice(name.length + 1).trim();
  for (const line of lines.slice(lines.indexOf(headerLine) + 1)) {
    if (!/^[ \t]/.test(line)) break;
    value += ` ${line.trim()}`;
  }
  return value;
}

beforeEach(() => {
  jest.clearAllMocks();
  oauth2Client = {
    setCredentials: jest.fn(),
    getAccessToken: jest.fn().mockResolvedValue({ token: 'access-token' })
  };
  OAuth2Client.mockImplementation(() => oauth2Client);
  jest.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, status: 200 });
});

afterEach(() => {
  jest.restoreAllMocks();
});

test('acepta OAuth2 de Gmail completo y construye el enlace en el hash', () => {
  const config = getPasswordResetMailConfig(configuredEnvironment);

  expect(config).toMatchObject({
    clientId: 'client-id',
    clientSecret: 'client-secret',
    refreshToken: 'refresh-token',
    senderEmail: 'sender@example.test'
  });
  expect(config.frontendUrl.search).toBe('');
  expect(config.frontendUrl.hash).toBe('');
  expect(createPasswordResetUrl('token-safe', config))
    .toBe('http://localhost:5173/#guardian-reset-password?token=token-safe');
});

test.each([
  'GMAIL_CLIENT_ID',
  'GMAIL_CLIENT_SECRET',
  'GMAIL_REFRESH_TOKEN',
  'GMAIL_SENDER_EMAIL'
])('deshabilita la recuperación si falta %s', missingVariable => {
  const environment = Object.fromEntries(
    Object.entries(configuredEnvironment)
      .filter(([name]) => name !== missingVariable)
  );

  expect(getPasswordResetMailConfig(environment)).toBeNull();
});

test.each([
  ['url inválida', { FRONTEND_URL: 'javascript:alert(1)' }],
  ['credenciales en url', { FRONTEND_URL: 'https://user:pass@example.test' }],
  ['remitente inválido', { GMAIL_SENDER_EMAIL: 'not-an-email' }]
])('rechaza la configuración con %s', (_case, overrides) => {
  expect(getPasswordResetMailConfig({
    ...configuredEnvironment,
    ...overrides
  })).toBeNull();
});

test('requiere HTTPS en producción', () => {
  expect(getPasswordResetMailConfig({
    ...configuredEnvironment,
    NODE_ENV: 'production',
    FRONTEND_URL: 'http://frontend.example.test'
  })).toBeNull();
  expect(getPasswordResetMailConfig({
    ...configuredEnvironment,
    NODE_ENV: 'production',
    FRONTEND_URL: 'https://frontend.example.test'
  })).not.toBeNull();
});

test('renueva OAuth2 con el refresh token y envía el correo mediante Gmail API', async () => {
  configureProcessEnvironment();
  const refreshRequest = jest.fn().mockResolvedValue({
    data: { access_token: 'refreshed-access-token', expires_in: 3600 }
  });
  OAuth2Client.mockImplementation(options => {
    oauth2Client = new RealOAuth2Client(options);
    oauth2Client.transporter.request = refreshRequest;
    return oauth2Client;
  });

  await sendPasswordResetEmail('guardian@example.test', 'token-safe');

  expect(OAuth2Client).toHaveBeenCalledWith({
    clientId: 'client-id',
    clientSecret: 'client-secret',
    transporterOptions: { timeout: 15000 }
  });
  expect(oauth2Client.transporter.defaults.timeout).toBe(15000);
  expect(refreshRequest).toHaveBeenCalledWith(expect.objectContaining({
    method: 'POST',
    data: expect.any(URLSearchParams)
  }));
  const refreshForm = refreshRequest.mock.calls[0][0].data;
  expect(refreshForm.get('grant_type')).toBe('refresh_token');
  expect(refreshForm.get('refresh_token')).toBe('refresh-token');
  expect(refreshForm.get('client_id')).toBe('client-id');
  expect(refreshForm.get('client_secret')).toBe('client-secret');

  const [url, options] = fetch.mock.calls[0];
  expect(url).toBe('https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
  expect(options).toMatchObject({
    method: 'POST',
    headers: {
      Authorization: 'Bearer refreshed-access-token',
      'Content-Type': 'application/json'
    }
  });

  const { raw } = JSON.parse(options.body);
  const mimeMessage = Buffer.from(raw, 'base64url').toString('utf8');
  expect(mimeMessage).toContain('From: sender@example.test');
  expect(mimeMessage).toContain('To: guardian@example.test');
  const subjectHeader = getMimeHeader(mimeMessage, 'Subject');
  const encodedSubject = subjectHeader.match(/=\?UTF-8\?B\?[^?]+\?=/g) || [];
  expect(encodedSubject.length).toBeGreaterThan(1);
  expect(subjectHeader).toBe(encodedSubject.join(' '));
  expect(encodedSubject.every(word => word.length <= 75)).toBe(true);
  expect(encodedSubject.map(word => (
    Buffer.from(word.slice('=?UTF-8?B?'.length, -2), 'base64').toString('utf8')
  )).join('')).toBe('Restablece la contraseña de tu cuenta CiberHéroes');
  expect(decodeMimeBodies(mimeMessage).join('\n'))
    .toContain('#guardian-reset-password?token=token-safe');
  expect(options.signal).toBeInstanceOf(AbortSignal);
});

test('oculta errores sensibles al fallar la renovación OAuth2', async () => {
  configureProcessEnvironment();
  oauth2Client.getAccessToken.mockRejectedValue(
    new Error('refresh-token must not be exposed')
  );

  await expect(sendPasswordResetEmail('guardian@example.test', 'token-safe'))
    .rejects.toMatchObject({ code: 'GMAIL_OAUTH_AUTHENTICATION_FAILED' });
  expect(fetch).not.toHaveBeenCalled();
});

test('rechaza una respuesta OAuth2 sin access token', async () => {
  configureProcessEnvironment();
  oauth2Client.getAccessToken.mockResolvedValue({ token: null });

  await expect(sendPasswordResetEmail('guardian@example.test', 'token-safe'))
    .rejects.toMatchObject({ code: 'GMAIL_OAUTH_AUTHENTICATION_FAILED' });
  expect(fetch).not.toHaveBeenCalled();
});

test.each([
  [401, 'GMAIL_API_AUTHENTICATION_FAILED'],
  [403, 'GMAIL_API_AUTHENTICATION_FAILED'],
  [500, 'GMAIL_API_SEND_FAILED']
])('gestiona errores HTTP de Gmail API (%s) sin revelar su respuesta', async (status, code) => {
  configureProcessEnvironment();
  fetch.mockResolvedValue({ ok: false, status });

  await expect(sendPasswordResetEmail('guardian@example.test', 'token-safe'))
    .rejects.toMatchObject({ code });
});

test('gestiona errores de red sin propagar detalles sensibles', async () => {
  configureProcessEnvironment();
  fetch.mockRejectedValue(new Error('access-token must not be exposed'));

  await expect(sendPasswordResetEmail('guardian@example.test', 'token-safe'))
    .rejects.toMatchObject({ code: 'GMAIL_API_SEND_FAILED' });
});

test('falla explícitamente si Gmail API no está configurada', async () => {
  const environment = { ...process.env };
  delete environment.GMAIL_CLIENT_ID;
  jest.replaceProperty(process, 'env', environment);

  await expect(sendPasswordResetEmail('guardian@example.test', 'token-safe'))
    .rejects.toMatchObject({ code: 'EMAIL_SERVICE_NOT_CONFIGURED' });
  expect(OAuth2Client).not.toHaveBeenCalled();
});
