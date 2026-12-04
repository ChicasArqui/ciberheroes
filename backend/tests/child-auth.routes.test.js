jest.mock('../src/modules/profiles/child-auth.service', () => ({
  getChildProfilesForFamily: jest.fn(),
  authenticateChild: jest.fn(),
  changeChildPin: jest.fn()
}));

jest.mock('../src/modules/profiles/child-profile.model', () => ({
  findById: jest.fn()
}));

jest.mock('../src/modules/profiles/child-accessory.service', () => ({
  getOwnedChildAccessories: jest.fn(),
  validateAccessoryForAvatar: jest.fn()
}));

jest.mock('../src/modules/profiles/child-shop.service', () => ({
  getChildShop: jest.fn(),
  redeemChildAccessory: jest.fn()
}));

jest.mock('../src/modules/profiles/child-profile.service', () => {
  const actual = jest.requireActual('../src/modules/profiles/child-profile.service');
  return {
    ...actual,
    getChildPersonalization: jest.fn(),
    updateChildPersonalization: jest.fn()
  };
});

const request = require('./helpers/supertest');
const baseApp = require('../src/app');
const ChildProfile = require('../src/modules/profiles/child-profile.model');
const {
  getChildPersonalization,
  updateChildPersonalization
} = require('../src/modules/profiles/child-profile.service');
const {
  getOwnedChildAccessories
} = require('../src/modules/profiles/child-accessory.service');
const {
  getChildShop,
  redeemChildAccessory
} = require('../src/modules/profiles/child-shop.service');
const {
  getChildProfilesForFamily,
  authenticateChild
} = require('../src/modules/profiles/child-auth.service');

const FAMILY_ID = '507f191e810c19729de860ea';
const PROFILE_ID = '507f1f77bcf86cd799439011';

function mockCompletedChildProfile() {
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
}

function sessionMiddleware(req, res, next) {
  const isChildSession = (
    req.originalUrl === '/api/child/session' ||
    req.originalUrl.startsWith('/api/child/me/')
  );
  const mustChangePin = req.get('x-test-pin-change') === 'true';
  req.session = {
    sessionRole: isChildSession ? 'child' : 'child-selection',
    familySelectionId: isChildSession ? undefined : 'selection-1',
    familyId: FAMILY_ID,
    childProfileId: isChildSession ? PROFILE_ID : undefined,
    childPinVersion: isChildSession ? 2 : undefined,
    mustChangePin: isChildSession ? mustChangePin : undefined,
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

  test('lee la personalización desde el perfil vinculado a la sesión infantil', async () => {
    ChildProfile.findById.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          _id: PROFILE_ID,
          active: true,
          pinVersion: 2,
          mustChangePin: false
        })
      })
    });
    getChildPersonalization.mockResolvedValue({
      id: PROFILE_ID,
      nickname: 'Pipo',
      avatarId: 'zorro',
      scale: 1,
      equippedAccessoryId: null,
      equippedAccessoryPosition: { x: 50, y: 25 }
    });

    const response = await request(app)
      .get('/api/child/me/profile')
      .expect(200);

    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.profile).toEqual({
      id: PROFILE_ID,
      nickname: 'Pipo',
      avatarId: 'zorro',
      scale: 1,
      equippedAccessoryId: null,
      equippedAccessoryPosition: { x: 50, y: 25 }
    });
    expect(getChildPersonalization).toHaveBeenCalledWith(PROFILE_ID);
  });

  test('devuelve solo los accesorios adquiridos por el perfil de la sesión', async () => {
    ChildProfile.findById.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          _id: PROFILE_ID,
          active: true,
          pinVersion: 2,
          mustChangePin: false
        })
      })
    });
    getOwnedChildAccessories.mockResolvedValue([{
      id: 'hoja',
      name: 'Hoja',
      compatibleAvatarIds: ['buho']
    }]);

    const response = await request(app)
      .get('/api/child/me/accessories')
      .expect(200);

    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toEqual({
      accessories: [{
        id: 'hoja',
        name: 'Hoja',
        compatibleAvatarIds: ['buho']
      }]
    });
    expect(getOwnedChildAccessories).toHaveBeenCalledWith(PROFILE_ID);
  });

  test('indica que el catálogo aún no está disponible sin inventar accesorios', async () => {
    ChildProfile.findById.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          _id: PROFILE_ID,
          active: true,
          pinVersion: 2,
          mustChangePin: false
        })
      })
    });
    getOwnedChildAccessories.mockRejectedValue({
      code: 'ACCESSORY_CATALOG_UNAVAILABLE'
    });

    await request(app)
      .get('/api/child/me/accessories')
      .expect(503, { error: 'ACCESSORY_CATALOG_UNAVAILABLE' });
  });

  test('lee la tienda y canjea únicamente con la identidad de la sesión infantil', async () => {
    mockCompletedChildProfile();
    getChildShop.mockResolvedValue({
      gems: 20,
      accessories: [{
        id: 'hoja',
        name: 'Hoja',
        priceGems: 15,
        owned: false,
        available: true
      }]
    });
    redeemChildAccessory.mockResolvedValue({
      accessoryId: 'hoja',
      chargedGems: 15,
      gems: 5,
      ownedAccessoryIds: ['hoja']
    });

    await request(app)
      .get('/api/child/me/shop')
      .expect(200, {
        gems: 20,
        accessories: [{
          id: 'hoja',
          name: 'Hoja',
          priceGems: 15,
          owned: false,
          available: true
        }]
      });

    await request(app)
      .post('/api/child/me/shop/redemptions')
      .send({ accessoryId: 'hoja', requestId: 'canje-001', expectedPriceGems: 15 })
      .expect(201, {
        accessoryId: 'hoja',
        chargedGems: 15,
        gems: 5,
        ownedAccessoryIds: ['hoja']
      });

    expect(getChildShop).toHaveBeenCalledWith(PROFILE_ID);
    expect(redeemChildAccessory).toHaveBeenCalledWith(PROFILE_ID, {
      accessoryId: 'hoja',
      requestId: 'canje-001',
      expectedPriceGems: 15
    });
  });

  test('requiere finalizar el cambio de PIN antes de entrar a la tienda', async () => {
    mockCompletedChildProfile();

    const response = await request(app)
      .post('/api/child/me/shop/redemptions')
      .set('x-test-pin-change', 'true')
      .send({ accessoryId: 'hoja', requestId: 'canje-001' })
      .expect(403);

    expect(response.body).toEqual({ error: 'PIN_CHANGE_REQUIRED' });
    expect(redeemChildAccessory).not.toHaveBeenCalled();
  });

  test('actualiza la personalización con identidad de sesión y no acepta PIN pendiente', async () => {
    ChildProfile.findById.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          _id: PROFILE_ID,
          active: true,
          pinVersion: 2,
          mustChangePin: false
        })
      })
    });
    updateChildPersonalization.mockResolvedValue({
      id: PROFILE_ID,
      nickname: 'Pipo Nuevo',
      avatarId: 'gato',
      scale: 1.2,
      equippedAccessoryId: null,
      equippedAccessoryPosition: { x: 50, y: 25 }
    });

    const response = await request(app)
      .patch('/api/child/me/profile')
      .send({ nickname: 'Pipo Nuevo', avatarId: 'gato', scale: 1.2 })
      .expect(200);

    expect(response.body.profile).toMatchObject({
      id: PROFILE_ID,
      nickname: 'Pipo Nuevo',
      avatarId: 'gato',
      scale: 1.2
    });
    expect(updateChildPersonalization).toHaveBeenCalledWith(PROFILE_ID, {
      nickname: 'Pipo Nuevo',
      avatarId: 'gato',
      scale: 1.2
    });

    const deniedResponse = await request(app)
      .patch('/api/child/me/profile')
      .set('x-test-pin-change', 'true')
      .send({ nickname: 'No pasa' })
      .expect(403);
    expect(deniedResponse.body).toEqual({ error: 'PIN_CHANGE_REQUIRED' });
    expect(updateChildPersonalization).toHaveBeenCalledTimes(1);
  });

  test('devuelve 503 y no simula equipamiento sin el catálogo de accesorios', async () => {
    ChildProfile.findById.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          _id: PROFILE_ID,
          active: true,
          pinVersion: 2,
          mustChangePin: false
        })
      })
    });
    updateChildPersonalization.mockRejectedValue({
      code: 'ACCESSORY_CATALOG_UNAVAILABLE'
    });

    const response = await request(app)
      .patch('/api/child/me/profile')
      .send({ equippedAccessoryId: 'sombrero_estrella' })
      .expect(503);

    expect(response.body).toEqual({ error: 'ACCESSORY_CATALOG_UNAVAILABLE' });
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
