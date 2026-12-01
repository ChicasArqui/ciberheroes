jest.mock('../src/config/database', () => ({
  getDatabaseStatus: jest.fn().mockReturnValue('disconnected')
}));

const { getDatabaseStatus } = require('../src/config/database');
const request = require('./helpers/supertest');
const app = require('../src/app');

describe('API CiberHeroes', () => {
  test('GET /health responde 200', async () => {
    const response = await request(app).get('/health');

    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual({
      status: 'healthy',
      server: 'running',
      commit: process.env.RENDER_GIT_COMMIT || 'local',
      database: expect.stringMatching(/^(connected|disconnected)$/)
    });
  });

  test('GET /health informa una conexion activa a MongoDB', async () => {
    getDatabaseStatus.mockReturnValueOnce('connected');
    const response = await request(app).get('/health').expect(200);
    expect(response.body.database).toBe('connected');
  });

  test('GET /ruta-inexistente responde 404 sin trazas internas', async () => {
    const response = await request(app).get('/ruta-inexistente');

    expect(response.statusCode).toBe(404);
    expect(response.text).not.toMatch(/Error:\s/);
    expect(response.text).not.toMatch(/at\s+\S+\s+\(/);
  });

  test('POST /health responde 404', async () => {
    const response = await request(app).post('/health');
    expect(response.statusCode).toBe(404);
  });
});
