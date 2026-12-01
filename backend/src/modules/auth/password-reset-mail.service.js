const { randomBytes } = require('node:crypto');
const { OAuth2Client } = require('google-auth-library');
const { isValidGuardianEmail } = require('./auth.validation');

const GMAIL_SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const GMAIL_REQUEST_TIMEOUT_MS = 15_000;
const RESET_EMAIL_SUBJECT = 'Restablece la contraseña de tu cuenta CiberHéroes';

function createError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function getPasswordResetMailConfig(env = process.env) {
  const clientId = env.GMAIL_CLIENT_ID?.trim();
  const clientSecret = env.GMAIL_CLIENT_SECRET?.trim();
  const refreshToken = env.GMAIL_REFRESH_TOKEN?.trim();
  const senderEmail = env.GMAIL_SENDER_EMAIL?.trim();
  const frontendUrl = env.FRONTEND_URL?.trim();

  if (!clientId || !clientSecret || !refreshToken ||
      !isValidGuardianEmail(senderEmail) || !frontendUrl) {
    return null;
  }

  let parsedFrontendUrl;
  try {
    parsedFrontendUrl = new URL(frontendUrl);
  } catch {
    return null;
  }

  if (!['http:', 'https:'].includes(parsedFrontendUrl.protocol) ||
      parsedFrontendUrl.username || parsedFrontendUrl.password ||
      (env.NODE_ENV === 'production' && parsedFrontendUrl.protocol !== 'https:')) {
    return null;
  }
  parsedFrontendUrl.search = '';
  parsedFrontendUrl.hash = '';

  return {
    clientId,
    clientSecret,
    refreshToken,
    senderEmail,
    frontendUrl: parsedFrontendUrl
  };
}

function createPasswordResetUrl(token, config) {
  const resetUrl = new URL(config.frontendUrl);
  resetUrl.hash = `guardian-reset-password?token=${encodeURIComponent(token)}`;
  return resetUrl.toString();
}

function encodeMimeBody(body) {
  return Buffer.from(body, 'utf8').toString('base64').match(/.{1,76}/g).join('\r\n');
}

function encodeMimeSubject(subject) {
  const chunks = [];
  let chunk = '';

  for (const character of subject) {
    const candidate = chunk + character;
    if (chunk && Buffer.from(candidate, 'utf8').toString('base64').length > 60) {
      chunks.push(chunk);
      chunk = character;
    } else {
      chunk = candidate;
    }
  }
  if (chunk) chunks.push(chunk);

  return chunks.map(part => (
    `=?UTF-8?B?${Buffer.from(part, 'utf8').toString('base64')}?=`
  )).join('\r\n ');
}

function createMimeMessage(email, resetUrl, senderEmail) {
  const boundary = randomBytes(18).toString('hex');
  const encodedSubject = encodeMimeSubject(RESET_EMAIL_SUBJECT);
  const text = `Usa este enlace para crear una nueva contraseña. Caduca en 30 minutos:\n\n${resetUrl}\n\nSi no solicitaste el cambio, ignora este mensaje.`;
  const html = `<p>Usa este enlace para crear una nueva contraseña. Caduca en 30 minutos:</p><p><a href="${resetUrl}">Restablecer contraseña</a></p><p>Si no solicitaste el cambio, ignora este mensaje.</p>`;

  return [
    `From: ${senderEmail}`,
    `To: ${email}`,
    `Subject: =?UTF-8?B?${encodedSubject}?=`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    encodeMimeBody(text),
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    encodeMimeBody(html),
    `--${boundary}--`,
    ''
  ].join('\r\n');
}

async function sendPasswordResetEmail(email, token) {
  const config = getPasswordResetMailConfig();
  if (!config) throw createError('EMAIL_SERVICE_NOT_CONFIGURED');

  const resetUrl = createPasswordResetUrl(token, config);
  let accessToken;
  try {
    const oauth2Client = new OAuth2Client({
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      transporterOptions: { timeout: GMAIL_REQUEST_TIMEOUT_MS }
    });
    oauth2Client.setCredentials({ refresh_token: config.refreshToken });
    const tokenResponse = await oauth2Client.getAccessToken();
    accessToken = tokenResponse?.token;
  } catch {
    throw createError('GMAIL_OAUTH_AUTHENTICATION_FAILED');
  }

  if (!accessToken) throw createError('GMAIL_OAUTH_AUTHENTICATION_FAILED');

  const raw = Buffer.from(
    createMimeMessage(email, resetUrl, config.senderEmail),
    'utf8'
  ).toString('base64url');

  let response;
  try {
    response = await fetch(GMAIL_SEND_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ raw }),
      signal: AbortSignal.timeout(GMAIL_REQUEST_TIMEOUT_MS)
    });
  } catch {
    throw createError('GMAIL_API_SEND_FAILED');
  }

  if (!response.ok) {
    throw createError(
      response.status === 401 || response.status === 403
        ? 'GMAIL_API_AUTHENTICATION_FAILED'
        : 'GMAIL_API_SEND_FAILED'
    );
  }
}

module.exports = {
  createPasswordResetUrl,
  getPasswordResetMailConfig,
  sendPasswordResetEmail
};
