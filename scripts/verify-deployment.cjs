const assert = require('node:assert/strict');

async function verify(baseUrl, { requireDatabase = false, requireHttps = false } = {}) {
  const origin = new URL(baseUrl);
  if (requireHttps) {
    assert.equal(origin.protocol, 'https:', 'Deployment URL must use HTTPS');
  }

  function request(path) {
    return fetch(new URL(path, origin), {
      redirect: requireHttps ? 'error' : 'follow',
      signal: AbortSignal.timeout(10000)
    });
  }

  async function get(path, contentType) {
    const response = await request(path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type') || '', contentType, path);
    return response;
  }

  const home = await get('/', /text\/html/);
  const html = await home.text();
  assert.match(html, /<div id="root"><\/div>/);
  const entryPoint = html.match(/src="(\/assets\/[^"]+\.js)"/);
  assert.ok(entryPoint, 'React JavaScript entry point is missing');
  await get(entryPoint[1], /javascript/);
  const stylesheet = html.match(/href="(\/assets\/[^"]+\.css)"/);
  assert.ok(stylesheet, 'React stylesheet is missing');
  await get(stylesheet[1], /text\/css/);

  const healthResponse = await get('/health', /application\/json/);
  const health = await healthResponse.json();
  assert.equal(health.status, 'healthy');
  assert.equal(health.server, 'running');
  if (process.env.EXPECTED_COMMIT) {
    assert.equal(health.commit, process.env.EXPECTED_COMMIT, 'Deployment commit does not match this workflow run');
  }
  assert.match(health.database || '', /^(connected|disconnected)$/);
  if (requireDatabase) {
    assert.equal(health.database, 'connected', 'MongoDB must be connected');
  }

  const lessonsResponse = await request('/api/lecciones');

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

verify(process.argv[2], {
  requireDatabase: process.argv.includes('--require-database'),
  requireHttps: process.argv.includes('--require-https')
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
