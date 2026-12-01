jest.mock('rate-limiter-flexible', () => ({
  RateLimiterMongo: jest.fn(),
  RateLimiterRes: class RateLimiterRes extends Error {
    constructor(msBeforeNext) {
      super('Rate limit exceeded');
      this.msBeforeNext = msBeforeNext;
    }
  }
}));

const {
  RateLimiterMongo,
  RateLimiterRes
} = require('rate-limiter-flexible');
const mongoose = require('mongoose');

const {
  createChildPinRateLimiter,
  CHILD_PIN_POLICY,
  CHILD_PIN_IP_POLICY
} = require('../src/modules/profiles/child-auth-rate-limit');

const PROFILE_ID = new mongoose.Types.ObjectId().toHexString();
const SECOND_PROFILE_ID = new mongoose.Types.ObjectId().toHexString();

describe('limitador de intentos del PIN infantil', () => {
  let profileLimiterMock;
  let ipLimiterMock;

  beforeEach(() => {
    jest.clearAllMocks();

    profileLimiterMock = {
      consume: jest.fn(),
      delete: jest.fn(),
      createIndexes: jest.fn().mockResolvedValue(undefined)
    };

    ipLimiterMock = {
      consume: jest.fn(),
      delete: jest.fn(),
      createIndexes: jest.fn().mockResolvedValue(undefined)
    };

    RateLimiterMongo
      .mockImplementationOnce(() => profileLimiterMock)
      .mockImplementationOnce(() => ipLimiterMock);
  });

  test('configura cinco intentos por perfil en quince minutos', () => {
    expect(CHILD_PIN_POLICY).toEqual({
      points: 5,
      duration: 900,
      blockDuration: 900
    });
  });

  test('configura treinta intentos por IP en quince minutos', () => {
    expect(CHILD_PIN_IP_POLICY).toEqual({
      points: 30,
      duration: 900,
      blockDuration: 900
    });
  });

  test('crea dos limitadores usando MongoDB', () => {
    createChildPinRateLimiter({
      storeClient: {},
      dbName: 'ciberheroes',
      secret: 'test-secret-with-at-least-32-characters'
    });

    expect(RateLimiterMongo).toHaveBeenCalledTimes(2);

    expect(RateLimiterMongo).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        points: 5,
        duration: 900,
        blockDuration: 900,
        keyPrefix: 'child_pin_profile',
        dbName: 'ciberheroes',
        disableIndexesCreation: true
      })
    );

    expect(RateLimiterMongo).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        points: 30,
        duration: 900,
        blockDuration: 900,
        keyPrefix: 'child_pin_ip',
        dbName: 'ciberheroes',
        disableIndexesCreation: true
      })
    );
  });

  test('prepara los índices de ambos limitadores', async () => {
    const rateLimiter = createChildPinRateLimiter({
      storeClient: {},
      dbName: 'ciberheroes',
      secret: 'test-secret-with-at-least-32-characters'
    });

    await rateLimiter.ready;

    expect(profileLimiterMock.createIndexes).toHaveBeenCalledTimes(1);
    expect(ipLimiterMock.createIndexes).toHaveBeenCalledTimes(1);
  });

  test('permite un intento cuando no se supera ningún límite', async () => {
    ipLimiterMock.consume.mockResolvedValue(undefined);
    profileLimiterMock.consume.mockResolvedValue(undefined);

    const rateLimiter = createChildPinRateLimiter({
      storeClient: {},
      dbName: 'ciberheroes',
      secret: 'test-secret-with-at-least-32-characters'
    });

    await expect(
      rateLimiter.consume(PROFILE_ID, '192.0.2.1')
    ).resolves.toEqual({ allowed: true });

    expect(ipLimiterMock.consume).toHaveBeenCalledTimes(1);
    expect(profileLimiterMock.consume).toHaveBeenCalledTimes(1);

    expect(ipLimiterMock.consume.mock.calls[0][0]).not.toBe('192.0.2.1');
    expect(profileLimiterMock.consume.mock.calls[0][0]).not.toBe(PROFILE_ID);
  });

  test.each([
    ['2001:db8::1', '2001:0DB8:0000:0000:0000:0000:0000:0001'],
    ['203.0.113.10', '::ffff:203.0.113.10']
  ])('usa la misma clave IP para direcciones equivalentes: %s y %s', async (firstIp, equivalentIp) => {
    const rateLimiter = createChildPinRateLimiter({
      storeClient: {},
      dbName: 'ciberheroes',
      secret: 'test-secret-with-at-least-32-characters'
    });

    await rateLimiter.consume(PROFILE_ID, firstIp);
    await rateLimiter.consume(SECOND_PROFILE_ID, equivalentIp);

    expect(ipLimiterMock.consume.mock.calls[0][0]).toBe(
      ipLimiterMock.consume.mock.calls[1][0]
    );
  });

  test('usa la misma clave para ObjectId en minúsculas y mayúsculas', async () => {
    const rateLimiter = createChildPinRateLimiter({
      storeClient: {},
      dbName: 'ciberheroes',
      secret: 'test-secret-with-at-least-32-characters'
    });
    const profileId = new mongoose.Types.ObjectId();
    const lowerCaseId = profileId.toHexString();
    const upperCaseId = lowerCaseId.toUpperCase();

    await rateLimiter.consume(lowerCaseId, '192.0.2.1');
    await rateLimiter.consume(upperCaseId, '192.0.2.1');

    expect(profileLimiterMock.consume.mock.calls[0][0]).toBe(
      profileLimiterMock.consume.mock.calls[1][0]
    );
  });

  test('consume y reward usan la misma clave de perfil normalizada', async () => {
    const rateLimiter = createChildPinRateLimiter({
      storeClient: {},
      dbName: 'ciberheroes',
      secret: 'test-secret-with-at-least-32-characters'
    });
    const profileId = new mongoose.Types.ObjectId();
    const lowerCaseId = profileId.toHexString();
    const upperCaseId = lowerCaseId.toUpperCase();

    await rateLimiter.consume(lowerCaseId, '192.0.2.1');
    await rateLimiter.reward(upperCaseId);

    expect(profileLimiterMock.consume.mock.calls[0][0]).toBe(
      profileLimiterMock.delete.mock.calls[0][0]
    );
  });

  test('rechaza ObjectId inválidos en consume y reward', async () => {
    const rateLimiter = createChildPinRateLimiter({
      storeClient: {},
      dbName: 'ciberheroes',
      secret: 'test-secret-with-at-least-32-characters'
    });

    await expect(
      rateLimiter.consume('invalid-profile-id', '192.0.2.1')
    ).rejects.toMatchObject({
      code: 'CHILD_PIN_LIMITER_INVALID_PROFILE'
    });

    expect(profileLimiterMock.consume).not.toHaveBeenCalled();

    await expect(
      rateLimiter.reward('invalid-profile-id')
    ).rejects.toMatchObject({
      code: 'CHILD_PIN_LIMITER_INVALID_PROFILE'
    });

    expect(profileLimiterMock.delete).not.toHaveBeenCalled();
  });

  test('rechaza una IP inválida antes de consumir contadores', async () => {
    const rateLimiter = createChildPinRateLimiter({
      storeClient: {},
      dbName: 'ciberheroes',
      secret: 'test-secret-with-at-least-32-characters'
    });

    await expect(
      rateLimiter.consume(PROFILE_ID, 'not-an-ip')
    ).rejects.toMatchObject({ code: 'CLIENT_IP_INVALID' });

    expect(ipLimiterMock.consume).not.toHaveBeenCalled();
    expect(profileLimiterMock.consume).not.toHaveBeenCalled();
  });

  test('rechaza cuando se supera el límite por IP', async () => {
    ipLimiterMock.consume.mockRejectedValue(new RateLimiterRes(120000));

    const rateLimiter = createChildPinRateLimiter({
      storeClient: {},
      dbName: 'ciberheroes',
      secret: 'test-secret-with-at-least-32-characters'
    });

    await expect(
      rateLimiter.consume(PROFILE_ID, '192.0.2.1')
    ).resolves.toEqual({
      allowed: false,
      retryAfter: 120
    });

    expect(profileLimiterMock.consume).not.toHaveBeenCalled();
  });

  test('rechaza cuando se supera el límite por perfil', async () => {
    ipLimiterMock.consume.mockResolvedValue(undefined);
    profileLimiterMock.consume.mockRejectedValue(
      new RateLimiterRes(90000)
    );

    const rateLimiter = createChildPinRateLimiter({
      storeClient: {},
      dbName: 'ciberheroes',
      secret: 'test-secret-with-at-least-32-characters'
    });

    await expect(
      rateLimiter.consume(PROFILE_ID, '192.0.2.1')
    ).resolves.toEqual({
      allowed: false,
      retryAfter: 90
    });
  });

  test('propaga errores de MongoDB sin confundirlos con bloqueos', async () => {
    ipLimiterMock.consume.mockRejectedValue(
      new Error('MongoDB unavailable')
    );

    const rateLimiter = createChildPinRateLimiter({
      storeClient: {},
      dbName: 'ciberheroes',
      secret: 'test-secret-with-at-least-32-characters'
    });

    await expect(
      rateLimiter.consume(PROFILE_ID, '192.0.2.1')
    ).rejects.toThrow('MongoDB unavailable');
  });

  test('reinicia el contador del perfil después de autenticarse', async () => {
    const rateLimiter = createChildPinRateLimiter({
      storeClient: {},
      dbName: 'ciberheroes',
      secret: 'test-secret-with-at-least-32-characters'
    });

    await rateLimiter.reward(PROFILE_ID);

    const deletedKey = profileLimiterMock.delete.mock.calls[0][0];

    expect(deletedKey).toMatch(/^[a-f0-9]{64}$/);
    expect(deletedKey).not.toBe(PROFILE_ID);
    expect(ipLimiterMock.delete).not.toHaveBeenCalled();
  });

  test.each([
    undefined,
    '',
    'short-secret'
  ])('rechaza un secreto ausente o demasiado corto: %s', (secret) => {
    expect(() => createChildPinRateLimiter({
      storeClient: {},
      dbName: 'ciberheroes',
      ...(secret === undefined ? {} : { secret })
    })).toThrow('CHILD_PIN_LIMITER_SECRET_NOT_CONFIGURED');
  });

  test('no permite utilizar el limitador sin MongoDB configurado', async () => {
    const rateLimiter = createChildPinRateLimiter({
      secret: 'test-secret-with-at-least-32-characters'
    });

    await expect(
      rateLimiter.consume(PROFILE_ID, '192.0.2.1')
    ).rejects.toThrow('CHILD_PIN_LIMITER_NOT_CONFIGURED');
  });

  test('rechaza claves incompletas', async () => {
    const rateLimiter = createChildPinRateLimiter({
      storeClient: {},
      dbName: 'ciberheroes',
      secret: 'test-secret-with-at-least-32-characters'
    });

    await expect(
      rateLimiter.consume(PROFILE_ID, '')
    ).rejects.toThrow('CHILD_PIN_LIMITER_INVALID_KEY');
  });
});
