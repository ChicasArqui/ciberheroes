jest.mock('../src/modules/profiles/child-auth.service', () => ({
  getChildProfilesForFamily: jest.fn(),
  authenticateChild: jest.fn(),
  changeChildPin: jest.fn()
}));

const request = require('./helpers/supertest');
const baseApp = require('../src/app');
const {
  getChildProfilesForFamily
} = require('../src/modules/profiles/child-auth.service');

describe('validación de Origin para métodos mutables', () => {
  let destroyCalls;
  let sessionMiddlewareCalls;
  let app;
  const originalAppOrigin = process.env.APP_ORIGIN;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.APP_ORIGIN = 'http://localhost:3000';
    destroyCalls = 0;
    sessionMiddlewareCalls = 0;
    app = baseApp.createApp({
      sessionMiddleware(req, res, next) {
        sessionMiddlewareCalls += 1;
        req.session = {
          destroy(callback) {
            destroyCalls += 1;
            callback(null);
          }
        };
        next();
      }
    });
  });

  afterAll(() => {
    if (originalAppOrigin === undefined) delete process.env.APP_ORIGIN;
    else process.env.APP_ORIGIN = originalAppOrigin;
  });

  test('permite el origen configurado y ejecuta la mutación', async () => {
    const response = await request(app)
      .post('/api/auth/logout')
      .expect(200);

    expect(response.body).toEqual({ message: 'Sesión cerrada' });
    expect(destroyCalls).toBe(1);
  });

  test.each([
    ['origen ajeno', 'https://otro.example'],
    ['origen mal formado', 'no-es-un-origen'],
    ['origen con ruta', 'http://localhost:3000/otra-ruta']
  ])('rechaza %s antes de ejecutar la mutación', async (description, origin) => {
    const response = await request(app)
      .post('/api/child/family/select')
      .set('Origin', origin)
      .send({ familyCode: 'AB23CD45' })
      .expect(403);

    expect(response.body).toEqual({ error: 'ORIGIN_NOT_ALLOWED' });
    expect(destroyCalls).toBe(0);
    expect(sessionMiddlewareCalls).toBe(0);
    expect(getChildProfilesForFamily).not.toHaveBeenCalled();
  });

  test('rechaza Origin ausente antes de ejecutar la mutación', async () => {
    const response = await request(app)
      .post('/api/child/family/select')
      .unset('Origin')
      .send({ familyCode: 'AB23CD45' })
      .expect(403);

    expect(response.body).toEqual({ error: 'ORIGIN_NOT_ALLOWED' });
    expect(destroyCalls).toBe(0);
    expect(sessionMiddlewareCalls).toBe(0);
    expect(getChildProfilesForFamily).not.toHaveBeenCalled();
  });

  test('rechaza mutaciones si APP_ORIGIN no es un origen válido', async () => {
    process.env.APP_ORIGIN = 'http://localhost:3000/path';

    const response = await request(app)
      .post('/api/child/family/select')
      .set('Origin', 'http://localhost:3000')
      .send({ familyCode: 'AB23CD45' })
      .expect(403);

    expect(response.body).toEqual({ error: 'ORIGIN_NOT_ALLOWED' });
    expect(destroyCalls).toBe(0);
    expect(sessionMiddlewareCalls).toBe(0);
    expect(getChildProfilesForFamily).not.toHaveBeenCalled();
  });

  test('mantiene no-store en errores infantiles y del parser', async () => {
    const notFound = await request(app).get('/api/child/not-a-route');
    const malformed = await request(app)
      .post('/api/child/login')
      .set('Origin', 'http://localhost:3000')
      .set('Content-Type', 'application/json')
      .send('{"pin": not-json}');

    expect(notFound.status).toBe(404);
    expect(notFound.headers['cache-control']).toBe('no-store');
    expect(malformed.status).toBe(400);
    expect(malformed.body).toEqual({ error: 'INVALID_INPUT' });
    expect(malformed.headers['cache-control']).toBe('no-store');
  });
});
