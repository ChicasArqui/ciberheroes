jest.mock('../src/modules/profiles/child-profile.model', () => ({
  findById: jest.fn()
}));

const ChildProfile = require('../src/modules/profiles/child-profile.model');
const {
  requireFamilySelection,
  requireChildSession,
  requireChildPinChange,
  requireCompletedChildSetup
} = require('../src/modules/profiles/child-auth.middleware');

function createResponse() {
  const res = {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
    clearCookie(name, options) {
      this.clearedCookie = { name, options };
      return this;
    }
  };

  return res;
}

describe('Child authentication middleware', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  function mockProfile(profile) {
    const lean = jest.fn().mockResolvedValue(profile);
    const select = jest.fn().mockReturnValue({ lean });
    ChildProfile.findById.mockReturnValue({ select });
    return { select, lean };
  }

  function childRequest(session = {}) {
    return {
      session: {
        sessionRole: 'child',
        flowExpiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        ...session,
        destroy: jest.fn((callback) => callback(null))
      }
    };
  }

  describe('requireFamilySelection', () => {
    test('permite una selección familiar vigente sin otros roles', async () => {
      const req = childRequest({
        sessionRole: 'child-selection',
        familySelectionId: 'selection-1',
        familyId: 'family-1'
      });
      delete req.session.childProfileId;
      const res = createResponse();
      const next = jest.fn();

      await requireFamilySelection(req, res, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(res.statusCode).toBeNull();
    });

    test('rechaza una selección vencida y destruye la sesión', async () => {
      const req = childRequest({
        sessionRole: 'child-selection',
        familySelectionId: 'selection-1',
        familyId: 'family-1',
        flowExpiresAt: new Date(Date.now() - 1).toISOString()
      });
      delete req.session.childProfileId;
      const res = createResponse();
      const next = jest.fn();

      await requireFamilySelection(req, res, next);

      expect(res.statusCode).toBe(401);
      expect(res.body).toEqual({ error: 'FAMILY_SELECTION_EXPIRED' });
      expect(req.session.destroy).toHaveBeenCalled();
      expect(res.clearedCookie.name).toBe('ciberheroes.sid');
      expect(next).not.toHaveBeenCalled();
    });

    test('rechaza una selección que también contiene otro rol', async () => {
      const req = childRequest({
        sessionRole: 'child-selection',
        familySelectionId: 'selection-1',
        familyId: 'family-1',
        guardianId: 'guardian-1'
      });
      const res = createResponse();
      const next = jest.fn();

      await requireFamilySelection(req, res, next);

      expect(res.statusCode).toBe(401);
      expect(res.body).toEqual({ error: 'FAMILY_SELECTION_REQUIRED' });
      expect(next).not.toHaveBeenCalled();
    });
  });

  describe('requireChildSession', () => {
    test('rechaza cuando no existe sesión infantil', () => {
      const req = { session: {} };
      const res = createResponse();
      const next = jest.fn();

      requireChildSession(req, res, next);

      expect(res.statusCode).toBe(401);
      expect(res.body.error).toBe('CHILD_AUTHENTICATION_REQUIRED');
      expect(next).not.toHaveBeenCalled();
    });

    test('permite una sesión infantil cuyo perfil todavía existe', async () => {
      const req = childRequest({
        childProfileId: 'child-123',
        childPinVersion: 1
      });
      const res = createResponse();
      const next = jest.fn();
      const query = mockProfile({ _id: 'child-123', active: true, pinVersion: 1 });

      await requireChildSession(req, res, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(res.statusCode).toBeNull();
      expect(ChildProfile.findById).toHaveBeenCalledWith('child-123');
      expect(query.select).toHaveBeenCalledWith(
        '_id active pinVersion authVersion nickname avatarId mustChangePin scale equippedAccessoryId equippedAccessoryPosition'
      );
    });

    test('destruye la sesión si el perfil infantil fue eliminado', async () => {
      const req = childRequest({
        childProfileId: 'child-123',
        childPinVersion: 1
      });
      const res = createResponse();
      const next = jest.fn();
      mockProfile(null);

      await requireChildSession(req, res, next);

      expect(res.statusCode).toBe(401);
      expect(res.body.error).toBe('CHILD_AUTHENTICATION_REQUIRED');
      expect(req.session.destroy).toHaveBeenCalled();
      expect(res.clearedCookie.name).toBe('ciberheroes.sid');
      expect(res.clearedCookie.options).toMatchObject({
        path: '/',
        httpOnly: true,
        sameSite: 'lax'
      });
      expect(next).not.toHaveBeenCalled();
    });

    test('destruye la sesión cuando el PIN se restableció después del login', async () => {
      const req = childRequest({
        childProfileId: 'child-123',
        childPinVersion: 1
      });
      const res = createResponse();
      const next = jest.fn();
      mockProfile({ _id: 'child-123', active: true, pinVersion: 2 });

      await requireChildSession(req, res, next);

      expect(res.statusCode).toBe(401);
      expect(req.session.destroy).toHaveBeenCalled();
      expect(next).not.toHaveBeenCalled();
    });

    test('destruye la sesión de un perfil dado de baja', async () => {
      const req = childRequest({
        childProfileId: 'child-123',
        childPinVersion: 1
      });
      const res = createResponse();
      const next = jest.fn();
      mockProfile({ _id: 'child-123', active: false, pinVersion: 2 });

      await requireChildSession(req, res, next);

      expect(res.statusCode).toBe(401);
      expect(req.session.destroy).toHaveBeenCalled();
      expect(next).not.toHaveBeenCalled();
    });

    test('destruye una sesión infantil después de su expiración absoluta', async () => {
      const req = childRequest({
        childProfileId: 'child-123',
        childPinVersion: 1,
        flowExpiresAt: new Date(Date.now() - 1).toISOString()
      });
      const res = createResponse();
      const next = jest.fn();

      await requireChildSession(req, res, next);

      expect(res.statusCode).toBe(401);
      expect(res.body).toEqual({ error: 'SESSION_EXPIRED' });
      expect(req.session.destroy).toHaveBeenCalled();
      expect(ChildProfile.findById).not.toHaveBeenCalled();
      expect(next).not.toHaveBeenCalled();
    });

    test('falla cerrado si MongoDB no puede consultar el perfil', async () => {
      const req = childRequest({ childProfileId: 'child-123' });
      const res = createResponse();
      const next = jest.fn();
      const databaseError = new Error('MongoDB unavailable');
      ChildProfile.findById.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockRejectedValue(databaseError)
        })
      });

      await requireChildSession(req, res, next);

      expect(next).toHaveBeenCalledWith(databaseError);
      expect(res.statusCode).toBeNull();
      expect(req.session.destroy).not.toHaveBeenCalled();
    });

    test('no destruye ni limpia una sesión del Guardián', async () => {
      const req = childRequest({ guardianId: 'guardian-1' });
      const res = createResponse();
      const next = jest.fn();

      await requireChildSession(req, res, next);

      expect(res.statusCode).toBe(401);
      expect(req.session.destroy).not.toHaveBeenCalled();
      expect(res.clearedCookie).toBeUndefined();
      expect(ChildProfile.findById).not.toHaveBeenCalled();
    });

    test('no acepta una selección familiar como sesión infantil plena', async () => {
      const req = childRequest({
        childProfileId: 'child-123',
        familySelectionId: 'selection-1'
      });
      const res = createResponse();
      const next = jest.fn();

      await requireChildSession(req, res, next);

      expect(res.statusCode).toBe(401);
      expect(res.body).toEqual({ error: 'CHILD_AUTHENTICATION_REQUIRED' });
      expect(ChildProfile.findById).not.toHaveBeenCalled();
      expect(next).not.toHaveBeenCalled();
    });
  });

  describe('requireChildPinChange', () => {
    test('rechaza cuando no existe sesión infantil', () => {
      const req = { session: {} };
      const res = createResponse();
      const next = jest.fn();

      requireChildPinChange(req, res, next);

      expect(res.statusCode).toBe(401);
      expect(next).not.toHaveBeenCalled();
    });

    test('rechaza si el cambio de PIN no está pendiente', () => {
      const req = {
        session: {
          childProfileId: 'child-123',
          mustChangePin: false
        }
      };
      const res = createResponse();
      const next = jest.fn();

      requireChildPinChange(req, res, next);

      expect(res.statusCode).toBe(403);
      expect(res.body.error).toBe('PIN_CHANGE_NOT_REQUIRED');
      expect(next).not.toHaveBeenCalled();
    });

    test('permite cambiar el PIN cuando está pendiente', () => {
      const req = {
        session: {
          childProfileId: 'child-123',
          mustChangePin: true
        }
      };
      const res = createResponse();
      const next = jest.fn();

      requireChildPinChange(req, res, next);

      expect(next).toHaveBeenCalledTimes(1);
    });
  });

  describe('requireCompletedChildSetup', () => {
    test('rechaza cuando no existe sesión infantil', async () => {
      const req = { session: {} };
      const res = createResponse();
      const next = jest.fn();

      await requireCompletedChildSetup(req, res, next);

      expect(res.statusCode).toBe(401);
      expect(next).not.toHaveBeenCalled();
    });

    test('rechaza cuando el PIN temporal sigue pendiente', async () => {
      const req = childRequest({
          childProfileId: 'child-123',
          mustChangePin: true,
          childPinVersion: 1
        });
      const res = createResponse();
      const next = jest.fn();
      mockProfile({ _id: 'child-123', active: true, pinVersion: 1 });

      await requireCompletedChildSetup(req, res, next);

      expect(res.statusCode).toBe(403);
      expect(res.body.error).toBe('PIN_CHANGE_REQUIRED');
      expect(next).not.toHaveBeenCalled();
    });

    test('rechaza cuando mustChangePin no está definido', async () => {
      const req = childRequest({
        childProfileId: 'child-123',
        childPinVersion: 1
      });
      const res = createResponse();
      const next = jest.fn();
      mockProfile({ _id: 'child-123', active: true, pinVersion: 1 });

      await requireCompletedChildSetup(req, res, next);

      expect(res.statusCode).toBe(403);
      expect(res.body.error).toBe('PIN_CHANGE_REQUIRED');
      expect(next).not.toHaveBeenCalled();
    });

    test('permite el acceso cuando el PIN ya fue cambiado', async () => {
      const req = childRequest({
          childProfileId: 'child-123',
          mustChangePin: false,
          childPinVersion: 1
        });
      const res = createResponse();
      const next = jest.fn();
      mockProfile({ _id: 'child-123', active: true, pinVersion: 1 });

      await requireCompletedChildSetup(req, res, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(res.statusCode).toBeNull();
    });
  });
});
