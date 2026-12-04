const express = require('express');
const request = require('./helpers/supertest');
const { RateLimiterMemory } = require('rate-limiter-flexible');

const {
  createRouteRateLimiters,
  sendRouteRateLimitError,
  ROUTE_RATE_LIMITS
} = require('../src/config/route-rate-limit');

const baseApp = require('../src/app');

function createTestLimits(options = {}) {
  return createRouteRateLimiters({
    policies: {
      ...ROUTE_RATE_LIMITS,
      oauthStart: { points: 2, duration: 60 },
      guardianRead: { points: 2, duration: 60 },
      childLogin: { points: 2, duration: 60 }
    },
    renderIngress: false,
    ...options
  });
}

function createTestApp(options = {}) {
  const app = express();
  const limits = createTestLimits(options);

  app.set('trust proxy', 1);

  app.get('/first', limits.oauthStart, (req, res) => {
    res.sendStatus(200);
  });

  app.get('/second', limits.guardianRead, (req, res) => {
    res.sendStatus(200);
  });

  app.use(sendRouteRateLimitError);
  return app;
}

afterEach(() => jest.restoreAllMocks());

describe('Route rate limiting', () => {
  test('blocks requests exceeding the configured quota', async () => {
    const app = createTestApp();

    await request(app).get('/first').expect(200);
    await request(app).get('/first').expect(200);

    const response = await request(app).get('/first').expect(429);

    expect(response.body.error).toBe('TOO_MANY_REQUESTS');
    expect(response.body.retryAfter).toBeGreaterThan(0);
    expect(response.headers['retry-after'])
      .toBe(String(response.body.retryAfter));
  });

  test('maintains independent counters by IP', async () => {
    const app = createTestApp();

    for (let i = 0; i < 3; i++) {
      await request(app).get('/first')
        .set('X-Forwarded-For', '192.0.2.1')
        .expect(i < 2 ? 200 : 429);
    }

    await request(app).get('/first')
      .set('X-Forwarded-For', '192.0.2.2')
      .expect(200);
  });

  test('maintains independent counters by operation', async () => {
    const app = createTestApp();

    await request(app).get('/first').expect(200);
    await request(app).get('/first').expect(200);
    await request(app).get('/first').expect(429);

    await request(app).get('/second').expect(200);
  });

  test('normalizes equivalent IP addresses', async () => {
    const app = createTestApp();

    await request(app).get('/first')
      .set('X-Forwarded-For', '2001:db8::1').expect(200);

    await request(app).get('/first')
      .set('X-Forwarded-For', '2001:0db8:0:0:0:0:0:1')
      .expect(200);

    await request(app).get('/first')
      .set('X-Forwarded-For', '2001:db8::1').expect(429);
  });

  test('ignores Cloudflare headers outside Render', async () => {
    const app = createTestApp();

    for (let i = 0; i < 3; i++) {
      await request(app).get('/first')
        .set('CF-Connecting-IP', `192.0.2.${i + 1}`)
        .expect(i < 2 ? 200 : 429);
    }
  });

  test('rejects missing visitor IP on Render', async () => {
    const app = createTestApp({ renderIngress: true });

    await request(app).get('/first').expect(503);
  });

  test('fails closed when the store is unavailable', async () => {
    const app = createTestApp();

    jest.spyOn(RateLimiterMemory.prototype, 'consume')
      .mockRejectedValue(new Error('private store error'));

    const response = await request(app).get('/first').expect(503);

    expect(response.body).toEqual({
      error: 'AUTH_SERVICE_UNAVAILABLE'
    });
  });

  test('restores access after the quota window expires', async () => {
    const app = createTestApp();
    const now = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);

    await request(app).get('/first').expect(200);
    await request(app).get('/first').expect(200);
    await request(app).get('/first').expect(429);

    clock.mockReturnValue(now + 61000);

    await request(app).get('/first').expect(200);
  });

  test('protects guardian routes without removing authentication', async () => {
    const app = baseApp.createApp({
      routeRateLimiters: createTestLimits()
    });

    await request(app).get('/api/guardian/family').expect(401);
    await request(app).get('/api/guardian/profiles').expect(401);
    await request(app).get('/api/guardian/family').expect(429);
  });

  test('shares the IP quota between child login and PIN verification', async () => {
    const app = baseApp.createApp({
      routeRateLimiters: createTestLimits()
    });

    await request(app).post('/api/child/login').send({}).expect(401);
    await request(app).post('/api/child/pin/verify').send({}).expect(401);
    await request(app).post('/api/child/pin/verify').send({}).expect(429);
    await request(app).post('/api/child/login').send({}).expect(429);
  });

  test('fails closed on both PIN verification routes when the IP store fails', async () => {
    const app = baseApp.createApp({ routeRateLimiters: createTestLimits() });
    jest.spyOn(RateLimiterMemory.prototype, 'consume')
      .mockRejectedValue(new Error('private store error'));

    for (const path of ['/login', '/pin/verify']) {
      await request(app).post('/api/child' + path)
        .expect(503, { error: 'AUTH_SERVICE_UNAVAILABLE' });
    }
  });
});


describe('Security route coverage', () => {
  function sendRequest(app, method, url) {
    const agent = request(app);

    switch (method) {
      case 'get':
        return agent.get(url);
      case 'post':
        return agent.post(url);
      case 'patch':
        return agent.patch(url);
      case 'delete':
        return agent.delete(url);
      default:
        throw new Error('Unsupported test method');
    }
  }
  function createProtectedApp() {
    const policies = Object.fromEntries(
      Object.entries(ROUTE_RATE_LIMITS).map(([name]) => [
        name,
        { points: 2, duration: 60 }
      ])
    );

    return baseApp.createApp({
      routeRateLimiters: createRouteRateLimiters({
        policies,
        renderIngress: false
      })
    });
  }

  test('shares the IP quota between both PIN change routes', async () => {
    const app = createProtectedApp();
    await request(app).post('/api/child/change-pin').expect(401);
    await request(app).post('/api/child/pin/change').expect(401);
    await request(app).post('/api/child/pin/change').expect(429);
    await request(app).post('/api/child/change-pin').expect(429);
  });

  test.each([
    ['get', '/api/child/session'],
    ['post', '/api/child/change-pin'],
    ['post', '/api/guardian/profiles'],
    ['patch', '/api/guardian/profiles/test-profile'],
    ['post', '/api/guardian/profiles/test-profile/pin/reset'],
    ['delete', '/api/guardian/profiles/test-profile']
  ])('rate limits %s %s before authentication', async (method, url) => {
    const app = createProtectedApp();

    await sendRequest(app, method, url).expect(401);
    await sendRequest(app, method, url).expect(401);

    const response = await sendRequest(app, method, url).expect(429);

    expect(response.body.error).toBe('TOO_MANY_REQUESTS');
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
  });

  test.each(['google', 'facebook'])('OAuth start and callback enforce independent quotas for %s', async provider => {
    const app = createProtectedApp();

    for (const url of [
      `/api/auth/${provider}`,
      `/api/auth/${provider}/callback`
    ]) {
      for (let i = 0; i < 2; i++) {
        const response = await request(app).get(url);
        expect(response.status).not.toBe(429);
      }

      const blocked = await request(app).get(url).expect(429);
      expect(blocked.body.error).toBe('TOO_MANY_REQUESTS');
    }
  });
});
