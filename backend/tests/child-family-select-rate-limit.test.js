const {
  createChildFamilySelectionRateLimiter,
  CHILD_FAMILY_SELECT_IP_POLICY,
  CHILD_FAMILY_SELECT_GLOBAL_POLICY
} = require('../src/modules/profiles/child-family-select-rate-limit');

const TEST_SECRET = 'test-secret-with-at-least-32-characters';

describe('limitador de búsqueda familiar infantil', () => {
  test('configura diez solicitudes por IP por minuto y 120 globales por minuto', () => {
    expect(CHILD_FAMILY_SELECT_IP_POLICY).toEqual({
      points: 10,
      duration: 60,
      blockDuration: 60
    });
    expect(CHILD_FAMILY_SELECT_GLOBAL_POLICY).toEqual({
      points: 120,
      duration: 60,
      blockDuration: 60
    });
  });

  test('bloquea la solicitud once de la misma IP', async () => {
    const limiter = createChildFamilySelectionRateLimiter({ secret: TEST_SECRET });

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await expect(limiter.consume('192.0.2.1')).resolves.toEqual({
        allowed: true
      });
    }

    await expect(limiter.consume('192.0.2.1')).resolves.toMatchObject({
      allowed: false,
      retryAfter: expect.any(Number)
    });
  });

  test('aplica también el límite global sumando IPs distintas', async () => {
    const limiter = createChildFamilySelectionRateLimiter({ secret: TEST_SECRET });

    for (let attempt = 1; attempt <= 120; attempt += 1) {
      const result = await limiter.consume(`192.0.${Math.floor(attempt / 250)}.${attempt % 250 + 1}`);
      expect(result.allowed).toBe(true);
    }

    await expect(limiter.consume('198.51.100.1')).resolves.toMatchObject({
      allowed: false,
      retryAfter: expect.any(Number)
    });
  });
});
