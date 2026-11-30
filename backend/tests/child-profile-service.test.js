
jest.mock('../src/modules/profiles/child-profile.model', () => ({
  find: jest.fn(),
  findOne: jest.fn(),
  exists: jest.fn(),
  updateMany: jest.fn(),
  create: jest.fn(),
  findOneAndUpdate: jest.fn(),
  findOneAndDelete: jest.fn()
}));

jest.mock('../src/modules/auth/guardian.model', () => ({
  findById: jest.fn()
}));

jest.mock('../src/modules/auth/password.service', () => ({
  hashPassword: jest.fn(),
  verifyPassword: jest.fn()
}));

const ChildProfile = require('../src/modules/profiles/child-profile.model');
const Guardian = require('../src/modules/auth/guardian.model');
const {
  hashPassword,
  verifyPassword
} = require('../src/modules/auth/password.service');

const {
  listChildProfiles,
  createChildProfile,
  updateChildProfile,
  deleteChildProfile
} = require('../src/modules/profiles/child-profile.service');

describe('servicio de perfiles infantiles', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.CHILD_TEMPORARY_PIN_HMAC_SECRET ||= 'test-child-temporary-pin-secret-32-bytes-min';
    ChildProfile.updateMany.mockResolvedValue({ modifiedCount: 0 });
    ChildProfile.findOne.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          _id: '507f1f77bcf86cd799439011',
          profileVersion: 0
        })
      })
    });
    ChildProfile.exists.mockResolvedValue(true);
    ChildProfile.find.mockReturnValue({
      select: jest.fn().mockResolvedValue([])
    });
  });

  function mockGuardian(familyId = 'family-1') {
    Guardian.findById.mockReturnValue({
      select: jest.fn().mockResolvedValue(
        familyId ? { familyId } : null
      )
    });
  }

  test('lista únicamente los perfiles de la familia del Guardián', async () => {
    mockGuardian();

    const profiles = [{ _id: 'profile-1', nickname: 'Pipo' }];
    const query = {
      select: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue(profiles)
    };

    ChildProfile.find.mockReturnValue(query);

    await expect(listChildProfiles('guardian-1')).resolves.toEqual(profiles);

    expect(ChildProfile.find).toHaveBeenCalledWith({
      familyId: 'family-1'
    });
    expect(query.select).toHaveBeenCalledWith(
      '_id nickname avatarId mustChangePin createdAt updatedAt'
    );
  });

  test('crea un perfil y almacena el hash del PIN temporal', async () => {
    mockGuardian();
    hashPassword.mockResolvedValue('scrypt$1$salt$hash');

    ChildProfile.create.mockResolvedValue({
      _id: 'profile-1',
      nickname: 'Pipo',
      avatarId: 'pinguino',
      mustChangePin: true
    });

    const result = await createChildProfile('guardian-1', {
      nickname: ' Pipo ',
      avatarId: 'pinguino',
      temporaryPin: '123456',
      confirmationPin: '123456'
    });

    expect(hashPassword).toHaveBeenCalledWith('123456');
    expect(ChildProfile.create).toHaveBeenCalledWith(expect.objectContaining({
      familyId: 'family-1',
      nickname: 'Pipo',
      avatarId: 'pinguino',
      pinHash: 'scrypt$1$salt$hash',
      mustChangePin: true,
      temporaryPinExpiresAt: expect.any(Date),
      temporaryPinFingerprint: expect.any(String),
      authVersion: 0,
      profileVersion: 0
    }));
    expect(result).toEqual({
      id: 'profile-1',
      nickname: 'Pipo',
      avatarId: 'pinguino',
      mustChangePin: true
    });
    expect(JSON.stringify(result)).not.toContain('123456');
    expect(JSON.stringify(result)).not.toContain('scrypt');
  });

  test('rechaza un PIN que ya pertenece a un perfil de la misma familia', async () => {
    mockGuardian();
    const query = {
      select: jest.fn().mockResolvedValue([{ pinHash: 'hash-existente' }])
    };
    ChildProfile.find.mockReturnValue(query);
    verifyPassword.mockResolvedValue(true);

    await expect(createChildProfile('guardian-1', {
      nickname: 'Luna',
      avatarId: 'zorro',
      temporaryPin: '123456',
      confirmationPin: '123456'
    })).rejects.toMatchObject({
      code: 'DUPLICATE_TEMPORARY_PIN'
    });

    expect(ChildProfile.find).toHaveBeenCalledWith({
      familyId: 'family-1',
      mustChangePin: true,
      temporaryPinExpiresAt: { $gt: expect.any(Date) }
    });
    expect(query.select).toHaveBeenCalledWith('+pinHash');
    expect(verifyPassword).toHaveBeenCalledWith('123456', 'hash-existente');
    expect(hashPassword).not.toHaveBeenCalled();
    expect(ChildProfile.create).not.toHaveBeenCalled();
  });

  test('no compara PIN temporales con PIN definitivos de la familia', async () => {
    mockGuardian();
    const query = {
      select: jest.fn().mockResolvedValue([])
    };
    ChildProfile.find.mockReturnValue(query);
    hashPassword.mockResolvedValue('hash-temporal-nuevo');
    ChildProfile.create.mockResolvedValue({
      _id: 'profile-2',
      nickname: 'Luna',
      avatarId: 'zorro',
      mustChangePin: true
    });

    await expect(createChildProfile('guardian-1', {
      nickname: 'Luna',
      avatarId: 'zorro',
      temporaryPin: '654321',
      confirmationPin: '654321'
    })).resolves.toMatchObject({ id: 'profile-2' });

    expect(ChildProfile.find).toHaveBeenCalledWith({
      familyId: 'family-1',
      mustChangePin: true,
      temporaryPinExpiresAt: { $gt: expect.any(Date) }
    });
    expect(verifyPassword).not.toHaveBeenCalled();
  });

  test('permite crear un perfil si el PIN no coincide con los de su familia', async () => {
    mockGuardian();
    const query = {
      select: jest.fn().mockResolvedValue([{ pinHash: 'hash-existente' }])
    };
    ChildProfile.find.mockReturnValue(query);
    verifyPassword.mockResolvedValue(false);
    hashPassword.mockResolvedValue('hash-nuevo');
    ChildProfile.create.mockResolvedValue({
      _id: 'profile-2',
      nickname: 'Luna',
      avatarId: 'zorro',
      mustChangePin: true
    });

    await expect(createChildProfile('guardian-1', {
      nickname: 'Luna',
      avatarId: 'zorro',
      temporaryPin: '123456',
      confirmationPin: '123456'
    })).resolves.toMatchObject({ id: 'profile-2', nickname: 'Luna' });

    expect(verifyPassword).toHaveBeenCalledWith('123456', 'hash-existente');
    expect(hashPassword).toHaveBeenCalledWith('123456');
    expect(ChildProfile.create).toHaveBeenCalledWith(expect.objectContaining({
      familyId: 'family-1',
      pinHash: 'hash-nuevo'
    }));
  });

  test('no compara PIN con perfiles de otras familias', async () => {
    mockGuardian('family-1');
    const profilesFromOtherFamilies = [
      { familyId: 'family-2', pinHash: 'hash-de-otra-familia' }
    ];
    ChildProfile.find.mockImplementation((filter) => ({
      select: jest.fn().mockResolvedValue(
        profilesFromOtherFamilies.filter(
          (profile) => String(profile.familyId) === String(filter.familyId)
        )
      )
    }));
    verifyPassword.mockResolvedValue(true);
    hashPassword.mockResolvedValue('hash-nuevo');
    ChildProfile.create.mockResolvedValue({
      _id: 'profile-1',
      nickname: 'Pipo',
      avatarId: 'zorro',
      mustChangePin: true
    });

    await expect(createChildProfile('guardian-1', {
      nickname: 'Pipo',
      avatarId: 'zorro',
      temporaryPin: '123456',
      confirmationPin: '123456'
    })).resolves.toMatchObject({ id: 'profile-1' });

    expect(ChildProfile.find).toHaveBeenCalledWith({
      familyId: 'family-1',
      mustChangePin: true,
      temporaryPinExpiresAt: { $gt: expect.any(Date) }
    });
    expect(verifyPassword).not.toHaveBeenCalled();
    expect(ChildProfile.create).toHaveBeenCalled();
  });

  test('crea un perfil cuando la familia todavía no tiene perfiles', async () => {
    mockGuardian();
    hashPassword.mockResolvedValue('hash-nuevo');
    ChildProfile.create.mockResolvedValue({
      _id: 'profile-1',
      nickname: 'Pipo',
      avatarId: 'zorro',
      mustChangePin: true
    });

    await expect(createChildProfile('guardian-1', {
      nickname: 'Pipo',
      avatarId: 'zorro',
      temporaryPin: '123456',
      confirmationPin: '123456'
    })).resolves.toMatchObject({ id: 'profile-1' });

    expect(verifyPassword).not.toHaveBeenCalled();
    expect(hashPassword).toHaveBeenCalledWith('123456');
    expect(ChildProfile.create).toHaveBeenCalled();
  });

  test('la respuesta nunca expone el PIN ni su hash', async () => {
    mockGuardian();
    hashPassword.mockResolvedValue('scrypt$1$salt$hash');
    ChildProfile.create.mockResolvedValue({
      _id: 'profile-1',
      nickname: 'Pipo',
      avatarId: 'zorro',
      mustChangePin: true
    });

    const result = await createChildProfile('guardian-1', {
      nickname: 'Pipo',
      avatarId: 'zorro',
      temporaryPin: '123456',
      confirmationPin: '123456'
    });

    expect(hashPassword).toHaveBeenCalledWith('123456');
    expect(ChildProfile.create).toHaveBeenCalledWith(expect.objectContaining({
      pinHash: 'scrypt$1$salt$hash'
    }));
    expect(JSON.stringify(result)).not.toContain('123456');
    expect(JSON.stringify(result)).not.toContain('scrypt');
    expect(result).not.toHaveProperty('pinHash');
  });

  test.each([
    'zorro',
    'gato',
    'perro',
    'conejo',
    'pinguino',
    'buho',
    'mapache',
    'koala',
    'leon'
  ])('acepta el avatar oficial %s al crear un perfil', async (avatarId) => {
    mockGuardian();
    hashPassword.mockResolvedValue('hash-temporal');

    ChildProfile.create.mockResolvedValue({
      _id: 'profile-1',
      nickname: 'Pipo',
      avatarId,
      mustChangePin: true
    });

    await expect(createChildProfile('guardian-1', {
      nickname: 'Pipo',
      avatarId,
      temporaryPin: '123456',
      confirmationPin: '123456'
    })).resolves.toMatchObject({ avatarId });

    expect(ChildProfile.create).toHaveBeenCalledWith(
      expect.objectContaining({ avatarId })
    );
  });

  test.each(['dragon', 'avatar123', '', null, 123])(
    'rechaza un avatar inválido al crear un perfil: %p',
    async (avatarId) => {
      mockGuardian();

      await expect(createChildProfile('guardian-1', {
        nickname: 'Pipo',
        avatarId,
        temporaryPin: '123456',
        confirmationPin: '123456'
      })).rejects.toMatchObject({
        code: 'INVALID_AVATAR'
      });

      expect(hashPassword).not.toHaveBeenCalled();
      expect(ChildProfile.create).not.toHaveBeenCalled();
    }
  );

  test.each(['12345', '1234567', '12ab56', '', 123456])(
    'rechaza un PIN temporal inválido: %p',
    async (temporaryPin) => {
      mockGuardian();

      await expect(createChildProfile('guardian-1', {
        nickname: 'Pipo',
        avatarId: 'pinguino',
        temporaryPin,
        confirmationPin: '123456'
      })).rejects.toMatchObject({
        code: 'INVALID_TEMPORARY_PIN'
      });

      expect(hashPassword).not.toHaveBeenCalled();
      expect(ChildProfile.create).not.toHaveBeenCalled();
    }
  );

  test('rechaza cuando la confirmación del PIN temporal no coincide', async () => {
    mockGuardian();

    await expect(createChildProfile('guardian-1', {
      nickname: 'Pipo',
      avatarId: 'pinguino',
      temporaryPin: '123456',
      confirmationPin: '654321'
    })).rejects.toMatchObject({
      code: 'TEMPORARY_PIN_MISMATCH'
    });

    expect(hashPassword).not.toHaveBeenCalled();
    expect(ChildProfile.create).not.toHaveBeenCalled();
  });

  test('rechaza cuando no se envía la confirmación del PIN temporal', async () => {
    mockGuardian();

    await expect(createChildProfile('guardian-1', {
      nickname: 'Pipo',
      avatarId: 'pinguino',
      temporaryPin: '123456'
    })).rejects.toMatchObject({
      code: 'INVALID_TEMPORARY_PIN'
    });

    expect(hashPassword).not.toHaveBeenCalled();
    expect(ChildProfile.create).not.toHaveBeenCalled();
  });

  test('rechaza una confirmación del PIN temporal con formato inválido', async () => {
    mockGuardian();

    await expect(createChildProfile('guardian-1', {
      nickname: 'Pipo',
      avatarId: 'pinguino',
      temporaryPin: '123456',
      confirmationPin: '12345'
    })).rejects.toMatchObject({
      code: 'INVALID_TEMPORARY_PIN'
    });

    expect(hashPassword).not.toHaveBeenCalled();
    expect(ChildProfile.create).not.toHaveBeenCalled();
  });

  test('rechaza la creación si el Guardián no tiene familia', async () => {
    mockGuardian(null);

    await expect(createChildProfile('guardian-1', {
      nickname: 'Pipo',
      avatarId: 'pinguino',
      temporaryPin: '123456',
      confirmationPin: '123456'
    })).rejects.toMatchObject({
      code: 'FAMILY_NOT_FOUND'
    });

    expect(ChildProfile.create).not.toHaveBeenCalled();
  });

  test('actualiza un perfil perteneciente a la familia del Guardián', async () => {
    mockGuardian();

    const updatedProfile = {
      _id: '507f1f77bcf86cd799439011',
      nickname: 'Pipo nuevo',
      avatarId: 'gato',
      mustChangePin: true
    };

    const query = {
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue(updatedProfile)
    };

    ChildProfile.findOneAndUpdate.mockReturnValue(query);

    await expect(updateChildProfile('guardian-1', '507f1f77bcf86cd799439011', {
      nickname: 'Pipo nuevo',
      avatarId: 'gato'
    })).resolves.toEqual({
      id: '507f1f77bcf86cd799439011',
      nickname: 'Pipo nuevo',
      avatarId: 'gato',
      mustChangePin: true
    });

    expect(ChildProfile.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: '507f1f77bcf86cd799439011',
        familyId: 'family-1',
        profileVersion: 0
      }),
      {
        $set: { nickname: 'Pipo nuevo', avatarId: 'gato' },
        $inc: { profileVersion: 1 }
      },
      { new: true, runValidators: true }
    );
  });

  test('restablece el PIN con hash, nueva expiración y nueva versión de sesión', async () => {
    mockGuardian();
    const profileId = '507f1f77bcf86cd799439011';
    const profileExists = jest.fn().mockResolvedValue({ _id: profileId });
    ChildProfile.findOne.mockReturnValue({
      select: jest.fn().mockReturnValue({ lean: profileExists })
    });
    ChildProfile.find.mockReturnValue({
      select: jest.fn().mockResolvedValue([])
    });
    hashPassword.mockResolvedValue('hashed-reset-pin');

    const updatedProfile = {
      _id: profileId,
      nickname: 'Pipo',
      avatarId: 'zorro',
      mustChangePin: true
    };
    const lean = jest.fn().mockResolvedValue(updatedProfile);
    const select = jest.fn().mockReturnValue({ lean });
    ChildProfile.findOneAndUpdate.mockReturnValue({ select });

    const now = Date.now();
    await expect(updateChildProfile('guardian-1', profileId, {
      nickname: 'Pipo',
      avatarId: 'zorro',
      temporaryPin: '654321',
      confirmationPin: '654321'
    })).resolves.toEqual({
      id: profileId,
      nickname: 'Pipo',
      avatarId: 'zorro',
      mustChangePin: true
    });

    expect(ChildProfile.findOne).toHaveBeenCalledWith({
      _id: profileId,
      familyId: 'family-1'
    });
    expect(ChildProfile.findOne.mock.results[0].value.select)
      .toHaveBeenCalledWith('_id profileVersion');
    expect(ChildProfile.find).toHaveBeenCalledWith({
      familyId: 'family-1',
      mustChangePin: true,
      temporaryPinExpiresAt: { $gt: expect.any(Date) },
      _id: { $ne: profileId }
    });
    expect(hashPassword).toHaveBeenCalledWith('654321');

    const [filter, update] = ChildProfile.findOneAndUpdate.mock.calls[0];
    expect(filter).toEqual({
      _id: profileId,
      familyId: 'family-1',
      $or: [{ profileVersion: 0 }, { profileVersion: { $exists: false } }]
    });
    expect(update.$set).toEqual(expect.objectContaining({
      nickname: 'Pipo',
      avatarId: 'zorro',
      pinHash: 'hashed-reset-pin',
      mustChangePin: true,
      temporaryPinExpiresAt: expect.any(Date)
    }));
    expect(update.$set.temporaryPinExpiresAt.getTime()).toBeGreaterThanOrEqual(
      now + 24 * 60 * 60 * 1000
    );
    expect(update.$set.temporaryPinExpiresAt.getTime()).toBeLessThanOrEqual(
      now + 24 * 60 * 60 * 1000 + 100
    );
    expect(update.$inc).toEqual({ authVersion: 1, profileVersion: 1 });
    expect(JSON.stringify(await Promise.resolve(updatedProfile))).not.toContain('hashed-reset-pin');
  });

  test('devuelve conflicto cuando el perfil cambió entre lectura y actualización', async () => {
    mockGuardian();
    ChildProfile.findOneAndUpdate.mockReturnValue({
      select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) })
    });
    ChildProfile.exists.mockResolvedValue(true);

    await expect(updateChildProfile(
      'guardian-1',
      '507f1f77bcf86cd799439011',
      { nickname: 'Nombre concurrente' }
    )).rejects.toMatchObject({ code: 'PROFILE_UPDATE_CONFLICT' });

    expect(ChildProfile.findOneAndUpdate.mock.calls[0][0]).toMatchObject({
      familyId: 'family-1',
      profileVersion: 0
    });
  });

  test('no restablece un PIN en un perfil de otra familia', async () => {
    mockGuardian('family-1');
    const profileId = '507f1f77bcf86cd799439012';
    ChildProfile.findOne.mockReturnValue({
      select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) })
    });

    await expect(updateChildProfile('guardian-1', profileId, {
      temporaryPin: '654321',
      confirmationPin: '654321'
    })).rejects.toMatchObject({ code: 'PROFILE_NOT_FOUND' });

    expect(ChildProfile.find).not.toHaveBeenCalled();
    expect(hashPassword).not.toHaveBeenCalled();
    expect(ChildProfile.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('rechaza un PIN temporal duplicado al restablecerlo', async () => {
    mockGuardian();
    const profileId = '507f1f77bcf86cd799439011';
    ChildProfile.findOne.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: profileId })
      })
    });
    ChildProfile.find.mockReturnValue({
      select: jest.fn().mockResolvedValue([{ pinHash: 'other-temporary-hash' }])
    });
    verifyPassword.mockResolvedValue(true);

    await expect(updateChildProfile('guardian-1', profileId, {
      temporaryPin: '654321',
      confirmationPin: '654321'
    })).rejects.toMatchObject({ code: 'DUPLICATE_TEMPORARY_PIN' });

    expect(hashPassword).not.toHaveBeenCalled();
    expect(ChildProfile.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('rechaza un PIN temporal inválido al restablecerlo', async () => {
    mockGuardian();

    await expect(updateChildProfile(
      'guardian-1',
      '507f1f77bcf86cd799439011',
      { temporaryPin: '12345', confirmationPin: '12345' }
    )).rejects.toMatchObject({ code: 'INVALID_TEMPORARY_PIN' });

    expect(hashPassword).not.toHaveBeenCalled();
    expect(ChildProfile.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('rechaza un avatar inválido al editar un perfil', async () => {
    mockGuardian();

    await expect(updateChildProfile(
      'guardian-1',
      '507f1f77bcf86cd799439011',
      { avatarId: 'dragon' }
    )).rejects.toMatchObject({
      code: 'INVALID_AVATAR'
    });

    expect(ChildProfile.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('rechaza la edición de un perfil que no pertenece a la familia', async () => {
    mockGuardian();
    ChildProfile.findOne.mockReturnValue({
      select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) })
    });

    await expect(updateChildProfile('guardian-1', '507f1f77bcf86cd799439012', {
      nickname: 'Intento de acceso'
    })).rejects.toMatchObject({
      code: 'PROFILE_NOT_FOUND'
    });

    expect(ChildProfile.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('impide eliminar un perfil perteneciente a otra familia', async () => {
    mockGuardian('family-1');

    const profileId = '507f1f77bcf86cd799439013';
    const lean = jest.fn().mockResolvedValue(null);
    const select = jest.fn().mockReturnValue({ lean });

    ChildProfile.findOneAndDelete.mockReturnValue({ select });

    await expect(
      deleteChildProfile('guardian-1', profileId)
    ).rejects.toMatchObject({
      code: 'PROFILE_NOT_FOUND'
    });

    expect(ChildProfile.findOneAndDelete).toHaveBeenCalledTimes(1);
    expect(ChildProfile.findOneAndDelete).toHaveBeenCalledWith({
      _id: profileId,
      familyId: 'family-1'
    });
    expect(select).toHaveBeenCalledWith('_id');
    expect(lean).toHaveBeenCalledTimes(1);
  });
});
