const { triggerDevelopment, verifyDevelopment } = require('../scripts/deploy-development.cjs');

const sha = 'a'.repeat(40);
const older = 'b'.repeat(40);
const newer = 'c'.repeat(40);
const hookUrl = 'https://api.render.example.test/deploy?key=fictitious&ref=obsolete';
const devUrl = 'https://dev.example.test';
const readMain = async () => sha;

function application(commits, lessonsStatus = 401) {
  let healthRequests = 0;
  return jest.fn(async (url, options) => {
    expect(options.redirect).toBe('error');
    expect(options.cache).toBe('no-store');
    expect(options.signal).toBeInstanceOf(AbortSignal);

    switch (url.pathname) {
      case '/health':
        return Response.json({
          status: 'healthy', server: 'running', database: 'connected', learningCatalog: 'published',
          commit: commits[Math.min(healthRequests++, commits.length - 1)]
        });
      case '/':
        return new Response('<div id="root"></div><script src="/assets/app.js"></script><link href="/assets/app.css">', {
          headers: { 'content-type': 'text/html' }
        });
      case '/assets/app.js':
        return new Response('', { headers: { 'content-type': 'text/javascript' } });
      case '/assets/app.css':
        return new Response('', { headers: { 'content-type': 'text/css' } });
      case '/api/guardian/family':
      case '/api/guardian/profiles':
        return Response.json(
          { error: 'AUTHENTICATION_REQUIRED' },
          { status: 401 }
        );
      case '/api/child/session':
      case '/api/child/learning/modules':
      case '/api/lecciones/1':
        return Response.json(
          { error: 'CHILD_AUTHENTICATION_REQUIRED' },
          { status: 401 }
        );
      case '/api/lecciones':
        return Response.json({ error: 'CHILD_AUTHENTICATION_REQUIRED' }, { status: lessonsStatus });
      default:
        throw new Error('Unexpected fixture path');
    }
  });
}

test.each([200, 202])('requests the exact Dev SHA once on HTTP %i', async status => {
  const request = jest.fn(async () => new Response(null, { status }));
  await triggerDevelopment({ sha, hookUrl, readMain, request });

  expect(request).toHaveBeenCalledTimes(1);
  const [[url, options]] = request.mock.calls;
  expect(url.searchParams.getAll('ref')).toEqual([sha]);
  expect(url.searchParams.get('key')).toBe('fictitious');
  expect(options).toMatchObject({ method: 'POST', redirect: 'error' });
});

test('a superseded run cannot invoke the hook before the next commit deploys', async () => {
  const request = jest.fn(async () => new Response(null, { status: 200 }));
  const currentMain = async () => newer;
  await expect(triggerDevelopment({ sha, hookUrl, request, readMain: currentMain }))
    .rejects.toThrow('superseded');
  expect(request).not.toHaveBeenCalled();

  await triggerDevelopment({ sha: newer, hookUrl, request, readMain: currentMain });
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][0].searchParams.get('ref')).toBe(newer);
});

test('does not retry or leak transport details after a hook failure', async () => {
  const request = jest.fn().mockRejectedValue(new Error(hookUrl));
  await expect(triggerDevelopment({ sha, hookUrl, readMain, request }))
    .rejects.toThrow(/^Render Dev hook request failed or timed out\. Check Render before retrying\.$/);
  expect(request).toHaveBeenCalledTimes(1);
});

test('waits through a slow rollout without checking assets of the old commit', async () => {
  const request = application([older, older, sha, sha]);
  await verifyDevelopment({ sha, devUrl, readMain, request, retryMs: 1, verificationMs: 1000 });

  const paths = request.mock.calls.map(([url]) => url.pathname);
  expect(paths.slice(0, 4)).toEqual(['/health', '/health', '/health', '/']);
  expect(paths.at(-1)).toBe('/api/lecciones');
});

test('fails at the deadline when Dev keeps reporting a different SHA', async () => {
  const request = application([older]);
  await expect(verifyDevelopment({ sha, devUrl, readMain, request, retryMs: 5, verificationMs: 35 }))
    .rejects.toThrow('Timed out');
  expect(request).toHaveBeenCalled();
  expect(request.mock.calls.every(([url]) => url.pathname === '/health')).toBe(true);
});

test('stops polling when main advances during a rollout', async () => {
  const request = application([older, newer]);
  const currentMain = jest.fn().mockResolvedValueOnce(sha).mockResolvedValue(newer);
  await expect(verifyDevelopment({
    sha, devUrl, readMain: currentMain, request, retryMs: 1, verificationMs: 1000
  })).rejects.toThrow('superseded');
  expect(request).toHaveBeenCalledTimes(1);
});

test('rejects the run if main advances during its final smoke checks', async () => {
  const currentMain = jest.fn().mockResolvedValueOnce(sha).mockResolvedValue(newer);
  await expect(verifyDevelopment({ sha, devUrl, readMain: currentMain, request: application([sha]), once: true }))
    .rejects.toThrow('superseded');
});

test('rejects a smoke check if anonymous lessons are publicly accessible', async () => {
  await expect(verifyDevelopment({ sha, devUrl, readMain, request: application([sha], 200), once: true }))
    .rejects.toThrow('did not pass the smoke test');
});
