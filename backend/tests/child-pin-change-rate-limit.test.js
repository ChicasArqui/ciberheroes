jest.mock('rate-limiter-flexible', () => ({
  RateLimiterMongo: jest.fn(),
  RateLimiterRes: class RateLimiterRes extends Error {
    constructor(msBeforeNext) {
      super('Rate limit exceeded');
      this.msBeforeNext = msBeforeNext;
    }
  }
}));

const mongoose = require('mongoose');
const { RateLimiterMongo, RateLimiterRes } = require('rate-limiter-flexible');
const {
  createChildPinChangeRateLimiter,
  CHILD_PIN_CHANGE_POLICY
} = require('../src/modules/profiles/child-pin-change-rate-limit');

describe('limitador de cambio del PIN infantil', () => {
  let limiterMock;
  const profileId = new mongoose.Types.ObjectId().toHexString();

  beforeEach(() => {
    jest.clearAllMocks();
    limiterMock = {
      consume: jest.fn().mockResolvedValue(undefined),
      createIndexes: jest.fn().mockResolvedValue(undefined)
    };
    RateLimiterMongo.mockImplementation(() => limiterMock);
  });

  test('configura cinco intentos por perfil en quince minutos en MongoDB', async () => {
    const limiter = createChildPinChangeRateLimiter({
      storeClient: {},
      dbName: 'ciberheroes',
      secret: 'test-secret-with-at-least-32-characters'
    });

    expect(CHILD_PIN_CHANGE_POLICY).toEqual({
      points: 5,
      duration: 900,
      blockDuration: 900
    });
    expect(RateLimiterMongo).toHaveBeenCalledWith(expect.objectContaining({
      ...CHILD_PIN_CHANGE_POLICY,
      keyPrefix: 'child_pin_change_profile',
      dbName: 'ciberheroes',
      disableIndexesCreation: true
    }));

    await limiter.ready;
    expect(limiterMock.createIndexes).toHaveBeenCalledTimes(1);
  });

  test('hashea el ID y devuelve los segundos de espera cuando se limita', async () => {
    limiterMock.consume.mockRejectedValue(new RateLimiterRes(34500));
    const limiter = createChildPinChangeRateLimiter({
      storeClient: {},
      dbName: 'ciberheroes',
      secret: 'test-secret-with-at-least-32-characters'
    });

    await expect(limiter.consume(profileId)).resolves.toEqual({
      allowed: false,
      retryAfter: 35
    });
    expect(limiterMock.consume).toHaveBeenCalledWith(expect.stringMatching(/^[a-f0-9]{64}$/));
    expect(limiterMock.consume.mock.calls[0][0]).not.toBe(profileId);
  });
});
