const path = require('node:path');
const mongoose = require('mongoose');
const catalog = require('../src/modules/learning/learning-catalog.us05-v2.json');
const { publishLearningCatalog } = require('../src/modules/learning/learning-catalog');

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
    throw new Error('Configura MONGODB_URI con una base de MongoDB local para el catálogo de prueba.');
  }

  try {
    await mongoose.connect(uri, { directConnection: true, serverSelectionTimeoutMS: 5000 });
    const { setName, isWritablePrimary } = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!setName || !isWritablePrimary) {
      throw new Error('Las misiones requieren el primario de un replica set local.');
    }

    const created = await publishLearningCatalog(mongoose.connection.db, catalog);
    const status = created ? 'publicado' : 'ya publicado';
    console.log(`${catalog._id} ${status} en ${mongoose.connection.name}`);
  } finally {
    await mongoose.disconnect();
  }
}

seed().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
