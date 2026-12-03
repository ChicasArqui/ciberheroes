const achievementCatalog = [
  {
    id: 'desconocidos',
    title: 'Contacto seguro',
    conditionLabel: 'Completa «Un mensaje de alguien nuevo».',
    requiredLevelIds: ['desconocidos']
  },
  {
    id: 'regalos',
    title: 'Detector de regalos falsos',
    conditionLabel: 'Completa «El regalo demasiado bueno».',
    requiredLevelIds: ['regalos']
  },
  {
    id: 'contrasenas',
    title: 'Guardián de contraseñas',
    conditionLabel: 'Completa «Tu contraseña es un secreto».',
    requiredLevelIds: ['contrasenas']
  },
  {
    id: 'ruta',
    title: 'Una ruta segura',
    conditionLabel: 'Completa las tres misiones de los trofeos anteriores.',
    requiredLevelIds: ['desconocidos', 'regalos', 'contrasenas']
  }
];

function validateAchievementLevels(levelIds) {
  for (const { id, requiredLevelIds } of achievementCatalog) {
    for (const levelId of requiredLevelIds) {
      if (!levelIds.has(levelId)) {
        throw new Error(`El trofeo ${id} hace referencia a un nivel que falta: ${levelId}.`);
      }
    }
  }
}

function deriveAchievements(completedLevelIds) {
  return achievementCatalog.map(({ id, title, conditionLabel, requiredLevelIds }) => ({
    id,
    title,
    conditionLabel,
    unlocked: requiredLevelIds.every(levelId => completedLevelIds.has(levelId))
  }));
}

module.exports = { deriveAchievements, validateAchievementLevels };
