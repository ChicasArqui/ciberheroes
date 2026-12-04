jest.mock('../src/modules/profiles/child-profile.service', () => ({
  listChildProfiles: jest.fn(),
  createChildProfile: jest.fn(),
  updateChildProfile: jest.fn(),
  resetChildProfilePin: jest.fn(),
  deleteChildProfile: jest.fn()
}));

jest.mock('../src/modules/profiles/child-shop.service', () => ({
  getChildShop: jest.fn(),
  redeemChildAccessory: jest.fn(),
  getChildRedemptionReceipt: jest.fn()
}));

const {
  listChildProfiles,
  createChildProfile,
  updateChildProfile,
  resetChildProfilePin,
  deleteChildProfile
} = require('../src/modules/profiles/child-profile.service');
const {
  getChildRedemptionReceipt
} = require('../src/modules/profiles/child-shop.service');

const {
  listChildProfilesController,
  createChildProfileController,
  updateChildProfileController,
  resetChildProfilePinController,
  deleteChildProfileController,
  getChildRedemptionReceiptController
} = require('../src/modules/profiles/child-profile.controller');

describe('controlador de perfiles infantiles', () => {
  let req;
  let res;

  beforeEach(() => {
    jest.clearAllMocks();

    req = {
      session: { guardianId: 'guardian-1' },
      body: {},
      params: {},
      rateLimiter: { consume: jest.fn() }
    };

    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis()
    };
  });

  describe('listChildProfilesController', () => {
    test('devuelve los perfiles con estado 200', async () => {
      const profiles = [
        { id: 'profile-1', nickname: 'Pipo', avatarId: 'pipo' }
      ];

      listChildProfiles.mockResolvedValue(profiles);

      await listChildProfilesController(req, res);

      expect(listChildProfiles).toHaveBeenCalledWith('guardian-1');
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({ profiles });
    });

    test('devuelve 500 si ocurre un error inesperado', async () => {
      listChildProfiles.mockRejectedValue(new Error('Database error'));

      await listChildProfilesController(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({
        error: 'INTERNAL_SERVER_ERROR'
      });
    });
  });

  describe('createChildProfileController', () => {
    test('crea un perfil y devuelve estado 201', async () => {
      const profile = {
        id: 'profile-1',
        nickname: 'Pipo',
        avatarId: 'pipo',
        mustChangePin: true
      };

      req.body = {
        nickname: 'Pipo',
        avatarId: 'pipo',
        temporaryPin: '123456',
        confirmationPin: '123456'
      };

      createChildProfile.mockResolvedValue(profile);

      await createChildProfileController(req, res);

      expect(createChildProfile).toHaveBeenCalledWith(
        'guardian-1',
        req.body,
        req.rateLimiter
      );
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith({ profile });
    });

    test('devuelve 429 y Retry-After cuando se alcanza el límite de altas', async () => {
      res.set = jest.fn();
      createChildProfile.mockRejectedValue(Object.assign(
        new Error('TOO_MANY_REQUESTS'),
        { code: 'TOO_MANY_REQUESTS', retryAfter: 900 }
      ));

      await createChildProfileController(req, res);

      expect(res.set).toHaveBeenCalledWith('Retry-After', '900');
      expect(res.status).toHaveBeenCalledWith(429);
      expect(res.json).toHaveBeenCalledWith({ error: 'TOO_MANY_REQUESTS' });
    });

    test('devuelve 503 si no se configuró el limitador', async () => {
      req.rateLimiter = undefined;

      await createChildProfileController(req, res);

      expect(createChildProfile).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(503);
      expect(res.json).toHaveBeenCalledWith({
        error: 'PROFILE_RATE_LIMIT_UNAVAILABLE'
      });
    });

    test('devuelve 400 si el PIN temporal es inválido', async () => {
      req.body = {
        nickname: 'Pipo',
        avatarId: 'pipo',
        temporaryPin: '12345'
      };

      createChildProfile.mockRejectedValue(
        Object.assign(new Error('INVALID_TEMPORARY_PIN'), {
          code: 'INVALID_TEMPORARY_PIN'
        })
      );

      await createChildProfileController(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: 'INVALID_TEMPORARY_PIN'
      });
    });

    test('devuelve 400 cuando la confirmación del PIN no coincide', async () => {
      req.body = {
        nickname: 'Pipo',
        avatarId: 'pipo',
        temporaryPin: '123456',
        confirmationPin: '654321'
      };

      createChildProfile.mockRejectedValue(
        Object.assign(new Error('TEMPORARY_PIN_MISMATCH'), {
          code: 'TEMPORARY_PIN_MISMATCH'
        })
      );

      await createChildProfileController(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: 'TEMPORARY_PIN_MISMATCH'
      });
    });
  });

  describe('updateChildProfileController', () => {
    test('actualiza un perfil y devuelve estado 200', async () => {
      const profile = {
        id: '507f1f77bcf86cd799439011',
        nickname: 'Pipo nuevo',
        avatarId: 'guardian',
        mustChangePin: true
      };

      req.params.profileId = '507f1f77bcf86cd799439011';
      req.body = {
        nickname: 'Pipo nuevo',
        avatarId: 'guardian'
      };

      updateChildProfile.mockResolvedValue(profile);

      await updateChildProfileController(req, res);

      expect(updateChildProfile).toHaveBeenCalledWith(
        'guardian-1',
        '507f1f77bcf86cd799439011',
        req.body
      );
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({ profile });
    });

    test('devuelve 400 si el ID del perfil es inválido', async () => {
      req.params.profileId = 'id-invalido';

      updateChildProfile.mockRejectedValue(
        Object.assign(new Error('INVALID_PROFILE_ID'), {
          code: 'INVALID_PROFILE_ID'
        })
      );

      await updateChildProfileController(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: 'INVALID_PROFILE_ID'
      });
    });

    test('devuelve 404 si el perfil no pertenece a la familia', async () => {
      req.params.profileId = '507f1f77bcf86cd799439012';

      updateChildProfile.mockRejectedValue(
        Object.assign(new Error('PROFILE_NOT_FOUND'), {
          code: 'PROFILE_NOT_FOUND'
        })
      );

      await updateChildProfileController(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({
        error: 'PROFILE_NOT_FOUND'
      });
    });

    test('devuelve 500 si ocurre un error inesperado', async () => {
      req.params.profileId = '507f1f77bcf86cd799439011';

      updateChildProfile.mockRejectedValue(
        new Error('Database error')
      );

      await updateChildProfileController(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({
        error: 'INTERNAL_SERVER_ERROR'
      });
    });

  });

  describe('resetChildProfilePinController', () => {
    test('renueva el PIN por la ruta dedicada y solo devuelve datos públicos', async () => {
      req.params.profileId = '507f1f77bcf86cd799439011';
      req.body = { temporaryPin: '123456', confirmationPin: '123456' };
      const profile = {
        id: req.params.profileId,
        nickname: 'Pipo',
        avatarId: 'zorro',
        mustChangePin: true
      };
      resetChildProfilePin.mockResolvedValue(profile);

      await resetChildProfilePinController(req, res);

      expect(resetChildProfilePin).toHaveBeenCalledWith(
        'guardian-1',
        req.params.profileId,
        req.body,
        req.rateLimiter
      );
      expect(res.status).toHaveBeenCalledWith(200);
      expect(JSON.stringify(res.json.mock.calls[0][0])).not.toContain('123456');
      expect(JSON.stringify(res.json.mock.calls[0][0])).not.toContain('pinHash');
    });

    test('devuelve 429 y Retry-After cuando se alcanza el límite', async () => {
      res.set = jest.fn();
      resetChildProfilePin.mockRejectedValue(Object.assign(
        new Error('TOO_MANY_REQUESTS'),
        { code: 'TOO_MANY_REQUESTS', retryAfter: 900 }
      ));

      await resetChildProfilePinController(req, res);

      expect(res.set).toHaveBeenCalledWith('Retry-After', '900');
      expect(res.status).toHaveBeenCalledWith(429);
      expect(res.json).toHaveBeenCalledWith({ error: 'TOO_MANY_REQUESTS' });
    });

    describe('deleteChildProfileController', () => {
      test('confirma la baja lógica del perfil', async () => {
        req.params.profileId = '507f1f77bcf86cd799439011';
        deleteChildProfile.mockResolvedValue({ id: req.params.profileId });

        await deleteChildProfileController(req, res);

        expect(deleteChildProfile).toHaveBeenCalledWith(
          'guardian-1',
          req.params.profileId
        );
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith({ message: 'PROFILE_DEACTIVATED' });
      });

      test('devuelve 404 si el perfil ya no está activo', async () => {
        deleteChildProfile.mockRejectedValue(Object.assign(
          new Error('PROFILE_NOT_FOUND'),
          { code: 'PROFILE_NOT_FOUND' }
        ));

        await deleteChildProfileController(req, res);

        expect(res.status).toHaveBeenCalledWith(404);
        expect(res.json).toHaveBeenCalledWith({ error: 'PROFILE_NOT_FOUND' });
      });
    });
  });

  describe('getChildRedemptionReceiptController', () => {
    test('informa el conflicto de clave igual que el canje para que el cliente pueda cerrar la solicitud', async () => {
      req.session = { childProfileId: '507f1f77bcf86cd799439011' };
      req.params.requestId = 'canje-001';
      getChildRedemptionReceipt.mockRejectedValue(Object.assign(
        new Error('REQUEST_ID_CONFLICT'),
        { code: 'REQUEST_ID_CONFLICT' }
      ));

      await getChildRedemptionReceiptController(req, res);

      expect(getChildRedemptionReceipt).toHaveBeenCalledWith(
        '507f1f77bcf86cd799439011',
        'canje-001'
      );
      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith({ error: 'REQUEST_ID_CONFLICT' });
    });
  });
});
