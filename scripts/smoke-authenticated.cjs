const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { verifyHealth } = require('./verify-deployment.cjs');

// The fixture may write only to the isolated service started by the Docker smoke job.
const origin = 'http://127.0.0.1:8080';

async function verifyAuthenticatedSmoke({ expectedCommit, appOrigin = origin, request = fetch } = {}) {
  assert.ok(/^[a-f0-9]{40}$/.test(expectedCommit || ''), 'Expected candidate SHA is required');
  const send = (pathname, options) => request(new URL(pathname, origin), {
    ...options,
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(10000)
  });
  await verifyHealth(new URL(origin), { expectedCommit, requireDatabase: true, request: send });

  // Simulate Render ingress only for the isolated loopback service.
  const headers = {
    Origin: appOrigin,
    'X-Forwarded-Proto': 'https',
    'CF-Connecting-IP': '127.0.0.1'
  };
  const registration = await send('/api/auth/register', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'smoke-' + randomUUID() + '@example.test',
      password: 'Smoke!' + randomBytes(24).toString('hex')
    })
  });
  assert.equal(registration.status, 201, 'Fixture registration failed');
  const session = registration.headers.getSetCookie()
    .find(value => value.startsWith('ciberheroes.sid='));
  assert.ok(session && /;\s*HttpOnly(?:;|$)/i.test(session) &&
    /;\s*Secure(?:;|$)/i.test(session), 'Expected secure session cookie');
  const cookie = session.split(';')[0];
  const authenticated = { ...headers, Cookie: cookie };
  const family = await send('/api/guardian/family', { headers: authenticated });
  assert.equal(family.status, 200, 'Authenticated family operation failed');
  const body = await family.json();
  assert.ok(typeof body.familyCode === 'string' && /^[A-Z0-9]{8}$/.test(body.familyCode),
    'Expected a persisted family code');
  const logout = await send('/api/auth/logout', { method: 'POST', headers: authenticated });
  assert.equal(logout.status, 200, 'Fixture logout failed');
  const revoked = await send('/api/guardian/family', { headers: authenticated });
  assert.equal(revoked.status, 401, 'Fixture session was not revoked');
}

if (require.main === module) {
  verifyAuthenticatedSmoke({
    expectedCommit: process.env.EXPECTED_COMMIT,
    appOrigin: process.env.APP_ORIGIN
  })
    .then(() => console.log('Isolated authenticated smoke passed.'))
    .catch(() => {
      console.error('Isolated authenticated smoke failed.');
      process.exitCode = 1;
    });
}

module.exports = { verifyAuthenticatedSmoke };
