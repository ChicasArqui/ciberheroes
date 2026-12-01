const {
  createChildFamilySelectionRateLimiter,
  CHILD_FAMILY_SELECT_POLICY
} = require('../src/modules/profiles/child-family-select-rate-limit');

describe('limitador de búsqueda familiar infantil', () => {
  test('configura doce intentos por IP en quince minutos', () => {
    expect(CHILD_FAMILY_SELECT_POLICY).toEqual({
      points: 12,
      duration: 900,
      blockDuration: 900
    });
  });

  test('rechaza el intento trece desde la misma IP', async () => {
    const limiter = createChildFamilySelectionRateLimiter({
      secret: 'test-secret-with-at-least-32-characters'
    });

    for (let attempt = 0; attempt < CHILD_FAMILY_SELECT_POLICY.points; attempt += 1) {
      await expect(limiter.consume('192.0.2.1')).resolves.toEqual({
        allowed: true
      });
    }

    await expect(limiter.consume('192.0.2.1')).resolves.toMatchObject({
      allowed: false,
      retryAfter: expect.any(Number)
    });
  });
});
