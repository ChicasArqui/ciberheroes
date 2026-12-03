const {
  deriveAchievements,
  validateAchievementLevels
} = require('../src/modules/progress/child-achievements');

function obtained(levels) {
  return deriveAchievements(new Set(levels))
    .filter(achievement => achievement.unlocked)
    .map(achievement => achievement.id);
}

test('solo desbloquea trofeos si se completaron todos sus niveles', () => {
  expect(obtained([])).toEqual([]);
  expect(obtained(['desconocidos', 'desconocidos'])).toEqual(['desconocidos']);
  expect(obtained(['regalos', 'contrasenas'])).toEqual(['regalos', 'contrasenas']);
  expect(obtained(['desconocidos', 'regalos', 'contrasenas']))
    .toEqual(['desconocidos', 'regalos', 'contrasenas', 'ruta']);
});

test('cada tarjeta pendiente conserva su condición y omite las reglas internas', () => {
  const achievements = deriveAchievements(new Set());
  expect(achievements).toHaveLength(4);
  for (const trophy of achievements) {
    expect(trophy).toEqual({
      id: expect.any(String),
      title: expect.any(String),
      conditionLabel: expect.any(String),
      unlocked: false
    });
  }
});

test('rechaza un catálogo al que le falte un nivel requerido', () => {
  expect(() => validateAchievementLevels(new Set(['desconocidos', 'regalos'])))
    .toThrow('El trofeo contrasenas hace referencia a un nivel que falta: contrasenas.');
  expect(() => validateAchievementLevels(new Set(['desconocidos', 'regalos', 'contrasenas'])))
    .not.toThrow();
});
