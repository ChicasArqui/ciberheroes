const { verify, runVerification } = require('../scripts/verify-deployment.cjs');

const sha = 'a'.repeat(40);

const protectedRoutes = new Map(Object.entries({
  '/api/guardian/family': 'AUTHENTICATION_REQUIRED',
  '/api/guardian/profiles': 'AUTHENTICATION_REQUIRED',
  '/api/child/session': 'CHILD_AUTHENTICATION_REQUIRED',
  '/api/lecciones/1': 'CHILD_AUTHENTICATION_REQUIRED',
  '/api/child/learning/modules': 'CHILD_AUTHENTICATION_REQUIRED',
  '/api/lecciones': 'CHILD_AUTHENTICATION_REQUIRED'
}));

function createRequest(overrides = {}) {
  const responses = new Map(Object.entries(overrides));
  return jest.fn(async (url) => {
    const path = new URL(url).pathname;

    if (responses.has(path)) {
      return responses.get(path)();
    }

    switch (path) {
      case '/':
        return new Response(
          '<div id="root"></div>' +
          '<script src="/assets/app.js"></script>' +
          '<link href="/assets/app.css" rel="stylesheet">',
          { headers: { 'content-type': 'text/html' } }
        );

      case '/assets/app.js':
        return new Response('console.log("test");', {
          headers: { 'content-type': 'application/javascript' }
        });

      case '/assets/app.css':
        return new Response('body {}', {
          headers: { 'content-type': 'text/css' }
        });

      case '/health':
        return Response.json({
          status: 'healthy',
          server: 'running',
          database: 'connected',
          commit: sha
        });

      default:
        if (protectedRoutes.has(path)) {
          return Response.json(
            { error: protectedRoutes.get(path) },
            { status: 401 }
          );
        }

        throw new Error('Unexpected request: ' + path);
    }
  });
}

function run(request) {
  return verify('http://localhost:8080', {
    request,
    requireDatabase: true,
    expectedCommit: sha
  });
}

test('accepts a healthy application with six protected routes', async () => {
  const request = createRequest();

  await expect(run(request)).resolves.toBeUndefined();

  expect(request).toHaveBeenCalledTimes(10);
});

test.each(Array.from(protectedRoutes.keys()))(
  'rejects unauthenticated HTTP 200 on %s',
  async (path) => {
    const request = createRequest({
      [path]: () => Response.json({ data: [] })
    });

    await expect(run(request)).rejects.toThrow('expected HTTP 401');
  }
);

test.each(Array.from(protectedRoutes.keys()))(
  'rejects an incorrect authentication error on %s',
  async (path) => {
    const request = createRequest({
      [path]: () => Response.json(
        { error: 'WRONG_ERROR' },
        { status: 401 }
      )
    });

    await expect(run(request)).rejects.toThrow(
      'unexpected authentication error'
    );
  }
);

test('rejects a non-JSON authentication response', async () => {
  const request = createRequest({
    '/api/lecciones': () => new Response(
      'Unauthorized',
      { status: 401 }
    )
  });

  await expect(run(request)).rejects.toThrow('expected JSON');
});

test('rejects a deployment with an incorrect SHA', async () => {
  const request = createRequest({
    '/health': () => Response.json({
      status: 'healthy',
      server: 'running',
      database: 'connected',
      commit: 'b'.repeat(40)
    })
  });

  await expect(run(request)).rejects.toThrow(
    'Deployment commit does not match'
  );
});

test('rejects a disconnected database', async () => {
  const request = createRequest({
    '/health': () => Response.json({
      status: 'healthy',
      server: 'running',
      database: 'disconnected',
      commit: sha
    })
  });

  await expect(run(request)).rejects.toThrow(
    'MongoDB must be connected'
  );
});

test('production smoke rejects HTTP', async () => {
  await expect(verify('http://prod.example', { requireHttps: true, request: createRequest() }))
    .rejects.toThrow('Deployment URL must use HTTPS');
});

test('Dev smoke requires a published catalog', async () => {
  const options = { requireLearningCatalog: true, expectedCommit: sha };
  await expect(verify('https://dev.example', { ...options, request: createRequest() }))
    .rejects.toThrow('learning catalog must be published');
  const request = createRequest({
    '/health': () => Response.json({
      status: 'healthy', server: 'running', database: 'connected',
      commit: sha, learningCatalog: 'published'
    })
  });
  await expect(verify('https://dev.example', { ...options, request })).resolves.toBeUndefined();
});


test('simulates the Render ingress header only for the local Docker smoke', async () => {
  const request = jest.spyOn(globalThis, 'fetch').mockImplementation(createRequest());
  try {
    expect(() => runVerification(['https://prod.example', '--simulate-render-ingress']))
      .toThrow('restricted to the local Docker smoke test');
    expect(request).not.toHaveBeenCalled();

    await runVerification(['http://127.0.0.1:8080', '--simulate-render-ingress']);
    expect(request).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({
      headers: { 'CF-Connecting-IP': '127.0.0.1' }
    }));

    request.mockClear();
    await runVerification(['https://prod.example', '--require-https']);
    expect(request).toHaveBeenCalledWith(expect.any(URL), expect.not.objectContaining({
      headers: expect.anything()
    }));
  } finally {
    request.mockRestore();
  }
});
