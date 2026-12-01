
jest.mock('../src/modules/profiles/child-auth.service', () => ({
  getChildProfilesForFamily: jest.fn(),
  authenticateChild: jest.fn(),
  changeChildPin: jest.fn()
}));

const {
  getChildProfilesForFamily,
  authenticateChild,
  changeChildPin
} = require('../src/modules/profiles/child-auth.service');

const {
  selectChildFamilyController,
  loginChildController,
  changeChildPinController,
  logoutChildController,
  getChildSessionController
} = require('../src/modules/profiles/child-auth.controller');

function createResponse() {
  return {
    statusCode: null,
    body: null,
    headers: {},
    cookies: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
    set(name, value) {
      Object.defineProperty(this.headers, name, { value, enumerable: true, configurable: true, writable: true });
      return this;
    },
    clearCookie(name, options) {
      Object.defineProperty(this.cookies, name, { value: options, enumerable: true, configurable: true, writable: true });
      return this;
    }
  };
}

function createSession() {
  return {
    cookie: {},
    regenerate: jest.fn((callback) => callback(null)),
    save: jest.fn((callback) => callback(null)),
    destroy: jest.fn((callback) => callback(null))
  };
}

describe('Child authentication controller', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('selectChildFamilyController', () => {
    test('crea una sesión temporal y devuelve perfiles sin datos internos', async () => {
      getChildProfilesForFamily.mockResolvedValue({
        familyId: 'family-1',
        profiles: [{ id: 'profile-1', nickname: 'Pipo', avatarId: 'pipo' }]
      });
      const req = {
        body: { familyCode: 'AB23CD45' },
        session: createSession()
      };
      const res = createResponse();

      await selectChildFamilyController(req, res);

      expect(req.session.regenerate).toHaveBeenCalledTimes(1);
      expect(req.session.sessionRole).toBe('child-selection');
      expect(req.session.familySelectionId).toMatch(/^[a-f0-9]{48}$/);
      expect(req.session.familyId).toBe('family-1');
      expect(req.session.cookie.maxAge).toBe(10 * 60 * 1000);
      expect(new Date(req.session.flowExpiresAt).getTime())
        .toBeGreaterThan(Date.now());
      expect(req.session.save).toHaveBeenCalledTimes(1);
      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({
        profiles: [{ id: 'profile-1', nickname: 'Pipo', avatarId: 'pipo' }]
      });
      expect(JSON.stringify(res.body)).not.toContain('familyId');
    });

    test('traduce códigos de familia inválidos a 400', async () => {
      getChildProfilesForFamily.mockRejectedValue({ code: 'INVALID_INPUT' });
      const res = createResponse();

      await selectChildFamilyController({ body: {} }, res);

      expect(res.statusCode).toBe(400);
      expect(res.body).toEqual({ error: 'INVALID_INPUT' });
    });
  });

  test('devuelve una sesión infantil validada sin versiones internas', () => {
    const res = createResponse();

    getChildSessionController({
      childProfile: {
        _id: 'profile-1',
        nickname: 'Pipo',
        avatarId: 'pipo',
        mustChangePin: false,
        pinVersion: 4
      }
    }, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      profile: {
        id: 'profile-1',
        nickname: 'Pipo',
        avatarId: 'pipo',
        mustChangePin: false
      }
    });
  });

  describe('loginChildController', () => {
    test('autentica y crea una sesión infantil', async () => {
      const profile = {
        profileId: 'profile-1',
        nickname: 'Pipo',
        avatarId: 'pipo',
        mustChangePin: true,
        pinVersion: 4
      };

      authenticateChild.mockResolvedValue(profile);

      const req = {
        body: {
          profileId: 'profile-1',
          pin: '123456'
        },
        ip: '127.0.0.1',
        session: {
          familyId: '507f1f77bcf86cd799439011',
          ...createSession()
        }
      };

      const res = createResponse();
      res.locals = {
        childPinRateLimiter: { consume: jest.fn() }
      };

      await loginChildController(req, res);

      expect(authenticateChild).toHaveBeenCalledWith(
        'profile-1',
        '123456',
        res.locals.childPinRateLimiter,
        '127.0.0.1',
        '507f1f77bcf86cd799439011'
      );

      expect(req.session.regenerate).toHaveBeenCalled();
      expect(req.session.childProfileId).toBe('profile-1');
      expect(req.session.mustChangePin).toBe(true);
      expect(req.session.childPinVersion).toBe(4);
      expect(req.session.sessionRole).toBe('child');
      expect(req.session.cookie.maxAge).toBe(10 * 60 * 1000);
      expect(req.session.save).toHaveBeenCalled();

      expect(res.statusCode).toBe(200);
      expect(res.body.profile).toEqual({
        id: 'profile-1',
        nickname: 'Pipo',
        avatarId: 'pipo',
        mustChangePin: true
      });

      expect(JSON.stringify(res.body)).not.toContain('123456');
      expect(JSON.stringify(res.body)).not.toContain('pinHash');
    });

    test('devuelve 401 cuando las credenciales son inválidas', async () => {
      authenticateChild.mockRejectedValue({
        code: 'INVALID_CREDENTIALS'
      });

      const req = {
        body: {},
        ip: '127.0.0.1',
        session: createSession()
      };

      const res = createResponse();
      res.locals = { childPinRateLimiter: {} };

      await loginChildController(req, res);

      expect(res.statusCode).toBe(401);
      expect(res.body.error).toBe('INVALID_CREDENTIALS');
    });

    test('devuelve 401 cuando el ID del perfil está vacío', async () => {
      authenticateChild.mockRejectedValue({
        code: 'INVALID_CREDENTIALS'
      });

      const req = {
        body: {
          profileId: '',
          pin: '123456'
        },
        ip: '127.0.0.1',
        session: {
          familyId: '507f1f77bcf86cd799439011',
          ...createSession()
        }
      };

      const res = createResponse();
      res.locals = { childPinRateLimiter: {} };

      await loginChildController(req, res);

      expect(authenticateChild).toHaveBeenCalledWith(
        '',
        '123456',
        res.locals.childPinRateLimiter,
        '127.0.0.1',
        '507f1f77bcf86cd799439011'
      );

      expect(res.statusCode).toBe(401);
      expect(res.body.error).toBe('INVALID_CREDENTIALS');
    });

    test('devuelve 429 cuando se supera el límite', async () => {
      authenticateChild.mockRejectedValue({
        code: 'TOO_MANY_REQUESTS',
        retryAfter: 900
      });

      const req = {
        body: {},
        ip: '127.0.0.1',
        session: createSession()
      };

      const res = createResponse();
      res.locals = { childPinRateLimiter: {} };

      await loginChildController(req, res);

      expect(res.statusCode).toBe(429);
      expect(res.headers['Retry-After']).toBe('900');
      expect(res.body).toEqual({
        error: 'TOO_MANY_REQUESTS',
        retryAfter: 900
      });
    });

    test('devuelve 500 ante errores inesperados', async () => {
      authenticateChild.mockRejectedValue(new Error('Database error'));

      const req = {
        body: {},
        ip: '127.0.0.1',
        session: createSession()
      };

      const res = createResponse();
      res.locals = { childPinRateLimiter: {} };

      await loginChildController(req, res);

      expect(res.statusCode).toBe(500);
      expect(res.body.error).toBe('INTERNAL_SERVER_ERROR');
    });

    test('devuelve 503 si falla la regeneración de sesión al iniciar sesión', async () => {
      authenticateChild.mockResolvedValue({
        profileId: 'profile-1',
        nickname: 'Pipo',
        avatarId: 'pipo',
        mustChangePin: true
      });

      const session = createSession();
      session.regenerate.mockImplementation((callback) => {
        callback(new Error('Session regeneration failed'));
      });

      const req = {
        body: { profileId: 'profile-1', pin: '123456' },
        ip: '127.0.0.1',
        session
      };

      const res = createResponse();
      res.locals = { childPinRateLimiter: {} };

      await loginChildController(req, res);

      expect(res.statusCode).toBe(503);
      expect(res.body.error).toBe('SESSION_UPDATE_FAILED');
    });

    test('devuelve 503 si falla el guardado de sesión al iniciar sesión', async () => {
      authenticateChild.mockResolvedValue({
        profileId: 'profile-1',
        nickname: 'Pipo',
        avatarId: 'pipo',
        mustChangePin: true
      });

      const session = createSession();
      session.save.mockImplementation((callback) => {
        callback(new Error('Session save failed'));
      });

      const req = {
        body: { profileId: 'profile-1', pin: '123456' },
        ip: '127.0.0.1',
        session
      };

      const res = createResponse();
      res.locals = { childPinRateLimiter: {} };

      await loginChildController(req, res);

      expect(res.statusCode).toBe(503);
      expect(res.body.error).toBe('SESSION_UPDATE_FAILED');
      expect(res.cookies['ciberheroes.sid']).toBeDefined();
    });

    test('devuelve 403 si el cambio de PIN no está permitido', async () => {
      changeChildPin.mockRejectedValue({
        code: 'PIN_CHANGE_NOT_ALLOWED'
      });

      const req = {
        body: { newPin: '654321', confirmationPin: '654321' },
        session: {
          childProfileId: 'profile-1',
          mustChangePin: true,
          ...createSession()
        }
      };

      const res = createResponse();

      await changeChildPinController(req, res);

      expect(res.statusCode).toBe(403);
      expect(res.body.error).toBe('PIN_CHANGE_NOT_ALLOWED');
    });

    test('devuelve 500 ante un error inesperado al cambiar el PIN', async () => {
      changeChildPin.mockRejectedValue(new Error('Database error'));

      const req = {
        body: { newPin: '654321', confirmationPin: '654321' },
        session: {
          childProfileId: 'profile-1',
          mustChangePin: true,
          ...createSession()
        }
      };

      const res = createResponse();

      await changeChildPinController(req, res);

      expect(res.statusCode).toBe(500);
      expect(res.body.error).toBe('INTERNAL_SERVER_ERROR');
    });
  });

  describe('changeChildPinController', () => {
    test('cambia el PIN y actualiza la sesión', async () => {
      const profile = {
        profileId: 'profile-1',
        nickname: 'Pipo',
        avatarId: 'pipo',
        mustChangePin: false,
        pinVersion: 2
      };

      changeChildPin.mockResolvedValue(profile);

      const req = {
        body: {
          newPin: '654321',
          confirmationPin: '654321'
        },
        session: {
          childProfileId: 'profile-1',
          mustChangePin: true,
          ...createSession()
        }
      };

      const res = createResponse();

      await changeChildPinController(req, res);

      expect(changeChildPin).toHaveBeenCalledWith(
        'profile-1',
        '654321',
        '654321',
        null
      );

      expect(req.session.mustChangePin).toBe(false);
      expect(req.session.childPinVersion).toBe(2);
      expect(req.session.sessionRole).toBe('child');
      expect(req.session.cookie.maxAge).toBe(60 * 60 * 1000);
      expect(req.session.regenerate).toHaveBeenCalledTimes(1);
      expect(req.session.save).toHaveBeenCalled();
      expect(res.statusCode).toBe(200);
      expect(res.body.profile).toEqual({
        id: 'profile-1',
        nickname: 'Pipo',
        avatarId: 'pipo',
        mustChangePin: false
      });
      expect(JSON.stringify(res.body)).not.toContain('654321');
    });

    test('devuelve 400 cuando los PIN no coinciden', async () => {
      changeChildPin.mockRejectedValue({
        code: 'PIN_MISMATCH'
      });

      const req = {
        body: {
          newPin: '654321',
          confirmationPin: '123456'
        },
        session: {
          childProfileId: 'profile-1',
          mustChangePin: true,
          ...createSession()
        }
      };

      const res = createResponse();

      await changeChildPinController(req, res);

      expect(res.statusCode).toBe(400);
      expect(res.body.error).toBe('PIN_MISMATCH');
    });

    test.each([
      ['TEMPORARY_PIN_EXPIRED', 403],
      ['CHILD_SESSION_INVALIDATED', 401]
    ])('limpia la sesión y devuelve %s', async (code, status) => {
      changeChildPin.mockRejectedValue({ code });
      const session = {
        childProfileId: 'profile-1',
        mustChangePin: true,
        childAuthVersion: 2,
        ...createSession()
      };
      const req = {
        body: { newPin: '654321', confirmationPin: '654321' },
        session
      };
      const res = createResponse();

      await changeChildPinController(req, res);

      expect(session.destroy).toHaveBeenCalled();
      expect(res.cookies['ciberheroes.sid']).toMatchObject({
        path: '/', httpOnly: true, sameSite: 'lax'
      });
      expect(res.statusCode).toBe(status);
      expect(res.body.error).toBe(code);
    });

    test('invalida la sesión si falla su guardado después del cambio', async () => {
      changeChildPin.mockResolvedValue({
        profileId: 'profile-1',
        mustChangePin: false
      });

      const session = createSession();
      session.save.mockImplementation((callback) => {
        callback(new Error('Session storage unavailable'));
      });

      const req = {
        body: {
          newPin: '654321',
          confirmationPin: '654321'
        },
        session: {
          childProfileId: 'profile-1',
          mustChangePin: true,
          ...session
        }
      };

      const res = createResponse();

      await changeChildPinController(req, res);

      expect(req.session.destroy).toHaveBeenCalled();
      expect(res.statusCode).toBe(503);
      expect(res.body.error).toBe('SESSION_UPDATE_FAILED');
      expect(res.cookies['ciberheroes.sid']).toBeDefined();
    });

  });

  describe('logoutChildController', () => {
    test('destruye la sesión infantil y limpia su cookie', async () => {
      const session = { childProfileId: 'profile-1', ...createSession() };
      const req = { session };
      const res = createResponse();

      await logoutChildController(req, res);

      expect(session.destroy).toHaveBeenCalledTimes(1);
      expect(res.cookies['ciberheroes.sid']).toMatchObject({
        path: '/', httpOnly: true, sameSite: 'lax'
      });
      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({ message: 'Sesión cerrada' });
    });

    test('devuelve 500 si falla la destrucción de la sesión', async () => {
      const session = {
        childProfileId: 'profile-1',
        ...createSession(),
        destroy: jest.fn((callback) => callback(new Error('store unavailable')))
      };
      const res = createResponse();

      await logoutChildController({ session }, res);

      expect(res.cookies['ciberheroes.sid']).toBeDefined();
      expect(res.statusCode).toBe(500);
      expect(res.body.error).toBe('INTERNAL_SERVER_ERROR');
    });

    test('no destruye ni limpia una sesión del Guardián', async () => {
      const session = { guardianId: 'guardian-1', ...createSession() };
      const res = createResponse();

      await logoutChildController({ session }, res);

      expect(session.destroy).not.toHaveBeenCalled();
      expect(res.cookies['ciberheroes.sid']).toBeUndefined();
      expect(res.statusCode).toBe(401);
    });
  });
});
