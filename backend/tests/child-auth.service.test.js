jest.mock('../src/modules/profiles/child-profile.model', () => ({
  findById: jest.fn(),
  updateOne: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
  findOneAndUpdate: jest.fn()
}));

jest.mock('../src/modules/auth/password.service', () => ({
  hashPassword: jest.fn(),
  verifyPassword: jest.fn()
}));

const mongoose = require('mongoose');
const ChildProfile = require('../src/modules/profiles/child-profile.model');
const {
  hashPassword,
  verifyPassword
} = require('../src/modules/auth/password.service');

const {
  authenticateChild,
  changeChildPin
} = require('../src/modules/profiles/child-auth.service');

const PROFILE_ID = '507f1f77bcf86cd799439011';
const IP = '127.0.0.1';

function createRateLimiter(overrides = {}) {
  return {
    consume: jest.fn().mockResolvedValue({ allowed: true }),
    reward: jest.fn().mockResolvedValue(undefined),
    ...overrides
  };
}

function createProfile(overrides = {}) {
  return {
    _id: new mongoose.Types.ObjectId(PROFILE_ID),
    nickname: 'Pipo',
    avatarId: 'pipo',
    pinHash: 'hashed-temporary-pin',
    mustChangePin: true,
    temporaryPinExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    pinVersion: 1,
    authVersion: 0,
    ...overrides
  };
}

describe('Child authentication service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('authenticateChild', () => {
    test('rechaza un ID de perfil inválido antes de consultar el limitador', async () => {
      const limiter = createRateLimiter();

      await expect(
        authenticateChild('invalid-id', '123456', limiter, IP)
      ).rejects.toMatchObject({
        code: 'INVALID_CREDENTIALS'
      });

      expect(limiter.consume).not.toHaveBeenCalled();
      expect(ChildProfile.findById).not.toHaveBeenCalled();
    });

    test('rechaza un ID vacío antes de consultar el limitador', async () => {
      const limiter = createRateLimiter();

      await expect(
        authenticateChild('', '123456', limiter, IP)
      ).rejects.toMatchObject({
        code: 'INVALID_CREDENTIALS'
      });

      expect(limiter.consume).not.toHaveBeenCalled();
      expect(ChildProfile.findById).not.toHaveBeenCalled();
    });

    test('rechaza una IP vacía antes de consultar el limitador', async () => {
      const limiter = createRateLimiter();

      await expect(
        authenticateChild(PROFILE_ID, '123456', limiter, '')
      ).rejects.toMatchObject({
        code: 'INVALID_CREDENTIALS'
      });

      expect(limiter.consume).not.toHaveBeenCalled();
      expect(ChildProfile.findById).not.toHaveBeenCalled();
    });

    test('rechaza un PIN con formato inválido', async () => {
      const limiter = createRateLimiter();

      await expect(
        authenticateChild(PROFILE_ID, '12345', limiter, IP)
      ).rejects.toMatchObject({
        code: 'INVALID_CREDENTIALS'
      });

      expect(ChildProfile.findById).not.toHaveBeenCalled();
    });

    test('rechaza cuando el perfil no existe', async () => {
      const limiter = createRateLimiter();

      ChildProfile.findById.mockReturnValue({
        select: jest.fn().mockResolvedValue(null)
      });

      await expect(
        authenticateChild(PROFILE_ID, '123456', limiter, IP)
      ).rejects.toMatchObject({
        code: 'INVALID_CREDENTIALS'
      });

      expect(ChildProfile.findById).toHaveBeenCalledWith(PROFILE_ID);
    });

    test('rechaza perfiles dados de baja aunque el PIN sea correcto', async () => {
      const limiter = createRateLimiter();
      ChildProfile.findById.mockReturnValue({
        select: jest.fn().mockResolvedValue(createProfile({ active: false }))
      });

      await expect(
        authenticateChild(PROFILE_ID, '123456', limiter, IP)
      ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
      expect(verifyPassword).not.toHaveBeenCalled();
      expect(limiter.reward).not.toHaveBeenCalled();
    });

    test('adapta la versión de una sesión heredada al versionado nuevo', async () => {
      const limiter = createRateLimiter();
      const legacyProfile = createProfile({ authVersion: 3 });
      delete legacyProfile.pinVersion;
      ChildProfile.findById.mockReturnValue({
        select: jest.fn().mockResolvedValue(legacyProfile)
      });
      verifyPassword.mockResolvedValue(true);

      await expect(
        authenticateChild(PROFILE_ID, '123456', limiter, IP)
      ).resolves.toMatchObject({ pinVersion: 4 });
    });

    test('rechaza un PIN incorrecto', async () => {
      const limiter = createRateLimiter();

      ChildProfile.findById.mockReturnValue({
        select: jest.fn().mockResolvedValue(createProfile())
      });

      verifyPassword.mockResolvedValue(false);

      await expect(
        authenticateChild(PROFILE_ID, '123456', limiter, IP)
      ).rejects.toMatchObject({
        code: 'INVALID_CREDENTIALS'
      });

      expect(verifyPassword).toHaveBeenCalledWith(
        '123456',
        'hashed-temporary-pin'
      );
      expect(limiter.reward).not.toHaveBeenCalled();
    });

    test('rechaza un PIN temporal vencido sin verificarlo ni recompensar el intento', async () => {
      const limiter = createRateLimiter();
      ChildProfile.findById.mockReturnValue({
        select: jest.fn().mockResolvedValue(createProfile({
          temporaryPinExpiresAt: new Date(Date.now() - 1)
        }))
      });

      await expect(
        authenticateChild(PROFILE_ID, '123456', limiter, IP)
      ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });

      expect(limiter.consume).toHaveBeenCalledWith(PROFILE_ID, IP);
      expect(verifyPassword).not.toHaveBeenCalled();
      expect(limiter.reward).not.toHaveBeenCalled();
    });

    test('un PIN definitivo no caduca por temporaryPinExpiresAt', async () => {
      const limiter = createRateLimiter();
      ChildProfile.findById.mockReturnValue({
        select: jest.fn().mockResolvedValue(createProfile({
          mustChangePin: false,
          temporaryPinExpiresAt: new Date(Date.now() - 1)
        }))
      });
      verifyPassword.mockResolvedValue(true);

      await expect(
        authenticateChild(PROFILE_ID, '123456', limiter, IP)
      ).resolves.toMatchObject({ mustChangePin: false });
      expect(limiter.reward).toHaveBeenCalledWith(PROFILE_ID);
    });

    test('bloquea cuando se supera el límite de intentos', async () => {
      const limiter = createRateLimiter({
        consume: jest.fn().mockResolvedValue({
          allowed: false,
          retryAfter: 900
        })
      });

      await expect(
        authenticateChild(PROFILE_ID, '123456', limiter, IP)
      ).rejects.toMatchObject({
        code: 'TOO_MANY_REQUESTS',
        retryAfter: 900
      });

      expect(ChildProfile.findById).not.toHaveBeenCalled();
    });

    test('autentica correctamente y devuelve datos seguros', async () => {
      const limiter = createRateLimiter();

      ChildProfile.findById.mockReturnValue({
        select: jest.fn().mockResolvedValue(createProfile())
      });

      verifyPassword.mockResolvedValue(true);

      const upperCaseProfileId = PROFILE_ID.toUpperCase();

      const result = await authenticateChild(
        upperCaseProfileId,
        '123456',
        limiter,
        IP
      );

      expect(limiter.consume).toHaveBeenCalledWith(PROFILE_ID, IP);
      expect(ChildProfile.findById).toHaveBeenCalledWith(PROFILE_ID);
      expect(limiter.reward).toHaveBeenCalledWith(PROFILE_ID);

      expect(result).toMatchObject({
        nickname: 'Pipo',
        avatarId: 'pipo',
        mustChangePin: true,
        pinVersion: 1
      });

      expect(result.pinHash).toBeUndefined();
    });

    test('propaga errores inesperados del limitador', async () => {
      const limiter = createRateLimiter({
        consume: jest.fn().mockRejectedValue(new Error('MongoDB unavailable'))
      });

      await expect(
        authenticateChild(PROFILE_ID, '123456', limiter, IP)
      ).rejects.toThrow('MongoDB unavailable');
    });
  });

  describe('changeChildPin', () => {
    test('rechaza un ID inválido', async () => {
      await expect(
        changeChildPin('invalid-id', '654321', '654321')
      ).rejects.toMatchObject({
        code: 'INVALID_PROFILE'
      });

      expect(hashPassword).not.toHaveBeenCalled();
    });

    test('rechaza un perfil inactivo antes de verificar el PIN', async () => {
      ChildProfile.findById.mockReturnValue({
        select: jest.fn().mockResolvedValue(createProfile({ active: false }))
      });

      await expect(
        changeChildPin(PROFILE_ID, '654321', '654321')
      ).rejects.toMatchObject({ code: 'PROFILE_NOT_FOUND' });

      expect(verifyPassword).not.toHaveBeenCalled();
      expect(ChildProfile.findOneAndUpdate).not.toHaveBeenCalled();
    });

    test('rechaza un PIN con formato inválido', async () => {
      await expect(
        changeChildPin(PROFILE_ID, '12345', '12345')
      ).rejects.toMatchObject({
        code: 'INVALID_PIN'
      });

      expect(hashPassword).not.toHaveBeenCalled();
    });

    test('rechaza cuando los PIN no coinciden', async () => {
      await expect(
        changeChildPin(PROFILE_ID, '654321', '123456')
      ).rejects.toMatchObject({
        code: 'PIN_MISMATCH'
      });

      expect(hashPassword).not.toHaveBeenCalled();
    });

    test('guarda el hash y marca el PIN como definitivo', async () => {
      verifyPassword.mockResolvedValue(false);
      hashPassword.mockResolvedValue('hashed-new-pin');

      const currentProfile = createProfile();

      const currentSelect = jest.fn().mockResolvedValue(currentProfile);
      ChildProfile.findById.mockReturnValue({
        select: currentSelect
      });

      const updatedProfile = {
        _id: PROFILE_ID,
        nickname: 'Pipo',
        avatarId: 'pipo',
        mustChangePin: false,
        pinVersion: 2
      };

      const lean = jest.fn().mockResolvedValue(updatedProfile);
      const updateSelect = jest.fn().mockReturnValue({ lean });

      ChildProfile.findOneAndUpdate.mockReturnValue({
        select: updateSelect
      });

      const result = await changeChildPin(
        PROFILE_ID,
        '654321',
        '654321'
      );

      expect(ChildProfile.findById).toHaveBeenCalledWith(PROFILE_ID);
      expect(currentSelect).toHaveBeenCalledWith('+pinHash');

      expect(verifyPassword).toHaveBeenCalledWith(
        '654321',
        'hashed-temporary-pin'
      );

      expect(hashPassword).toHaveBeenCalledWith('654321');

      expect(ChildProfile.findOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: PROFILE_ID,
          active: true,
          mustChangePin: true,
          pinHash: 'hashed-temporary-pin',
          pinVersion: 1,
          temporaryPinExpiresAt: { $gt: expect.any(Date) }
        },
        {
          $set: {
            pinHash: 'hashed-new-pin',
            mustChangePin: false,
            pinVersion: 2
          },
          $unset: {
            temporaryPinExpiresAt: 1
          },
          $inc: { profileVersion: 1 }
        },
        {
          new: true,
          runValidators: true
        }
      );

      expect(result.mustChangePin).toBe(false);
      expect(result.pinHash).toBeUndefined();
    });

    test('impide cambiar nuevamente un PIN definitivo', async () => {
      const currentProfile = createProfile({
        mustChangePin: false
      });

      const currentSelect = jest.fn().mockResolvedValue(currentProfile);

      ChildProfile.findById.mockReturnValue({
        select: currentSelect
      });

      await expect(
        changeChildPin(PROFILE_ID, '654321', '654321')
      ).rejects.toMatchObject({
        code: 'PIN_CHANGE_NOT_ALLOWED'
      });

      expect(ChildProfile.findOneAndUpdate).not.toHaveBeenCalled();
      expect(hashPassword).not.toHaveBeenCalled();
    });

    test('rechaza una sesión anterior a la renovación del PIN', async () => {
      ChildProfile.findById.mockReturnValue({
        select: jest.fn().mockResolvedValue(createProfile({ pinVersion: 2 }))
      });

      await expect(
        changeChildPin(PROFILE_ID, '654321', '654321', 1)
      ).rejects.toMatchObject({ code: 'CHILD_SESSION_INVALIDATED' });

      expect(verifyPassword).not.toHaveBeenCalled();
      expect(hashPassword).not.toHaveBeenCalled();
      expect(ChildProfile.findOneAndUpdate).not.toHaveBeenCalled();
    });

    test('rechaza un PIN definitivo igual al PIN temporal', async () => {
      const currentProfile = createProfile();

      const currentSelect = jest.fn().mockResolvedValue(currentProfile);

      ChildProfile.findById.mockReturnValue({
        select: currentSelect
      });

      verifyPassword.mockResolvedValue(true);

      await expect(
        changeChildPin(PROFILE_ID, '123456', '123456')
      ).rejects.toMatchObject({
        code: 'PIN_MUST_DIFFER_FROM_TEMPORARY'
      });

      expect(verifyPassword).toHaveBeenCalledWith(
        '123456',
        'hashed-temporary-pin'
      );

      expect(hashPassword).not.toHaveBeenCalled();
      expect(ChildProfile.findOneAndUpdate).not.toHaveBeenCalled();
    });

    test('impide completar el cambio después del vencimiento del PIN temporal', async () => {
      ChildProfile.findById.mockReturnValue({
        select: jest.fn().mockResolvedValue(createProfile({
          temporaryPinExpiresAt: new Date(Date.now() - 1)
        }))
      });

      await expect(
        changeChildPin(PROFILE_ID, '654321', '654321')
      ).rejects.toMatchObject({ code: 'TEMPORARY_PIN_EXPIRED' });
      expect(verifyPassword).not.toHaveBeenCalled();
      expect(hashPassword).not.toHaveBeenCalled();
      expect(ChildProfile.findOneAndUpdate).not.toHaveBeenCalled();
    });
  });
});
