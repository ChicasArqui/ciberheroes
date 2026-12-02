const mongoose = require('mongoose');

const uri = 'mongodb://127.0.0.1:27017/ciberheroes_cib35_dev?replicaSet=rs0&directConnection=true';

const modules = [
  {
    id: 'contacto-seguro',
    title: 'Contacto seguro',
    order: 1,
    levels: [
      {
        id: 'desconocidos',
        title: 'Contacto con desconocidos',
        order: 1,
        requiresLevelIds: []
      },
      {
        id: 'regalos',
        title: 'Regalos falsos',
        order: 2,
        requiresLevelIds: ['desconocidos']
      }
    ]
  }
];

async function seed() {
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    const result = await mongoose.connection.db.collection('learning_catalogs').updateOne(
      { _id: 'mapa-demo-1' },
      { $setOnInsert: { modules, publishedAt: new Date() } },
      { upsert: true }
    );

    console.log(result.upsertedCount ? 'mapa-demo-1 creado' : 'mapa-demo-1 ya existe');
  } finally {
    await mongoose.disconnect();
  }
}

seed().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
