const { isIP } = require('node:net');
const ipaddr = require('ipaddr.js');

function normalizeIp(value) {
  if (typeof value !== 'string' || !isIP(value.trim())) {
    const error = new Error('IP de ingreso de Render no disponible');
    error.code = 'CLIENT_IP_INVALID';
    throw error;
  }

  return ipaddr.process(value.trim()).toString();
}

function getClientIp(req, renderIngress = process.env.RENDER === 'true') {
  // En Render, Cloudflare provee este encabezado; en otros entornos se usa req.ip.
  const forwarded = renderIngress ? req.get('CF-Connecting-IP') : req.ip;
  return normalizeIp(forwarded);
}

module.exports = {
  getClientIp,
  normalizeIp
};
