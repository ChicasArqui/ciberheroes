const { verifyAuthenticatedSmoke } = require('../scripts/smoke-authenticated.cjs');

const expectedCommit = 'a'.repeat(40);
const health = commit => Response.json({
  status: 'healthy', server: 'running', database: 'connected', commit
});

test('checks a real cookie contract, protected family operation and revocation in smoke order', async () => {
  const request = jest.fn()
    .mockResolvedValueOnce(health(expectedCommit))
    .mockResolvedValueOnce(new Response(null, {
      status: 201, headers: { 'Set-Cookie': 'ciberheroes.sid=fixture; Secure; HttpOnly' }
    }))
    .mockResolvedValueOnce(Response.json({ familyCode: 'AB12CD34' }))
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(Response.json({}, { status: 401 }));
  const appOrigin = 'https://dev.example';
  await verifyAuthenticatedSmoke({ expectedCommit, appOrigin, request });
  expect(request.mock.calls[1][1].headers).toMatchObject({
    Origin: appOrigin,
    'X-Forwarded-Proto': 'https',
    'CF-Connecting-IP': '127.0.0.1'
  });

  expect(request.mock.calls.map(([url]) => url.origin)).toEqual(Array(5).fill('http://127.0.0.1:8080'));
  expect(request.mock.calls.map(([url]) => url.pathname)).toEqual([
    '/health', '/api/auth/register', '/api/guardian/family', '/api/auth/logout', '/api/guardian/family'
  ]);
  expect(request.mock.calls[2][1].headers.Cookie).toBe('ciberheroes.sid=fixture');
  expect(request.mock.calls[4][1].headers.Cookie).toBe('ciberheroes.sid=fixture');
});

test('does not create fixtures when the service SHA differs', async () => {
  const request = jest.fn().mockResolvedValueOnce(health('b'.repeat(40)));
  await expect(verifyAuthenticatedSmoke({ expectedCommit, request })).rejects
    .toThrow('Deployment commit does not match this workflow run');
  expect(request).toHaveBeenCalledTimes(1);
});

test('fails closed when registration does not issue a secure session', async () => {
  const request = jest.fn()
    .mockResolvedValueOnce(health(expectedCommit))
    .mockResolvedValueOnce(new Response(null, {
      status: 201, headers: { 'Set-Cookie': 'ciberheroes.sid=fixture; HttpOnly' }
    }));
  await expect(verifyAuthenticatedSmoke({ expectedCommit, request })).rejects
    .toThrow('Expected secure session cookie');
  expect(request).toHaveBeenCalledTimes(2);
});
