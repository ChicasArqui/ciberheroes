jest.mock('../src/modules/profiles/child-auth.service', () => ({
  getChildProfilesForFamily: jest.fn(),
  authenticateChild: jest.fn(),
  changeChildPin: jest.fn()
}));

jest.mock('../src/modules/profiles/child-profile.model', () => ({
  findById: jest.fn()
}));

const request = require('./helpers/supertest');
const baseApp = require('../src/app');
const ChildProfile = require('../src/modules/profiles/child-profile.model');
const {
  getChildProfilesForFamily,
  authenticateChild
} = require('../src/modules/profiles/child-auth.service');

const FAMILY_ID = '507f191e810c19729de860ea';
const PROFILE_ID = '507f1f77bcf86cd799439011';

function sessionMiddleware(req, res, next) {
  const isChildSession = req.originalUrl === '/api/child/session';
  req.session = {
    sessionRole: isChildSession ? 'child' : 'child-selection',
    familySelectionId: isChildSession ? undefined : 'selection-1',
    familyId: FAMILY_ID,
    childProfileId: isChildSession ? PROFILE_ID : undefined,
    childPinVersion: isChildSession ? 2 : undefined,
    mustChangePin: isChildSession ? false : undefined,
    flowExpiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    cookie: {},
    regenerate(callback) {
      callback(null);
    },
    save(callback) {
      callback(null);
    },
    destroy(callback) {
      callback(null);
    }
  };
  next();
}

const app = baseApp.createApp({
  sessionMiddleware,
  childPinRateLimiter: {},
  childFamilySelectionRateLimiter: {
    consume: jest.fn().mockResolvedValue({ allowed: true })
  }
});

describe('rutas de acceso infantil', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('selecciona la familia y devuelve perfiles sin exponer estado de sesión', async () => {
    getChildProfilesForFamily.mockResolvedValue({
      familyId: FAMILY_ID,
      profiles: [{ id: PROFILE_ID, nickname: 'Pipo', avatarId: 'zorro' }]
    });

    const response = await request(app)
      .post('/api/child/family/lookup')
      .send({ familyCode: 'AB23CD45' })
      .expect(200);

    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toEqual({
      profiles: [{ id: PROFILE_ID, nickname: 'Pipo', avatarId: 'zorro' }]
    });
    expect(JSON.stringify(response.body)).not.toContain('familySelectionId');
  });

  test('devuelve 429 y Retry-After cuando se supera el límite de búsqueda', async () => {
    const limitedApp = baseApp.createApp({
      sessionMiddleware,
      childPinRateLimiter: {},
      childFamilySelectionRateLimiter: {
        consume: jest.fn().mockResolvedValue({
          allowed: false,
          retryAfter: 600
        })
      }
    });

    const response = await request(limitedApp)
      .post('/api/child/family/lookup')
      .send({ familyCode: 'AB23CD45' })
      .expect(429);

    expect(response.headers['retry-after']).toBe('600');
    expect(response.body).toEqual({
      error: 'FAMILY_LOOKUP_RATE_LIMITED',
      retryAfter: 600
    });
    expect(getChildProfilesForFamily).not.toHaveBeenCalled();
  });

  test('valida la sesión infantil y mantiene no-store en la respuesta', async () => {
    ChildProfile.findById.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          _id: PROFILE_ID,
          active: true,
          pinVersion: 2,
          nickname: 'Pipo',
          avatarId: 'zorro',
          mustChangePin: false
        })
      })
    });

    const response = await request(app)
      .get('/api/child/session')
      .expect(200);

    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toEqual({
      profile: {
        id: PROFILE_ID,
        nickname: 'Pipo',
        avatarId: 'zorro',
        mustChangePin: false
      }
    });
    expect(JSON.stringify(response.body)).not.toMatch(/pinVersion|authVersion|pinHash/);
  });

  test('el login solo acepta perfiles de la familia guardada en la sesión', async () => {
    authenticateChild.mockResolvedValue({
      profileId: PROFILE_ID,
      nickname: 'Pipo',
      avatarId: 'zorro',
      mustChangePin: true,
      pinVersion: 3
    });

    await request(app)
      .post('/api/child/pin/verify')
      .send({ profileId: PROFILE_ID, pin: '123456' })
      .expect(200);

    expect(authenticateChild).toHaveBeenCalledWith(
      PROFILE_ID,
      '123456',
      expect.anything(),
      expect.any(String),
      FAMILY_ID
    );
  });

  test('rechaza buscar otra familia cuando hay una sesión del Guardián', async () => {
    const guardianSessionMiddleware = (req, res, next) => {
      req.session = { guardianId: 'guardian-1', sessionRole: 'guardian' };
      next();
    };
    const limiter = { consume: jest.fn().mockResolvedValue({ allowed: true }) };
    const guardedApp = baseApp.createApp({
      sessionMiddleware: guardianSessionMiddleware,
      childPinRateLimiter: {},
      childFamilySelectionRateLimiter: limiter
    });

    await request(guardedApp)
      .post('/api/child/family/lookup')
      .send({ familyCode: 'AB23CD45' })
      .expect(403, { error: 'INVALID_SESSION_STATE' });

    expect(limiter.consume).not.toHaveBeenCalled();
    expect(getChildProfilesForFamily).not.toHaveBeenCalled();
  });

  test('el PIN sin selección devuelve un error genérico y solicita volver al código', async () => {
    const noSelectionMiddleware = (req, res, next) => {
      req.session = { guardianId: 'guardian-1', sessionRole: 'guardian' };
      next();
    };
    const unselectedApp = baseApp.createApp({
      sessionMiddleware: noSelectionMiddleware,
      childPinRateLimiter: {},
      childFamilySelectionRateLimiter: { consume: jest.fn() }
    });

    await request(unselectedApp)
      .post('/api/child/pin/verify')
      .send({ profileId: PROFILE_ID, pin: '123456' })
      .expect(401, { error: 'INVALID_CREDENTIALS', resetSelection: true });

    expect(authenticateChild).not.toHaveBeenCalled();
  });
});
