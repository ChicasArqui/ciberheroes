jest.mock('../src/modules/profiles/family.service', () => ({
  getGuardianFamilyCode: jest.fn()
}));

jest.mock('../src/modules/auth/guardian.model', () => ({
  findById: jest.fn()
}));

const {
  getGuardianFamilyCode
} = require('../src/modules/profiles/family.service');
const Guardian = require('../src/modules/auth/guardian.model');
const request = require('./helpers/supertest');
const baseApp = require('../src/app');

function fakeGuardianSession(req, res, next) {
  req.session = { guardianId: 'guardian-test-1', authVersion: 0 };
  next();
}

const app = baseApp.createApp({
  sessionMiddleware: fakeGuardianSession
});

describe('GET /api/guardian/family con sesión', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Guardian.findById.mockReturnValue({
      select: jest.fn().mockResolvedValue({ authVersion: 0 })
    });
  });

  test('devuelve el código de la familia del Guardián autenticado', async () => {
    getGuardianFamilyCode.mockResolvedValue('K8M4Q2AB');

    const response = await request(app).get('/api/guardian/family');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      familyCode: 'K8M4Q2AB'
    });
    expect(getGuardianFamilyCode).toHaveBeenCalledWith('guardian-test-1');
  });
});