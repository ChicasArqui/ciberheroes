const path = require('node:path');
const mongoose = require('mongoose');
const { CHILD_AVATAR_IDS } = require('../src/modules/profiles/child-profile.constants');

const accessories = [
  { _id: 'hoja', name: 'Hoja', priceGems: 15 },
  { _id: 'estrella', name: 'Estrella', priceGems: 30 },
  { _id: 'escudo', name: 'Escudo', priceGems: 55 },
  { _id: 'golden-sparkles', name: 'Destellos dorados', priceGems: 15 },
  { _id: 'pink-hearts', name: 'Corazones rosados', priceGems: 15 },
  { _id: 'yellow-lightning', name: 'Rayo amarillo', priceGems: 15 },
  { _id: 'globe-laurel-badge', name: 'Globo laureado', priceGems: 30, shopVisible: false },
  { _id: 'community-shield-badge', name: 'Escudo comunitario', priceGems: 30, shopVisible: false },
  { _id: 'blue-shield-laurel-badge', name: 'Escudo azul laureado', priceGems: 30, shopVisible: false },
  { _id: 'cyber-security-emblem', name: 'Marco Ciberseguro', priceGems: 55 },
  { _id: 'blue-angel-wings', name: 'Alas de ángel azules', priceGems: 30 },
  { _id: 'neon-pink-bow', name: 'Lazo rosa neón', priceGems: 30 },
  { _id: 'purple-angel-wings', name: 'Alas de ángel moradas', priceGems: 30 }
].map(accessory => ({
  ...accessory,
  available: true,
  shopVisible: accessory.shopVisible ?? true,
  compatibleAvatarIds: [...CHILD_AVATAR_IDS]
}));

const LOCAL_MONGO_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

function resolveSeedTarget({
  uri,
  nodeEnv,
  remote = false,
  confirmation
}) {
  let target;
  try {
    target = new URL(uri);
  } catch {
    throw new Error('Configura MONGODB_URI con una URI válida de MongoDB.');
  }

  let databaseName;
  try {
    databaseName = decodeURIComponent(target.pathname.slice(1));
  } catch {
    throw new Error('MONGODB_URI debe indicar una base de datos válida.');
  }
  if (
    !['mongodb:', 'mongodb+srv:'].includes(target.protocol) ||
    !databaseName ||
    databaseName.includes('/')
  ) {
    throw new Error('MONGODB_URI debe indicar un protocolo y una base de datos válidos.');
  }

  const isLocal = LOCAL_MONGO_HOSTS.has(target.hostname);
  if (!remote) {
    if (nodeEnv === 'production' || target.protocol !== 'mongodb:' || !isLocal) {
      throw new Error('El seed local solo permite MongoDB en localhost y fuera de producción.');
    }
    return { uri, databaseName, remote: false };
  }

  if (isLocal || !target.username || !target.password) {
    throw new Error('El seed remoto requiere un servidor remoto y credenciales MongoDB.');
  }

  if (databaseName !== 'ciberheroes_dev') {
    throw new Error('El seed remoto solo permite la base ciberheroes_dev.');
  }

  const tls = target.searchParams.get('tls') ?? target.searchParams.get('ssl');
  if (
    (target.protocol === 'mongodb:' && tls?.toLowerCase() !== 'true') ||
    tls?.toLowerCase() === 'false'
  ) {
    throw new Error('El seed remoto requiere TLS habilitado en MONGODB_URI.');
  }

  const expectedConfirmation = `${target.host}/${databaseName}`;
  if (confirmation !== expectedConfirmation) {
    throw new Error(
      `Confirma el destino estableciendo ACCESSORY_CATALOG_PUBLISH_CONFIRM=${expectedConfirmation}.`
    );
  }

  return { uri, databaseName, remote: true };
}

async function seed(options = {}) {
  require('dotenv').config({ path: path.resolve(__dirname, '../.env'), quiet: true });
  const target = resolveSeedTarget({
    uri: options.uri ?? process.env.MONGODB_URI,
    nodeEnv: options.nodeEnv ?? process.env.NODE_ENV,
    remote: options.remote ?? process.argv.includes('--remote'),
    confirmation: options.confirmation ?? process.env.ACCESSORY_CATALOG_PUBLISH_CONFIRM
  });
  try {
    await mongoose.connect(target.uri, {
      serverSelectionTimeoutMS: 5000,
      ...(target.remote ? {} : { directConnection: true })
    });
    const db = mongoose.connection.db;
    if (db.databaseName !== target.databaseName) {
      throw new Error('La base conectada no coincide con el destino confirmado.');
    }
    const collection = db.collection('accessory_catalog');
    const operations = accessories.map(accessory => {
      const { _id, ...fields } = accessory;
      return {
        updateOne: {
          filter: { _id },
          update: { $setOnInsert: fields },
          upsert: true
        }
      };
    });
    const result = await collection.bulkWrite(operations, { ordered: true });
    const present = await collection.countDocuments({ _id: { $in: accessories.map(item => item._id) } });
    console.log(
      `Catálogo en ${db.databaseName}: ${present}/${accessories.length} presentes, ${result.upsertedCount} insertados.`
    );
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  seed().catch(error => {
    console.error(error.name === 'Error' && !error.cause
      ? error.message
      : 'Falló la publicación del catálogo. Revisa la conexión y los permisos de MongoDB.');
    process.exitCode = 1;
  });
}

module.exports = { accessories, resolveSeedTarget, seed };
