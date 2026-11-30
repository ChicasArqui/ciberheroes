const nodemailer = require('nodemailer');

function getPasswordResetMailConfig(env = process.env) {
  const host = env.SMTP_HOST?.trim();
  const port = Number(env.SMTP_PORT || 587);
  const from = env.SMTP_FROM?.trim();
  const user = env.SMTP_USER?.trim();
  const password = env.SMTP_PASSWORD;
  const frontendUrl = env.FRONTEND_URL?.trim();

  if (!host || !Number.isInteger(port) || port < 1 || port > 65535 ||
      !from || !frontendUrl || Boolean(user) !== Boolean(password)) {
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
    host,
    port,
    secure: env.SMTP_SECURE === 'true',
    from,
    auth: user ? { user, pass: password } : undefined,
    frontendUrl: parsedFrontendUrl
  };
}

function createPasswordResetUrl(token, config) {
  const resetUrl = new URL(config.frontendUrl);
  resetUrl.hash = `guardian-reset-password?token=${encodeURIComponent(token)}`;
  return resetUrl.toString();
}

async function sendPasswordResetEmail(email, token) {
  const config = getPasswordResetMailConfig();
  if (!config) {
    const error = new Error('EMAIL_SERVICE_NOT_CONFIGURED');
    error.code = 'EMAIL_SERVICE_NOT_CONFIGURED';
    throw error;
  }

  const resetUrl = createPasswordResetUrl(token, config);
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    ...(config.auth ? { auth: config.auth } : {})
  });

  await transporter.sendMail({
    from: config.from,
    to: email,
    subject: 'Restablece la contraseña de tu cuenta CiberHéroes',
    text: `Usa este enlace para crear una nueva contraseña. Caduca en 30 minutos:\n\n${resetUrl}\n\nSi no solicitaste el cambio, ignora este mensaje.`,
    html: `<p>Usa este enlace para crear una nueva contraseña. Caduca en 30 minutos:</p><p><a href="${resetUrl}">Restablecer contraseña</a></p><p>Si no solicitaste el cambio, ignora este mensaje.</p>`
  });
}

module.exports = {
  createPasswordResetUrl,
  getPasswordResetMailConfig,
  sendPasswordResetEmail
};
