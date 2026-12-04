jest.mock('../src/modules/profiles/child-profile.model', () => ({
  find: jest.fn(),
  findOne: jest.fn(),
  exists: jest.fn(),
  create: jest.fn(),
  findOneAndUpdate: jest.fn()
}));

jest.mock('../src/modules/auth/guardian.model', () => ({
  findById: jest.fn()
}));

jest.mock('../src/modules/auth/password.service', () => ({
  hashPassword: jest.fn()
}));

const ChildProfile = require('../src/modules/profiles/child-profile.model');
const Guardian = require('../src/modules/auth/guardian.model');
const { hashPassword } = require('../src/modules/auth/password.service');
const {
  listChildProfiles,
  createChildProfile,
  updateChildProfile,
  getChildPersonalization,
  updateChildPersonalization,
  resetChildProfilePin,
  deleteChildProfile
} = require('../src/modules/profiles/child-profile.service');

const PROFILE_ID = '507f1f77bcf86cd799439011';

function createRateLimiter(overrides = {}) {
  return {
    consume: jest.fn().mockResolvedValue({
      allowed: true,
      reservation: { operation: 'create', key: 'reserved-key' }
    }),
    refund: jest.fn().mockResolvedValue(undefined),
    ...overrides
  };
}

function mockGuardian(familyId = 'family-1') {
  Guardian.findById.mockReturnValue({
    select: jest.fn().mockResolvedValue(familyId ? { familyId } : null)
  });
}

function mockExistingProfile(profile = { _id: PROFILE_ID, profileVersion: 0 }) {
  ChildProfile.findOne.mockReturnValue({
    select: jest.fn().mockReturnValue({
      lean: jest.fn().mockResolvedValue(profile)
    })
  });
}

function mockProfileUpdate(profile) {
  ChildProfile.findOneAndUpdate.mockReturnValue({
    select: jest.fn().mockReturnValue({
      lean: jest.fn().mockResolvedValue(profile)
    })
  });
}

describe('servicio de perfiles infantiles', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGuardian();
    ChildProfile.exists.mockResolvedValue(true);
    hashPassword.mockResolvedValue('hashed-pin');
  });

  test('lista solo perfiles activos de la familia del Guardián', async () => {
    const profiles = [{
      _id: PROFILE_ID,
      nickname: 'Pipo',
      avatarId: 'zorro',
      mustChangePin: true
    }];
    const query = {
      select: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue(profiles)
    };
    ChildProfile.find.mockReturnValue(query);

    await expect(listChildProfiles('guardian-1')).resolves.toEqual([{
      id: PROFILE_ID,
      nickname: 'Pipo',
      avatarId: 'zorro',
      mustChangePin: true
    }]);

    expect(ChildProfile.find).toHaveBeenCalledWith({
      familyId: 'family-1',
      active: true
    });
  });

  test('crea el PIN como hash y normaliza el apodo único por familia', async () => {
    const rateLimiter = createRateLimiter();
    ChildProfile.create.mockResolvedValue({
      _id: PROFILE_ID,
      nickname: 'Luna',
      avatarId: 'zorro',
      mustChangePin: true
    });

    await expect(createChildProfile('guardian-1', {
      nickname: ' Luna ',
      avatarId: 'zorro',
      temporaryPin: '123456',
      confirmationPin: '123456'
    }, rateLimiter)).resolves.toEqual({
      id: PROFILE_ID,
      nickname: 'Luna',
      avatarId: 'zorro',
      mustChangePin: true
    });

    expect(rateLimiter.consume).toHaveBeenCalledWith('create', 'guardian-1');
    expect(ChildProfile.create).toHaveBeenCalledWith(expect.objectContaining({
      familyId: 'family-1',
      nickname: 'Luna',
      nicknameNormalized: 'luna',
      active: true,
      pinVersion: 1,
      pinHash: 'hashed-pin',
      mustChangePin: true,
      temporaryPinExpiresAt: expect.any(Date)
    }));
    expect(JSON.stringify(ChildProfile.create.mock.calls[0][0]))
      .not.toContain('123456');
  });

  test.each([null, 'A', 'a'.repeat(21), '  '])(
    'rechaza un apodo inválido al crear un perfil: %p',
    async (nickname) => {
      await expect(createChildProfile('guardian-1', {
        nickname,
        avatarId: 'zorro',
        temporaryPin: '123456',
        confirmationPin: '123456'
      })).rejects.toMatchObject({ code: 'INVALID_NICKNAME' });
      expect(ChildProfile.create).not.toHaveBeenCalled();
    }
  );

  test('rechaza avatar y confirmación de PIN inválidos antes de consumir cuota', async () => {
    const rateLimiter = createRateLimiter();
    const basePayload = {
      nickname: 'Luna',
      avatarId: 'zorro',
      temporaryPin: '123456',
      confirmationPin: '123456'
    };

    await expect(createChildProfile('guardian-1', {
      ...basePayload,
      avatarId: 'dragon'
    }, rateLimiter)).rejects.toMatchObject({ code: 'INVALID_AVATAR' });
    await expect(createChildProfile('guardian-1', {
      ...basePayload,
      confirmationPin: '654321'
    }, rateLimiter)).rejects.toMatchObject({ code: 'TEMPORARY_PIN_MISMATCH' });

    expect(rateLimiter.consume).not.toHaveBeenCalled();
    expect(ChildProfile.create).not.toHaveBeenCalled();
  });

  test('no compara ni rechaza PIN temporales iguales en otros perfiles', async () => {
    ChildProfile.create.mockResolvedValue({
      _id: PROFILE_ID,
      nickname: 'Luna',
      avatarId: 'gato',
      mustChangePin: true
    });

    await expect(createChildProfile('guardian-1', {
      nickname: 'Luna',
      avatarId: 'gato',
      temporaryPin: '123456',
      confirmationPin: '123456'
    })).resolves.toMatchObject({ id: PROFILE_ID });

    expect(ChildProfile.find).not.toHaveBeenCalled();
  });

  test('mapea la colisión del índice a un conflicto de apodo', async () => {
    ChildProfile.create.mockRejectedValue(Object.assign(
      new Error('duplicate key uniq_active_family_nickname_normalized'),
      { code: 11000, keyPattern: { familyId: 1, nicknameNormalized: 1 } }
    ));

    await expect(createChildProfile('guardian-1', {
      nickname: 'Luna',
      avatarId: 'zorro',
      temporaryPin: '123456',
      confirmationPin: '123456'
    })).rejects.toMatchObject({ code: 'NICKNAME_ALREADY_EXISTS' });
  });

  test('devuelve 429 antes de guardar cuando se alcanzó el límite', async () => {
    const rateLimiter = createRateLimiter({
      consume: jest.fn().mockResolvedValue({
        allowed: false,
        retryAfter: 900
      })
    });

    await expect(createChildProfile('guardian-1', {
      nickname: 'Luna',
      avatarId: 'zorro',
      temporaryPin: '123456',
      confirmationPin: '123456'
    }, rateLimiter)).rejects.toMatchObject({
      code: 'TOO_MANY_REQUESTS',
      retryAfter: 900
    });

    expect(ChildProfile.create).not.toHaveBeenCalled();
  });

  test('falla con 503 si no se puede consultar el almacén del límite', async () => {
    const rateLimiter = createRateLimiter({
      consume: jest.fn().mockRejectedValue(new Error('Mongo unavailable'))
    });

    await expect(createChildProfile('guardian-1', {
      nickname: 'Luna',
      avatarId: 'zorro',
      temporaryPin: '123456',
      confirmationPin: '123456'
    }, rateLimiter)).rejects.toMatchObject({
      code: 'PROFILE_RATE_LIMIT_UNAVAILABLE'
    });

    expect(hashPassword).not.toHaveBeenCalled();
    expect(ChildProfile.create).not.toHaveBeenCalled();
  });

  test('devuelve el cupo si falla la persistencia del perfil', async () => {
    const rateLimiter = createRateLimiter();
    ChildProfile.create.mockRejectedValue(new Error('Mongo unavailable'));

    await expect(createChildProfile('guardian-1', {
      nickname: 'Luna',
      avatarId: 'zorro',
      temporaryPin: '123456',
      confirmationPin: '123456'
    }, rateLimiter)).rejects.toMatchObject({
      code: 'PROFILE_STORAGE_UNAVAILABLE'
    });

    expect(rateLimiter.refund).toHaveBeenCalledWith({
      operation: 'create',
      key: 'reserved-key'
    });
  });

  test('notifica si falla la devolución de cuota tras un error de persistencia', async () => {
    const rateLimiter = createRateLimiter({
      refund: jest.fn().mockRejectedValue(new Error('PIN=123456 pinHash=HASH_FICTICIO'))
    });
    const logError = jest.spyOn(console, 'error').mockImplementation(() => {});
    ChildProfile.create.mockRejectedValue(new Error('Mongo unavailable'));

    try {
      await expect(createChildProfile('guardian-1', {
        nickname: 'Luna',
        avatarId: 'zorro',
        temporaryPin: '123456',
        confirmationPin: '123456'
      }, rateLimiter)).rejects.toMatchObject({
        code: 'PROFILE_RATE_LIMIT_UNAVAILABLE'
      });
      expect(logError).toHaveBeenCalledTimes(1);
      expect(logError).toHaveBeenCalledWith('PROFILE_RATE_LIMIT_REFUND_FAILED');
      expect(JSON.stringify(logError.mock.calls)).not.toContain('123456');
      expect(JSON.stringify(logError.mock.calls)).not.toContain('HASH_FICTICIO');
    } finally {
      logError.mockRestore();
    }
  });

  test('actualiza apodo y avatar sin aceptar el restablecimiento del PIN por PATCH', async () => {
    mockExistingProfile();
    mockProfileUpdate({
      _id: PROFILE_ID,
      nickname: 'Luna Nueva',
      avatarId: 'gato',
      mustChangePin: false
    });

    await expect(updateChildProfile('guardian-1', PROFILE_ID, {
      nickname: ' Luna Nueva ',
      avatarId: 'gato'
    })).resolves.toEqual({
      id: PROFILE_ID,
      nickname: 'Luna Nueva',
      avatarId: 'gato',
      mustChangePin: false
    });

    expect(ChildProfile.findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: PROFILE_ID,
        familyId: 'family-1',
        active: true,
        profileVersion: 0
      },
      {
        $set: {
          nickname: 'Luna Nueva',
          nicknameNormalized: 'luna nueva',
          avatarId: 'gato'
        },
        $inc: { profileVersion: 1 }
      },
      { new: true, runValidators: true }
    );
    expect(hashPassword).not.toHaveBeenCalled();
  });

  test('bloquea el cambio de avatar adulto si no puede validar el accesorio equipado', async () => {
    mockExistingProfile({
      _id: PROFILE_ID,
      profileVersion: 0,
      avatarId: 'zorro',
      equippedAccessoryId: 'sombrero_estrella'
    });

    await expect(updateChildProfile('guardian-1', PROFILE_ID, {
      avatarId: 'gato'
    })).rejects.toMatchObject({ code: 'ACCESSORY_CATALOG_UNAVAILABLE' });
    expect(ChildProfile.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('lee la personalización y aplica los valores predeterminados a perfiles existentes', async () => {
    mockExistingProfile({
      _id: PROFILE_ID,
      nickname: 'Pipo',
      avatarId: 'zorro'
    });

    await expect(getChildPersonalization(PROFILE_ID)).resolves.toEqual({
      id: PROFILE_ID,
      nickname: 'Pipo',
      avatarId: 'zorro',
      scale: 1,
      equippedAccessoryId: null,
      equippedAccessoryPosition: { x: 50, y: 25 }
    });
    expect(ChildProfile.findOne).toHaveBeenCalledWith({
      _id: PROFILE_ID,
      active: true
    });
  });

  test('actualiza campos de personalización de forma parcial usando la versión del perfil', async () => {
    mockExistingProfile({
      _id: PROFILE_ID,
      profileVersion: 4,
      avatarId: 'zorro',
      equippedAccessoryId: null
    });
    mockProfileUpdate({
      _id: PROFILE_ID,
      nickname: 'Luna Nueva',
      avatarId: 'gato',
      scale: 1.2,
      equippedAccessoryId: null,
      equippedAccessoryPosition: { x: 50, y: 25 }
    });

    await expect(updateChildPersonalization(PROFILE_ID, {
      nickname: ' Luna Nueva ',
      avatarId: 'gato',
      scale: 1.2
    })).resolves.toEqual({
      id: PROFILE_ID,
      nickname: 'Luna Nueva',
      avatarId: 'gato',
      scale: 1.2,
      equippedAccessoryId: null,
      equippedAccessoryPosition: { x: 50, y: 25 }
    });

    expect(ChildProfile.findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: PROFILE_ID,
        active: true,
        profileVersion: 4
      },
      {
        $set: {
          nickname: 'Luna Nueva',
          nicknameNormalized: 'luna nueva',
          avatarId: 'gato',
          scale: 1.2
        },
        $inc: { profileVersion: 1 }
      },
      { new: true, runValidators: true }
    );
  });

  test.each([
    ['body vacío', {}],
    ['perfil elegido por el cliente', { profileId: PROFILE_ID }],
    ['apodo corto', { nickname: 'A' }],
    ['avatar desconocido', { avatarId: 'dragon' }],
    ['escala no permitida', { scale: 1.1 }],
    ['accesorio con tipo inválido', { equippedAccessoryId: 123 }],
    ['accesorio con formato inválido', { equippedAccessoryId: 'sombrero estrella' }],
    ['posición de accesorio incompleta', { equippedAccessoryPosition: { x: 55 } }],
    ['posición de accesorio fuera de límites', { equippedAccessoryPosition: { x: 100, y: 25 } }],
    ['posición de accesorio con tipo inválido', { equippedAccessoryPosition: { x: '55', y: 25 } }]
  ])('rechaza %s sin consultar ni cambiar perfiles', async (_label, input) => {
    await expect(updateChildPersonalization(PROFILE_ID, input))
      .rejects.toMatchObject({ code: 'INVALID_INPUT' });

    expect(ChildProfile.findOne).not.toHaveBeenCalled();
    expect(ChildProfile.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('guarda y devuelve la posición elegida para el accesorio', async () => {
    mockExistingProfile({
      _id: PROFILE_ID,
      profileVersion: 4,
      avatarId: 'zorro',
      equippedAccessoryId: null
    });
    mockProfileUpdate({
      _id: PROFILE_ID,
      nickname: 'Pipo',
      avatarId: 'zorro',
      scale: 1,
      equippedAccessoryId: null,
      equippedAccessoryPosition: { x: 63.5, y: 41 }
    });

    await expect(updateChildPersonalization(PROFILE_ID, {
      equippedAccessoryPosition: { x: 63.5, y: 41 }
    })).resolves.toMatchObject({
      equippedAccessoryId: null,
      equippedAccessoryPosition: { x: 63.5, y: 41 }
    });
    expect(ChildProfile.findOneAndUpdate.mock.calls[0][1].$set)
      .toEqual({ equippedAccessoryPosition: { x: 63.5, y: 41 } });
  });

  test('convierte una colisión de apodo concurrente en NICKNAME_ALREADY_EXISTS', async () => {
    mockExistingProfile({
      _id: PROFILE_ID,
      profileVersion: 0,
      avatarId: 'zorro',
      equippedAccessoryId: null
    });
    ChildProfile.findOneAndUpdate.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockRejectedValue(Object.assign(
          new Error('duplicate key uniq_active_family_nickname_normalized'),
          { code: 11000, keyPattern: { nicknameNormalized: 1 } }
        ))
      })
    });

    await expect(updateChildPersonalization(PROFILE_ID, {
      nickname: 'Otra'
    })).rejects.toMatchObject({ code: 'NICKNAME_ALREADY_EXISTS' });
  });

  test('conserva el accesorio confirmado cuando el PATCH omite ese campo', async () => {
    mockExistingProfile({
      _id: PROFILE_ID,
      profileVersion: 3,
      avatarId: 'zorro',
      equippedAccessoryId: 'sombrero_estrella'
    });
    mockProfileUpdate({
      _id: PROFILE_ID,
      nickname: 'Pipo Nuevo',
      avatarId: 'zorro',
      scale: 1.2,
      equippedAccessoryId: 'sombrero_estrella'
    });

    await expect(updateChildPersonalization(PROFILE_ID, {
      nickname: 'Pipo Nuevo',
      scale: 1.2
    })).resolves.toMatchObject({
      equippedAccessoryId: 'sombrero_estrella'
    });
    expect(ChildProfile.findOneAndUpdate.mock.calls[0][1].$set)
      .toEqual({ nickname: 'Pipo Nuevo', nicknameNormalized: 'pipo nuevo', scale: 1.2 });
  });

  test('rechaza una actualización simultánea cuando cambió la versión del perfil', async () => {
    mockExistingProfile({
      _id: PROFILE_ID,
      profileVersion: 3,
      avatarId: 'zorro',
      equippedAccessoryId: null
    });
    ChildProfile.findOneAndUpdate.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue(null)
      })
    });
    ChildProfile.exists.mockResolvedValue(true);

    await expect(updateChildPersonalization(PROFILE_ID, {
      scale: 1.2
    })).rejects.toMatchObject({ code: 'PROFILE_UPDATE_CONFLICT' });
  });

  test('permite desequipar explícitamente y rechaza equipar sin el catálogo CIB-39', async () => {
    mockExistingProfile({
      _id: PROFILE_ID,
      profileVersion: 0,
      avatarId: 'zorro',
      equippedAccessoryId: null
    });
    await expect(updateChildPersonalization(PROFILE_ID, {
      equippedAccessoryId: 'sombrero_estrella'
    })).rejects.toMatchObject({ code: 'ACCESSORY_CATALOG_UNAVAILABLE' });
    expect(ChildProfile.findOne).toHaveBeenCalledWith({
      _id: PROFILE_ID,
      active: true
    });

    mockExistingProfile({
      _id: PROFILE_ID,
      profileVersion: 0,
      avatarId: 'zorro',
      equippedAccessoryId: 'sombrero_estrella'
    });
    mockProfileUpdate({
      _id: PROFILE_ID,
      nickname: 'Pipo',
      avatarId: 'gato',
      scale: 1,
      equippedAccessoryId: null
    });

    await expect(updateChildPersonalization(PROFILE_ID, {
      avatarId: 'gato',
      equippedAccessoryId: null
    })).resolves.toMatchObject({
      avatarId: 'gato',
      equippedAccessoryId: null
    });
  });

  test('no cambia de avatar mientras haya un accesorio y falte el catálogo de compatibilidad', async () => {
    mockExistingProfile({
      _id: PROFILE_ID,
      profileVersion: 0,
      avatarId: 'zorro',
      equippedAccessoryId: 'sombrero_estrella'
    });

    await expect(updateChildPersonalization(PROFILE_ID, {
      avatarId: 'gato'
    })).rejects.toMatchObject({ code: 'ACCESSORY_CATALOG_UNAVAILABLE' });
    expect(ChildProfile.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('ignora campos de PIN enviados por PATCH en vez de renovar credenciales', async () => {
    mockExistingProfile();

    await expect(updateChildProfile('guardian-1', PROFILE_ID, {
      temporaryPin: '654321',
      confirmationPin: '654321'
    })).rejects.toMatchObject({ code: 'NO_PROFILE_CHANGES' });

    expect(hashPassword).not.toHaveBeenCalled();
    expect(ChildProfile.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('detecta el conflicto de una edición concurrente', async () => {
    mockExistingProfile();
    ChildProfile.findOneAndUpdate.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue(null)
      })
    });
    ChildProfile.exists.mockResolvedValue(true);

    await expect(updateChildProfile('guardian-1', PROFILE_ID, {
      nickname: 'Luna nueva'
    })).rejects.toMatchObject({ code: 'PROFILE_UPDATE_CONFLICT' });
  });

  test('renueva el PIN por la operación dedicada e incrementa pinVersion', async () => {
    mockExistingProfile();
    const rateLimiter = createRateLimiter({
      consume: jest.fn().mockResolvedValue({
        allowed: true,
        reservation: { operation: 'reset', key: 'profile-key' }
      })
    });
    mockProfileUpdate({
      _id: PROFILE_ID,
      nickname: 'Pipo',
      avatarId: 'zorro',
      mustChangePin: true
    });

    await expect(resetChildProfilePin('guardian-1', PROFILE_ID, {
      temporaryPin: '654321',
      confirmationPin: '654321'
    }, rateLimiter)).resolves.toEqual({
      id: PROFILE_ID,
      nickname: 'Pipo',
      avatarId: 'zorro',
      mustChangePin: true
    });

    expect(rateLimiter.consume).toHaveBeenCalledWith('reset', PROFILE_ID);
    expect(hashPassword).toHaveBeenCalledWith('654321');
    expect(ChildProfile.findOneAndUpdate.mock.calls[0][0]).toMatchObject({
      _id: PROFILE_ID,
      familyId: 'family-1',
      active: true,
      profileVersion: 0
    });
    expect(ChildProfile.findOneAndUpdate.mock.calls[0][1]).toEqual({
      $set: {
        pinHash: 'hashed-pin',
        mustChangePin: true,
        temporaryPinExpiresAt: expect.any(Date)
      },
      $inc: { profileVersion: 1, pinVersion: 1 }
    });
  });

  test('rechaza una renovación simultánea si cambió el perfil', async () => {
    mockExistingProfile();
    ChildProfile.findOneAndUpdate.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue(null)
      })
    });
    ChildProfile.exists.mockResolvedValue(true);

    await expect(resetChildProfilePin('guardian-1', PROFILE_ID, {
      temporaryPin: '654321',
      confirmationPin: '654321'
    })).rejects.toMatchObject({ code: 'PROFILE_UPDATE_CONFLICT' });
  });

  test('no consume el límite cuando el perfil no pertenece a la familia', async () => {
    mockExistingProfile(null);
    const rateLimiter = createRateLimiter({
      consume: jest.fn().mockResolvedValue({
        allowed: true,
        reservation: { operation: 'reset', key: 'reserved-key' }
      })
    });

    await expect(resetChildProfilePin('guardian-1', PROFILE_ID, {
      temporaryPin: '654321',
      confirmationPin: '654321'
    }, rateLimiter)).rejects.toMatchObject({ code: 'PROFILE_NOT_FOUND' });

    expect(ChildProfile.findOne).toHaveBeenCalledWith({
      _id: PROFILE_ID,
      familyId: 'family-1',
      active: true
    });
    expect(rateLimiter.consume).not.toHaveBeenCalled();
    expect(ChildProfile.findOneAndUpdate).not.toHaveBeenCalled();
    expect(rateLimiter.refund).not.toHaveBeenCalled();
  });

  test('devuelve 429 antes de modificar el perfil', async () => {
    mockExistingProfile();
    const rateLimiter = createRateLimiter({
      consume: jest.fn().mockResolvedValue({
        allowed: false,
        retryAfter: 120
      })
    });

    await expect(resetChildProfilePin('guardian-1', PROFILE_ID, {
      temporaryPin: '654321',
      confirmationPin: '654321'
    }, rateLimiter)).rejects.toMatchObject({
      code: 'TOO_MANY_REQUESTS',
      retryAfter: 120
    });

    expect(ChildProfile.findOne).toHaveBeenCalledWith({
      _id: PROFILE_ID,
      familyId: 'family-1',
      active: true
    });
  });

  test('da de baja sin borrar datos y revoca las sesiones por versión', async () => {
    ChildProfile.findOneAndUpdate.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: PROFILE_ID })
      })
    });

    await expect(deleteChildProfile('guardian-1', PROFILE_ID))
      .resolves.toEqual({ id: PROFILE_ID });

    expect(ChildProfile.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: PROFILE_ID, familyId: 'family-1', active: true },
      {
        $set: { active: false },
        $unset: { temporaryPinExpiresAt: 1 },
        $inc: { pinVersion: 1, profileVersion: 1 }
      },
      { new: true }
    );
  });

  test('devuelve 404 si el perfil ya estaba dado de baja', async () => {
    ChildProfile.findOneAndUpdate.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue(null)
      })
    });

    await expect(deleteChildProfile('guardian-1', PROFILE_ID))
      .rejects.toMatchObject({ code: 'PROFILE_NOT_FOUND' });
  });

  test('rechaza apodos duplicados al actualizar el perfil', async () => {
    mockExistingProfile();
    const duplicateError = Object.assign(
      new Error('duplicate key uniq_active_family_nickname_normalized'),
      { code: 11000, keyPattern: { nicknameNormalized: 1 } }
    );
    ChildProfile.findOneAndUpdate.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockRejectedValue(duplicateError)
      })
    });

    await expect(updateChildProfile('guardian-1', PROFILE_ID, {
      nickname: 'Otra'
    })).rejects.toMatchObject({ code: 'NICKNAME_ALREADY_EXISTS' });
  });
});
