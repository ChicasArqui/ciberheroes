const {
  createGuardianProfileRateLimiters
} = require('../src/modules/profiles/guardian-profile-rate-limit');

const SECRET = 'guardian-profile-rate-limit-secret-test';
const PROFILE_ID = '507f1f77bcf86cd799439011';

describe('límites de administración de perfiles', () => {
  test('limita altas por Guardián y renovaciones por perfil de forma independiente', async () => {
    const limiters = createGuardianProfileRateLimiters({ secret: SECRET });

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(limiters.consume('create', 'guardian-1'))
        .resolves.toMatchObject({ allowed: true });
    }

    const blockedCreate = await limiters.consume('create', 'guardian-1');
    expect(blockedCreate.allowed).toBe(false);
    expect(blockedCreate.retryAfter).toBeGreaterThan(0);

    await expect(limiters.consume('create', 'guardian-2'))
      .resolves.toMatchObject({ allowed: true });
    await expect(limiters.consume('reset', PROFILE_ID))
      .resolves.toMatchObject({ allowed: true });
  });

  test('rechaza una clave insuficiente antes de crear limitadores', () => {
    expect(() => createGuardianProfileRateLimiters({ secret: 'short' }))
      .toThrow('GUARDIAN_PROFILE_RATE_LIMIT_SECRET_NOT_CONFIGURED');
  });

  test('permite devolver reservas y rechaza identificadores o reservas inválidas', async () => {
    const limiters = createGuardianProfileRateLimiters({ secret: SECRET });
    const { reservation } = await limiters.consume('create', 'guardian-1');

    await expect(limiters.refund(reservation)).resolves.toBeUndefined();
    await expect(limiters.consume('create', '  '))
      .rejects.toThrow('GUARDIAN_PROFILE_RATE_LIMIT_IDENTIFIER_INVALID');
    await expect(limiters.consume('reset', 'not-an-object-id'))
      .rejects.toThrow('GUARDIAN_PROFILE_RATE_LIMIT_IDENTIFIER_INVALID');
    await expect(limiters.refund({ operation: 'other', key: 'key' }))
      .rejects.toThrow('GUARDIAN_PROFILE_RATE_LIMIT_RESERVATION_INVALID');
  });
});
