jest.mock('../src/modules/profiles/child-profile.model', () => ({
  findById: jest.fn(),
  find: jest.fn(),
  findOne: jest.fn(),
  updateOne: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
  findOneAndUpdate: jest.fn()
}));

jest.mock('../src/modules/profiles/family.model', () => ({
  findOne: jest.fn()
}));

jest.mock('../src/modules/auth/password.service', () => ({
  hashPassword: jest.fn(),
  verifyPassword: jest.fn()
}));

const mongoose = require('mongoose');
const ChildProfile = require('../src/modules/profiles/child-profile.model');
const Family = require('../src/modules/profiles/family.model');
const {
  hashPassword,
  verifyPassword
} = require('../src/modules/auth/password.service');

const {
  authenticateChild: authenticateChildWithFamily,
  getChildProfilesForFamily,
  changeChildPin
} = require('../src/modules/profiles/child-auth.service');

const PROFILE_ID = '507f1f77bcf86cd799439011';
const FAMILY_ID = '507f191e810c19729de860ea';
const IP = '127.0.0.1';

function authenticateChild(profileId, pin, limiter, ip = IP) {
  return authenticateChildWithFamily(profileId, pin, limiter, ip, FAMILY_ID);
}

function mockAuthProfile(profile) {
  ChildProfile.findOne.mockReturnValue({
    select: jest.fn().mockResolvedValue(profile)
  });
}

function createRateLimiter(overrides = {}) {
  const refund = jest.fn().mockResolvedValue(true);
  const recordFailure = jest.fn().mockResolvedValue(true);
  return {
    consume: jest.fn().mockResolvedValue({ allowed: true, refund, recordFailure }),
    refund,
    recordFailure,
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
    hashPassword.mockResolvedValue('hashed-dummy-pin');
  });

  describe('authenticateChild', () => {
    test('rechaza un ID de perfil inválido antes de consultar el limitador de perfil', async () => {
      const limiter = createRateLimiter();

      await expect(
        authenticateChild('invalid-id', '123456', limiter, IP)
      ).rejects.toMatchObject({
        code: 'INVALID_INPUT'
      });

      expect(limiter.consume).not.toHaveBeenCalled();
      expect(ChildProfile.findOne).not.toHaveBeenCalled();
    });

    test('rechaza un ID vacío antes de consultar el limitador', async () => {
      const limiter = createRateLimiter();

      await expect(
        authenticateChild('', '123456', limiter, IP)
      ).rejects.toMatchObject({
        code: 'INVALID_INPUT'
      });

      expect(limiter.consume).not.toHaveBeenCalled();
      expect(ChildProfile.findOne).not.toHaveBeenCalled();
    });

    test('rechaza una IP vacía antes de consultar el limitador', async () => {
      const limiter = createRateLimiter();

      await expect(
        authenticateChild(PROFILE_ID, '123456', limiter, '')
      ).rejects.toMatchObject({
        code: 'CLIENT_IP_INVALID'
      });

      expect(limiter.consume).not.toHaveBeenCalled();
      expect(ChildProfile.findOne).not.toHaveBeenCalled();
    });

    test('detiene el PIN si la cuota por IP ya se agotó', async () => {
      const limiter = createRateLimiter({
        consumeIp: jest.fn().mockResolvedValue({
          allowed: false,
          retryAfter: 60
        })
      });

      await expect(
        authenticateChild(PROFILE_ID, '123456', limiter, IP)
      ).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS', retryAfter: 60 });

      expect(limiter.consumeIp).toHaveBeenCalledWith(IP);
      expect(ChildProfile.findOne).not.toHaveBeenCalled();
      expect(limiter.consume).not.toHaveBeenCalled();
    });

    test('falla de forma cerrada si Mongo no puede consultar el límite por IP', async () => {
      const limiter = createRateLimiter({
        consumeIp: jest.fn().mockRejectedValue(new Error('MongoDB unavailable'))
      });

      await expect(
        authenticateChild(PROFILE_ID, '123456', limiter, IP)
      ).rejects.toMatchObject({
        code: 'CHILD_RATE_LIMITER_UNAVAILABLE',
        message: 'MongoDB unavailable'
      });
      expect(ChildProfile.findOne).not.toHaveBeenCalled();
    });

    test('rechaza un PIN con formato inválido', async () => {
      const limiter = createRateLimiter();

      await expect(
        authenticateChild(PROFILE_ID, '12345', limiter, IP)
      ).rejects.toMatchObject({
        code: 'INVALID_INPUT'
      });

      expect(ChildProfile.findOne).not.toHaveBeenCalled();
    });

    test('rechaza cuando el perfil no existe', async () => {
      const limiter = createRateLimiter();
      mockAuthProfile(null);

      await expect(
        authenticateChild(PROFILE_ID, '123456', limiter, IP)
      ).rejects.toMatchObject({
        code: 'INVALID_CREDENTIALS'
      });

      expect(ChildProfile.findOne).toHaveBeenCalledWith({
        _id: PROFILE_ID,
        familyId: FAMILY_ID,
        active: true
      });
      expect(limiter.consume).not.toHaveBeenCalled();
    });

    test('rechaza perfiles dados de baja aunque el PIN sea correcto', async () => {
      const limiter = createRateLimiter();
      mockAuthProfile(null);

      await expect(
        authenticateChild(PROFILE_ID, '123456', limiter, IP)
      ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
      expect(verifyPassword).toHaveBeenCalledWith(
        '123456',
        'hashed-dummy-pin'
      );
      expect(limiter.refund).not.toHaveBeenCalled();
    });

    test('adapta la versión de una sesión heredada al versionado nuevo', async () => {
      const limiter = createRateLimiter();
      const legacyProfile = createProfile({ authVersion: 3 });
      delete legacyProfile.pinVersion;
      mockAuthProfile(legacyProfile);
      verifyPassword.mockResolvedValue(true);

      await expect(
        authenticateChild(PROFILE_ID, '123456', limiter, IP)
      ).resolves.toMatchObject({ pinVersion: 4 });
    });

    test('rechaza un PIN incorrecto', async () => {
      const limiter = createRateLimiter();

      mockAuthProfile(createProfile());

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
      expect(limiter.refund).not.toHaveBeenCalled();
    });

    test('rechaza un PIN temporal vencido con respuesta genérica y sin recompensar', async () => {
      const limiter = createRateLimiter();
      mockAuthProfile(createProfile({
        temporaryPinExpiresAt: new Date(Date.now() - 1)
      }));
      verifyPassword.mockResolvedValue(true);

      await expect(
        authenticateChild(PROFILE_ID, '123456', limiter, IP)
      ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });

      expect(limiter.consume).toHaveBeenCalledWith(PROFILE_ID, IP);
      expect(verifyPassword).toHaveBeenCalledWith(
        '123456',
        'hashed-temporary-pin'
      );
      expect(limiter.refund).not.toHaveBeenCalled();
      expect(limiter.recordFailure).toHaveBeenCalledTimes(1);
    });

    test('un PIN definitivo no caduca por temporaryPinExpiresAt', async () => {
      const limiter = createRateLimiter();
      mockAuthProfile(createProfile({
        mustChangePin: false,
        temporaryPinExpiresAt: new Date(Date.now() - 1)
      }));
      verifyPassword.mockResolvedValue(true);

      await expect(
        authenticateChild(PROFILE_ID, '123456', limiter, IP)
      ).resolves.toMatchObject({ mustChangePin: false });
      expect(limiter.refund).toHaveBeenCalledTimes(1);
    });

    test.each([
      ['correcto', true],
      ['incorrecto', false]
    ])('trata como recuperable un PIN %s resuelto después de vencer su reserva', async (_description, correct) => {
      const limiter = createRateLimiter();
      const settle = correct ? limiter.refund : limiter.recordFailure;
      const other = correct ? limiter.recordFailure : limiter.refund;
      settle.mockResolvedValueOnce(false);
      mockAuthProfile(createProfile({ mustChangePin: false }));
      verifyPassword.mockResolvedValue(correct);

      await expect(authenticateChild(PROFILE_ID, '123456', limiter))
        .rejects.toMatchObject({ code: 'CHILD_RATE_LIMITER_UNAVAILABLE' });
      expect(settle).toHaveBeenCalledTimes(1);
      expect(other).not.toHaveBeenCalled();
    });

    test('bloquea cuando se supera el límite de intentos', async () => {
      const limiter = createRateLimiter({
        consume: jest.fn().mockResolvedValue({
          allowed: false,
          retryAfter: 900
        })
      });
      mockAuthProfile(createProfile());

      await expect(
        authenticateChild(PROFILE_ID, '123456', limiter, IP)
      ).rejects.toMatchObject({
        code: 'TOO_MANY_REQUESTS',
        retryAfter: 900
      });

      expect(ChildProfile.findOne).toHaveBeenCalled();
    });

    test('autentica correctamente y devuelve datos seguros', async () => {
      const limiter = createRateLimiter();

      mockAuthProfile(createProfile());

      verifyPassword.mockResolvedValue(true);

      const upperCaseProfileId = PROFILE_ID.toUpperCase();

      const result = await authenticateChild(
        upperCaseProfileId,
        '123456',
        limiter,
        IP
      );

      expect(limiter.consume).toHaveBeenCalledWith(PROFILE_ID, IP);
      expect(ChildProfile.findOne).toHaveBeenCalledWith({
        _id: PROFILE_ID,
        familyId: FAMILY_ID,
        active: true
      });
      expect(limiter.refund).toHaveBeenCalledTimes(1);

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
      mockAuthProfile(createProfile());

      await expect(
        authenticateChild(PROFILE_ID, '123456', limiter, IP)
      ).rejects.toThrow('MongoDB unavailable');
    });
  });

  describe('getChildProfilesForFamily', () => {
    test('normaliza el código y devuelve solo el DTO público de perfiles activos', async () => {
      Family.findOne.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({ _id: FAMILY_ID })
        })
      });
      ChildProfile.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue([{
              _id: PROFILE_ID,
              nickname: 'Pipo',
              avatarId: 'zorro',
              pinHash: 'secret'
            }])
          })
        })
      });

      await expect(getChildProfilesForFamily('ab23cd45')).resolves.toEqual({
        familyId: FAMILY_ID,
        profiles: [{
          id: PROFILE_ID,
          nickname: 'Pipo',
          avatarId: 'zorro'
        }]
      });

      expect(Family.findOne).toHaveBeenCalledWith({
        familyCode: 'AB23CD45',
        $or: [
          { active: { $exists: false } },
          { active: true }
        ]
      });
      expect(ChildProfile.find).toHaveBeenCalledWith({
        familyId: FAMILY_ID,
        active: true
      });
    });

    test('rechaza códigos inválidos antes de consultar MongoDB', async () => {
      await expect(getChildProfilesForFamily('ABC')).rejects.toMatchObject({
        code: 'INVALID_INPUT'
      });
      expect(Family.findOne).not.toHaveBeenCalled();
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
          returnDocument: 'after',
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
