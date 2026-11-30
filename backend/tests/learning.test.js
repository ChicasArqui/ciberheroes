

jest.mock('../src/modules/profiles/child-profile.model', () => ({
  findById: jest.fn()
}));

const request = require('./helpers/supertest');
const baseApp = require('../src/app');
const ChildProfile = require('../src/modules/profiles/child-profile.model');

let childSession;

function fakeSessionMiddleware(req, res, next) {
  if (childSession) {
    req.session = { ...childSession };
  }

  next();
}

const app = baseApp.createApp({
  sessionMiddleware: fakeSessionMiddleware
});

const protectedEndpoints = [
  {
    name: 'GET /api/lecciones',
    method: 'get',
    path: '/api/lecciones',
    body: null,
    verifyResponse(response) {
      expect(Array.isArray(response.body)).toBe(true);
      expect(response.body.length).toBeGreaterThan(0);
    }
  },
  {
    name: 'GET /api/lecciones/:id',
    method: 'get',
    path: '/api/lecciones/1',
    body: null,
    verifyResponse(response) {
      expect(response.body.id).toBe(1);
      expect(response.body.questions.length).toBeGreaterThan(0);
    }
  },
  {
    name: 'POST /api/lecciones/:id/responder',
    method: 'post',
    path: '/api/lecciones/1/responder',
    body: { questionId: 1, answer: 2 },
    verifyResponse(response) {
      expect(response.body.correct).toBe(true);
      expect(response.body.xpEarned).toBe(0);
    }
  }
];

function sendEndpointRequest(endpoint) {
  let pendingRequest = request(app)[endpoint.method](endpoint.path);

  if (endpoint.body) {
    pendingRequest = pendingRequest.send(endpoint.body);
  }

  return pendingRequest;
}

describe('API de lecciones CiberHeroes', () => {
  beforeEach(() => {
    const lean = jest.fn().mockResolvedValue({
      _id: '507f1f77bcf86cd799439011',
      authVersion: 0
    });
    ChildProfile.findById.mockReturnValue({
      select: jest.fn().mockReturnValue({ lean })
    });
    childSession = {
      sessionRole: 'child',
      flowExpiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      childProfileId: '507f1f77bcf86cd799439011',
      childAuthVersion: 0,
      mustChangePin: false
    };
  });

  describe.each(protectedEndpoints)('$name', (endpoint) => {
    test('responde 401 si no hay sesión infantil', async () => {
      childSession = undefined;

      const res = await sendEndpointRequest(endpoint);

      expect(res.status).toBe(401);
      expect(res.body).toEqual({ error: 'CHILD_AUTHENTICATION_REQUIRED' });
    });

    test('responde 403 si el PIN temporal sigue pendiente', async () => {
      childSession.mustChangePin = true;

      const res = await sendEndpointRequest(endpoint);

      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: 'PIN_CHANGE_REQUIRED' });
    });

    test('permite el flujo de aprendizaje con el PIN definitivo', async () => {
      const res = await sendEndpointRequest(endpoint);

      expect(res.status).toBe(200);
      endpoint.verifyResponse(res);
    });
  });

  test('GET /api/lecciones devuelve las lecciones', async () => {
    const res = await request(app).get('/api/lecciones');

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
  });

  test('GET /api/lecciones/1 devuelve una leccion', async () => {
    const res = await request(app).get('/api/lecciones/1');

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(1);
    expect(res.body.questions.length).toBeGreaterThan(0);
    expect(res.body.questions[0]).not.toHaveProperty('correctAnswer');
  });

  test('GET /api/lecciones/999 devuelve 404', async () => {
    const res = await request(app).get('/api/lecciones/999');

    expect(res.status).toBe(404);
  });

  test('POST respuesta correcta no entrega XP sin progreso registrado', async () => {
  const res = await request(app)
    .post('/api/lecciones/1/responder')
    .send({ questionId: 1, answer: 2 });

  expect(res.status).toBe(200);
  expect(res.body.correct).toBe(true);
  expect(res.body.xpEarned).toBe(0);
});

test('POST respuesta repetida no entrega XP duplicados', async () => {
  const respuesta = { questionId: 1, answer: 2 };

  const primera = await request(app)
    .post('/api/lecciones/1/responder')
    .send(respuesta);

  const segunda = await request(app)
    .post('/api/lecciones/1/responder')
    .send(respuesta);

  expect(primera.status).toBe(200);
  expect(segunda.status).toBe(200);
  expect(primera.body.xpEarned).toBe(0);
  expect(segunda.body.xpEarned).toBe(0);
});

  test('POST respuesta incorrecta entrega 0 XP', async () => {
    const res = await request(app)
      .post('/api/lecciones/1/responder')
      .send({ questionId: 1, answer: 0 });

    expect(res.status).toBe(200);
    expect(res.body.correct).toBe(false);
    expect(res.body.xpEarned).toBe(0);
  });

  test('POST respuesta fuera de rango devuelve 400', async () => {
    const res = await request(app)
      .post('/api/lecciones/1/responder')
      .send({ questionId: 1, answer: 99 });

    expect(res.status).toBe(400);
  });

  test('POST respuesta no entera devuelve 400', async () => {
    const res = await request(app)
      .post('/api/lecciones/1/responder')
      .send({ questionId: 1, answer: 1.5 });

    expect(res.status).toBe(400);
  });

  test('POST sin respuesta devuelve 400', async () => {
    const res = await request(app)
      .post('/api/lecciones/1/responder')
      .send({ questionId: 1 });

    expect(res.status).toBe(400);
  });

  test('POST leccion inexistente devuelve 404', async () => {
    const res = await request(app)
      .post('/api/lecciones/999/responder')
      .send({ questionId: 1, answer: 0 });

    expect(res.status).toBe(404);
  });

  test('POST pregunta inexistente devuelve 404', async () => {
    const res = await request(app)
      .post('/api/lecciones/1/responder')
      .send({ questionId: 999, answer: 0 });

    expect(res.status).toBe(404);
  });

  test('GET segunda leccion devuelve sus preguntas', async () => {
    const res = await request(app).get('/api/lecciones/2');

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(2);
  });

  test('POST segunda leccion acepta respuesta correcta', async () => {
    const res = await request(app)
      .post('/api/lecciones/2/responder')
      .send({ questionId: 1, answer: 1 });

    expect(res.status).toBe(200);
    expect(res.body.correct).toBe(true);
  });
});
