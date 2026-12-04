const assert = require('node:assert/strict');

async function get(request, baseUrl, path, contentType) {
  const response = await request(new URL(path, baseUrl), {
    signal: AbortSignal.timeout(10000),
    redirect: 'error',
    cache: 'no-store'
  });
  assert.equal(response.status, 200, path);
  assert.match(response.headers.get('content-type') || '', contentType, path);
  return response;
}

async function verifyHealth(baseUrl, {
  requireDatabase = false, requireLearningCatalog = false, expectedCommit = process.env.EXPECTED_COMMIT, request = fetch
} = {}) {
  const healthResponse = await get(request, baseUrl, '/health', /application\/json/);
  const health = await healthResponse.json();
  if (requireLearningCatalog) {
    assert.equal(health.learningCatalog, 'published', 'The Dev learning catalog must be published before serving traffic');
  }
  assert.equal(health.status, 'healthy');
  assert.equal(health.server, 'running');
  if (expectedCommit) {
    assert.equal(health.commit, expectedCommit, 'Deployment commit does not match this workflow run');
  }
  assert.match(health.database || '', /^(connected|disconnected)$/);
  if (requireDatabase) {
    assert.equal(health.database, 'connected', 'MongoDB must be connected');
  }
}

async function verify(baseUrl, {
  requireHttps = false, requireDatabase = false, requireLearningCatalog = false, expectedCommit = process.env.EXPECTED_COMMIT, request = fetch
} = {}) {
  if (requireHttps) assert.equal(new URL(baseUrl).protocol, 'https:', 'Deployment URL must use HTTPS');
  const home = await get(request, baseUrl, '/', /text\/html/);
  const html = await home.text();
  assert.match(html, /<div id="root"><\/div>/);
  const entryPoint = html.match(/src="(\/assets\/[^"]+\.js)"/);
  assert.ok(entryPoint, 'React JavaScript entry point is missing');
  await get(request, baseUrl, entryPoint[1], /javascript/);
  const stylesheet = html.match(/href="(\/assets\/[^"]+\.css)"/);
  assert.ok(stylesheet, 'React stylesheet is missing');
  await get(request, baseUrl, stylesheet[1], /text\/css/);

  await verifyHealth(baseUrl, { requireDatabase, requireLearningCatalog, expectedCommit, request });

  const protectedRoutes = [
    ['/api/guardian/family', 'AUTHENTICATION_REQUIRED'],
    ['/api/guardian/profiles', 'AUTHENTICATION_REQUIRED'],
    ['/api/child/session', 'CHILD_AUTHENTICATION_REQUIRED'],
    ['/api/lecciones/1', 'CHILD_AUTHENTICATION_REQUIRED'],
    ['/api/child/learning/modules', 'CHILD_AUTHENTICATION_REQUIRED'],
    ['/api/lecciones', 'CHILD_AUTHENTICATION_REQUIRED']
  ];

  for (const [path, expectedError] of protectedRoutes) {
    const response = await request(new URL(path, baseUrl), {
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
      cache: 'no-store'
    });

    assert.equal(response.status, 401, `${path}: expected HTTP 401`);

    assert.match(
      response.headers.get('content-type') || '',
      /application\/json/,
      `${path}: expected JSON`
    );

    const body = await response.json();

    assert.ok(
      body?.error === expectedError,
      `${path}: unexpected authentication error`
    );
  }

  console.log('React, health and six protected routes passed smoke checks.');
}

function runVerification([baseUrl, ...flags]) {
  const simulateRenderIngress = flags.includes('--simulate-render-ingress');
  if (simulateRenderIngress && new URL(baseUrl).origin !== 'http://127.0.0.1:8080') {
    throw new Error('Simulated Render ingress is restricted to the local Docker smoke test.');
  }

  return verify(baseUrl, {
    requireDatabase: flags.includes('--require-database'),
    requireLearningCatalog: flags.includes('--require-learning-catalog'),
    requireHttps: flags.includes('--require-https'),
    request: simulateRenderIngress
      ? (url, options) => fetch(url, { ...options, headers: { 'CF-Connecting-IP': '127.0.0.1' } })
      : fetch
  });
}

if (require.main === module) {
  Promise.resolve().then(() => runVerification(process.argv.slice(2))).catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = { verify, verifyHealth, runVerification };
