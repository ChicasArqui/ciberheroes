const { isDeepStrictEqual } = require('node:util');
const release = require('./learning-catalog.us05-v2.json');

const devOrigin = 'https://miapp-dev-0pav.onrender.com';
const moduleOrder = ['contacto-seguro', 'contrasenas', 'privacidad', 'phishing'];
const releaseNumber = id => Number(/^us05-v([0-9]+)$/.exec(id)?.at(1));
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
  if (!existing || !isDeepStrictEqual(structuredClone(existing.modules), structuredClone(modules))) {
    throw new Error(`El catálogo ${_id} ya existe con otros datos. Publica una versión nueva.`);
  }
  if (existing.publishedAt instanceof Date) return false;

  // Una misma versión puede existir como borrador. Publica solo el contenido validado.
  const draft = { _id, modules: existing.modules, publishedAt: { $exists: false } };
  const published = await collection.updateOne(draft, { $set: { publishedAt: new Date() } });
  if (published.modifiedCount) return true;

  const concurrentlyPublished = await collection.findOne({
    _id, modules: existing.modules, publishedAt: { $type: 'date' }
  });
  if (concurrentlyPublished) return false;
  throw new Error(`El catálogo ${_id} cambió durante la publicación o tiene una fecha inválida.`);
}

async function publishRenderDevCatalog(db, env = process.env) {
  if (env.RENDER !== 'true' || env.RENDER_EXTERNAL_URL !== devOrigin ||
      env.RENDER_GIT_BRANCH !== 'main' || env.IS_PULL_REQUEST === 'true') return false;

  if (env.APP_ORIGIN !== devOrigin || !env.LEARNING_DEV_DATABASE ||
      env.LEARNING_DEV_DATABASE !== db.databaseName) {
    throw new Error('DEV_CATALOG_TARGET_MISMATCH');
  }

  const active = await findPublishedLearningCatalog(db);
  if (releaseNumber(active?._id) > releaseNumber(release._id)) {
    validateLearningCatalog(active);
    return true;
  }

  await publishLearningCatalog(db, release);
  return true;
}

function findPublishedLearningCatalog(db) {
  return db.collection('learning_catalogs').findOne(
    { publishedAt: { $type: 'date' } },
    { sort: { publishedAt: -1, _id: -1 } }
  );
}

module.exports = {
  findPublishedLearningCatalog,
  publishLearningCatalog,
  publishRenderDevCatalog,
  validateLearningCatalog
};
