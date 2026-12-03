const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runVerification } = require('../scripts/verify-deployment.cjs');

const workflow = readFileSync(join(__dirname, '../.github/workflows/ci.yml'), 'utf8');
// Use the flags from CI so a change to the production command is tested here as well.
const smokeFlags = new Map(Array.from(
  workflow.matchAll(/^\s*if node scripts\/verify-deployment\.cjs "\$(DEV_URL|PROD_URL)" ([^;\r\n]+); then\s*$/gm),
  ([, target, flags]) => [target, flags.trim().split(/\s+/)]
));
const candidate = 'a'.repeat(40);
const productionUrl = 'https://prod.example';

function simulateDeployment(overrides = {}) {
  const health = { status: 'healthy', server: 'running', commit: candidate, database: 'connected', ...overrides };
  const routes = new Map([
    ['/', [200, 'text/html', '<div id="root"></div><script src="/assets/app.js"></script><link href="/assets/app.css">']],
    ['/assets/app.js', [200, 'text/javascript', '// React bundle']],
    ['/assets/app.css', [200, 'text/css', 'body {}']],
    ['/health', [200, 'application/json', JSON.stringify(health)]],
    ['/api/lecciones', [401, 'application/json', '{"error":"CHILD_AUTHENTICATION_REQUIRED"}']],
    ['/api/child/learning/modules', [401, 'application/json', '{"error":"CHILD_AUTHENTICATION_REQUIRED"}']]
  ]);

  jest.spyOn(globalThis, 'fetch').mockImplementation(async url => {
    expect(routes.has(url.pathname)).toBe(true);
    const [status, contentType, body] = routes.get(url.pathname);
    return new globalThis.Response(body, { status, headers: { 'content-type': contentType } });
  });
}

beforeEach(() => {
  jest.replaceProperty(process, 'env', { ...process.env, EXPECTED_COMMIT: candidate });
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

test('production access smoke accepts a healthy deployment without the Dev catalog field', async () => {
  simulateDeployment();

  await expect(runVerification([productionUrl, ...smokeFlags.get('PROD_URL')])).resolves.toBeUndefined();
});

test.each([
  ['a different commit', productionUrl, { commit: 'b'.repeat(40) }, /Deployment commit does not match/],
  ['a disconnected database', productionUrl, { database: 'disconnected' }, /MongoDB must be connected/],
  ['an HTTP URL', 'http://prod.example', {}, /Deployment URL must use HTTPS/]
])('production access smoke rejects %s', async (_scenario, url, overrides, message) => {
  simulateDeployment(overrides);

  await expect(runVerification([url, ...smokeFlags.get('PROD_URL')])).rejects.toThrow(message);
});

test('development smoke still rejects a missing published catalog', async () => {
  simulateDeployment();

  await expect(runVerification(['https://dev.example', ...smokeFlags.get('DEV_URL')]))
    .rejects.toThrow(/learning catalog must be published/);
});

test('development smoke accepts a published catalog', async () => {
  simulateDeployment({ learningCatalog: 'published' });

  await expect(runVerification(['https://dev.example', ...smokeFlags.get('DEV_URL')])).resolves.toBeUndefined();
});
