const request = require('./helpers/supertest');
const baseApp = require('../src/app');

let destroyCalls;
let sessionState = {};

function fakeSessionMiddleware(req, res, next) {
  req.session = {
    ...sessionState,
    destroy(callback) {
      destroyCalls += 1;
      callback(null);
    }
  };

  next();
}

const app = baseApp.createApp({
  sessionMiddleware: fakeSessionMiddleware
});

describe('POST /api/auth/logout', () => {
  beforeEach(() => {
    destroyCalls = 0;
    sessionState = {};
  });

  test('destruye la sesión y borra la cookie', async () => {
    const response = await request(app).post('/api/auth/logout');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      message: 'Sesión cerrada'
    });
    expect(destroyCalls).toBe(1);
    expect(response.headers['set-cookie'][0]).toContain('ciberheroes.sid=');
  });

  test.each([
    ['selección familiar', {
      sessionRole: 'child-selection',
      familySelectionId: 'selection-1',
      familyId: 'family-1'
    }],
    ['cambio de PIN obligatorio', {
      sessionRole: 'child',
      childProfileId: 'child-1',
      mustChangePin: true
    }]
  ])('cierra una sesión de %s con el contrato común', async (stateName, state) => {
    sessionState = state;

    const response = await request(app)
      .post('/api/auth/logout')
      .expect(200);

    expect(response.body).toEqual({ message: 'Sesión cerrada' });
    expect(destroyCalls).toBe(1);
  });
});