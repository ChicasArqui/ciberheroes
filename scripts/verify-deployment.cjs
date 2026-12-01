const assert = require('node:assert/strict');

async function get(request, baseUrl, path, contentType) {
  const response = await request(new URL(path, baseUrl), {
    signal: AbortSignal.timeout(10000)
  });
  assert.equal(response.status, 200, path);
  assert.match(response.headers.get('content-type') || '', contentType, path);
  return response;
}

async function verifyHealth(baseUrl, {
  requireDatabase = false, expectedCommit = process.env.EXPECTED_COMMIT, request = fetch
} = {}) {
  const healthResponse = await get(request, baseUrl, '/health', /application\/json/);
  const health = await healthResponse.json();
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
  requireDatabase = false, expectedCommit = process.env.EXPECTED_COMMIT, request = fetch
} = {}) {
  const home = await get(request, baseUrl, '/', /text\/html/);
  const html = await home.text();
  assert.match(html, /<div id="root"><\/div>/);
  const entryPoint = html.match(/src="(\/assets\/[^"]+\.js)"/);
  assert.ok(entryPoint, 'React JavaScript entry point is missing');
  await get(request, baseUrl, entryPoint[1], /javascript/);
  const stylesheet = html.match(/href="(\/assets\/[^"]+\.css)"/);
  assert.ok(stylesheet, 'React stylesheet is missing');
  await get(request, baseUrl, stylesheet[1], /text\/css/);

  await verifyHealth(baseUrl, { requireDatabase, expectedCommit, request });

  const lessonsResponse = await request(new URL('/api/lecciones', baseUrl), {
    signal: AbortSignal.timeout(10000)
  });

  assert.equal(
    lessonsResponse.status,
    401,
    '/api/lecciones must reject unauthenticated access'
  );

  assert.match(
    lessonsResponse.headers.get('content-type') || '',
    /application\/json/
  );

  console.log('React, /health and protected /api/lecciones responded successfully.');
}

if (require.main === module) {
  verify(process.argv[2], {
    requireDatabase: process.argv.includes('--require-database'),
    request: process.argv.includes('--no-redirects')
      ? (url, options) => fetch(url, { ...options, redirect: 'error', cache: 'no-store' })
      : fetch
  }).catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = { verify, verifyHealth };
