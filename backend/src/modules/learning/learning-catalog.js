const { isDeepStrictEqual } = require('node:util');
const { validateAchievementLevels } = require('../progress/child-achievements');
const learningCatalogRelease = require('./learning-catalog.us05-v3.json');

const devOrigin = 'https://miapp-dev-0pav.onrender.com';
const moduleOrder = ['contacto-seguro', 'contrasenas', 'privacidad', 'phishing'];
const releasePattern = /^us05-v([1-9][0-9]*)$/;

function releaseNumber(id) {
  const match = typeof id === 'string' && releasePattern.exec(id);
  return match && match[0] === id ? BigInt(match.at(1)) : null;
}

class CatalogDowngradeError extends Error {
  constructor(version, activeVersion) {
    super(`No se puede publicar ${version}: la versión activa es ${activeVersion}.`);
  }
}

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
  if (releaseNumber(_id) === null) {
    throw new Error('La versión del catálogo debe tener el formato us05-vN con N positivo.');
  }
  if (!hasUniqueIds(modules) || modules.length !== moduleOrder.length) {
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
  validateAchievementLevels(seenLevelIds);
}

async function publishLearningCatalog(db, catalog) {
  validateLearningCatalog(catalog);
  const { _id, modules } = catalog;
  const collection = db.collection('learning_catalogs');
  const publish = () => db.client.withSession(session => session.withTransaction(async () => {
    const existing = await collection.findOne({ _id }, { session });
    const identical = existing && isDeepStrictEqual(
      structuredClone(existing.modules), structuredClone(modules)
    );
    if (identical && existing.publishedAt instanceof Date) return false;

    const active = await findPublishedLearningCatalog(db, { session });
    if (active && releaseNumber(_id) < releaseNumber(active._id)) {
      throw new CatalogDowngradeError(_id, active._id);
    }
    if (existing && !identical) {
      throw new Error(`El catálogo ${_id} ya existe con otros datos. Publica una versión nueva.`);
    }
    if (existing && Object.hasOwn(existing, 'publishedAt')) {
      throw new Error(`El catálogo ${_id} tiene una fecha de publicación inválida.`);
    }

    // Todas las versiones escriben el mismo documento para que MongoDB detecte
    // una publicación simultánea y reintente la transacción con una nueva vista.
    await db.collection('learning_catalog_publication').updateOne(
      { _id: 'publisher' }, { $inc: { revision: 1 } }, { upsert: true, session }
    );
    const publishedAt = new Date();
    if (existing) {
      await collection.updateOne({ _id }, { $set: { publishedAt } }, { session });
    } else {
      await collection.insertOne({ _id, modules, publishedAt }, { session });
    }
    return true;
  }, {
    readPreference: 'primary',
    readConcern: { level: 'snapshot' },
    writeConcern: { w: 'majority' }
  }));

  try {
    return await publish();
  } catch (error) {
    // Dos transacciones pueden intentar crear por primera vez el documento compartido.
    if (error.code !== 11000) throw error;
    return publish();
  }
}

async function publishRenderDevCatalog(db, env = process.env) {
  if (env.RENDER !== 'true' || env.RENDER_EXTERNAL_URL !== devOrigin ||
      env.RENDER_GIT_BRANCH !== 'main' || env.IS_PULL_REQUEST === 'true') return false;

  if (env.APP_ORIGIN !== devOrigin || !env.LEARNING_DEV_DATABASE ||
      env.LEARNING_DEV_DATABASE !== db.databaseName) {
    throw new Error('DEV_CATALOG_TARGET_MISMATCH');
  }

  try {
    await publishLearningCatalog(db, learningCatalogRelease);
  } catch (error) {
    if (!(error instanceof CatalogDowngradeError)) throw error;
  }
  return true;
}

async function findPublishedLearningCatalog(db, { session } = {}) {
  const catalogs = db.collection('learning_catalogs').find(
    { _id: releasePattern, publishedAt: { $type: 'date' } }, { session }
  );
  let active = null;
  let highest = 0n;
  for await (const catalog of catalogs) {
    const version = releaseNumber(catalog._id);
    if (version === null || version <= highest || !(catalog.publishedAt instanceof Date)) continue;
    try {
      validateLearningCatalog(catalog);
      active = catalog;
      highest = version;
    } catch {
      // Un documento inválido no desplaza una versión publicada utilizable.
      continue;
    }
  }
  return active;
}

module.exports = {
  findPublishedLearningCatalog,
  learningCatalogRelease,
  publishLearningCatalog,
  publishRenderDevCatalog,
  validateLearningCatalog
};
