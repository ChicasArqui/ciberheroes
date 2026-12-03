const { isDeepStrictEqual } = require('node:util');

const moduleOrder = ['contacto-seguro', 'contrasenas', 'privacidad', 'phishing'];
function isId(value) {
  return typeof value === 'string' && value.split('-').every(part => /^[a-z0-9]+$/.test(part));
}

function isText(value) {
  return typeof value === 'string' && Boolean(value.trim()) &&
    !/[<>]|(?:https?:\/\/|www\.)/i.test(value);
}

function hasUniqueIds(items) {
  return Array.isArray(items) && items.every(item => isId(item?.id)) &&
    new Set(items.map(item => item.id)).size === items.length;
}

function isQuestion(question) {
  const { text, scene, options, correctOptionId, hints } = question;
  return isText(text) && scene && Object.keys(scene).length === 5 &&
    [scene.title, scene.location, scene.sender, scene.message].every(isText) &&
    (scene.addressText === null || isText(scene.addressText)) &&
    hasUniqueIds(options) && options.length >= 2 &&
    options.some(option => option.id === correctOptionId) &&
    options.every(option => isText(option.text) && isText(option.feedback)) &&
    Array.isArray(hints) && hints.length > 0 && hints.every(isText);
}

function validateLearningCatalog({ _id, modules }) {
  if (!isId(_id) || !hasUniqueIds(modules) || modules.length !== moduleOrder.length) {
    throw new Error('El catálogo debe contener Contacto seguro, Contraseñas, Privacidad y Phishing.');
  }

  const seenLevelIds = new Set();
  let previousId;
  modules.forEach((module, moduleIndex) => {
    if (module.id !== moduleOrder.at(moduleIndex) || module.order !== moduleIndex + 1 ||
        !isText(module.title) || !hasUniqueIds(module.levels) || module.levels.length !== 5) {
      throw new Error(`Módulo inválido: ${module.id}.`);
    }

    module.levels.forEach((level, levelIndex) => {
      const { id, title, order, objective, requiresLevelIds, initialShields, reward, questions } = level;
      const expectedPrerequisites = previousId ? 1 : 0;
      if (seenLevelIds.has(id) || order !== levelIndex + 1 || !isText(title) ||
          !isText(objective) || !Array.isArray(requiresLevelIds) ||
          requiresLevelIds.length !== expectedPrerequisites || requiresLevelIds.at(0) !== previousId ||
          !Number.isSafeInteger(initialShields) || initialShields <= 0 ||
          ![reward?.xp, reward?.gems].every(value => Number.isSafeInteger(value) && value >= 0) ||
          !hasUniqueIds(questions) || !questions.length || !questions.every(isQuestion)) {
        throw new Error(`Nivel inválido: ${id}.`);
      }
      seenLevelIds.add(id);
      previousId = id;
    });
  });
}

async function publishLearningCatalog(db, catalog) {
  validateLearningCatalog(catalog);
  const { _id, modules } = catalog;
  const collection = db.collection('learning_catalogs');
  const result = await collection.updateOne(
    { _id },
    { $setOnInsert: { modules, publishedAt: new Date() } },
    { upsert: true }
  );
  if (result.upsertedCount) return true;

  const existing = await collection.findOne({ _id });
  if (!(existing?.publishedAt instanceof Date) ||
      !isDeepStrictEqual(structuredClone(existing.modules), structuredClone(modules))) {
    throw new Error(`El catálogo ${_id} ya existe con otros datos. Publica una versión nueva.`);
  }
  return false;
}

module.exports = { publishLearningCatalog, validateLearningCatalog };
