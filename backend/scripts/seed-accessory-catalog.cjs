const path = require('node:path');
const mongoose = require('mongoose');
const { CHILD_AVATAR_IDS } = require('../src/modules/profiles/child-profile.constants');

const accessories = [
  { _id: 'hoja', name: 'Hoja', priceGems: 15 },
  { _id: 'estrella', name: 'Estrella', priceGems: 30 },
  { _id: 'escudo', name: 'Escudo', priceGems: 55, shopVisible: false },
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

async function seed() {
  require('dotenv').config({ path: path.resolve(__dirname, '../.env'), quiet: true });
  const uri = process.env.MONGODB_URI;
  const target = uri && new URL(uri);
  if (
    process.env.NODE_ENV === 'production' ||
    target?.protocol !== 'mongodb:' ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) ||
    target.pathname.length < 2
  ) {
    throw new Error('Configura MONGODB_URI con una base de MongoDB local para sembrar accesorios.');
  }

  try {
    await mongoose.connect(uri, {
      directConnection: true,
      serverSelectionTimeoutMS: 5000
    });
    const collection = mongoose.connection.db.collection('accessory_catalog');
    for (const accessory of accessories) {
      const { _id, ...fields } = accessory;
      await collection.updateOne(
        { _id },
        { $set: fields },
        { upsert: true }
      );
    }
    console.log(`Catálogo de ${accessories.length} accesorios listo en ${mongoose.connection.name}.`);
  } finally {
    await mongoose.disconnect();
  }
}

seed().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
