const assert = require('node:assert/strict');

async function get(baseUrl, path, contentType) {
  const response = await fetch(new URL(path, baseUrl), {
    signal: AbortSignal.timeout(10000),
    redirect: 'error',
    cache: 'no-store'
  });
  assert.equal(response.status, 200, path);
  assert.match(response.headers.get('content-type') || '', contentType, path);
  return response;
}

async function verify(baseUrl, {
  requireDatabase = false,
  requireLearningCatalog = false,
  requireHttps = false
} = {}) {
  if (requireHttps) {
    assert.equal(new URL(baseUrl).protocol, 'https:', 'Deployment URL must use HTTPS');
  }
  const home = await get(baseUrl, '/', /text\/html/);
  const html = await home.text();
  assert.match(html, /<div id="root"><\/div>/);
  const entryPoint = html.match(/src="(\/assets\/[^"]+\.js)"/);
  assert.ok(entryPoint, 'React JavaScript entry point is missing');
  await get(baseUrl, entryPoint[1], /javascript/);
  const stylesheet = html.match(/href="(\/assets\/[^"]+\.css)"/);
  assert.ok(stylesheet, 'React stylesheet is missing');
  await get(baseUrl, stylesheet[1], /text\/css/);

  const healthResponse = await get(baseUrl, '/health', /application\/json/);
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
  if (requireLearningCatalog) {
    assert.equal(health.learningCatalog, 'published', 'The Dev learning catalog must be published before serving traffic');
  }

  for (const path of ['/api/lecciones', '/api/child/learning/modules']) {
    const response = await fetch(new URL(path, baseUrl), {
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
      cache: 'no-store'
    });
    assert.equal(response.status, 401, path + ' must reject unauthenticated access');
    assert.match(response.headers.get('content-type') || '', /application\/json/, path);
    assert.equal((await response.json()).error, 'CHILD_AUTHENTICATION_REQUIRED', path);
  }
  console.log('React, /health and the protected learning routes responded successfully.');
}

function runVerification([baseUrl, ...flags]) {
  return verify(baseUrl, {
    requireDatabase: flags.includes('--require-database'),
    requireLearningCatalog: flags.includes('--require-learning-catalog'),
    requireHttps: flags.includes('--require-https')
  });
}

if (require.main === module) {
  runVerification(process.argv.slice(2)).catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = { runVerification };
