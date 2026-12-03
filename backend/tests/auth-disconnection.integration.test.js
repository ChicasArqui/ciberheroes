const os = require('node:os');
const mongoose = require('mongoose');
const request = require('./helpers/supertest');
const baseApp = require('../src/app');
const Guardian = require('../src/modules/auth/guardian.model');
const Family = require('../src/modules/profiles/family.model');

const describeWithMongo = process.env.RUN_MONGO_INTEGRATION === '1'
  ? describe
  : describe.skip;

describeWithMongo('CIB-23 TC-11: desconexion de MongoDB', () => {
  const previousAutoIndex = mongoose.get('autoIndex');

  async function connectMongo() {
    await mongoose.connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 5000,
      runtimeAdapters: { os }
    });
  }

  beforeAll(async () => {
    const uri = new URL(process.env.MONGODB_URI);

    if (
      !['127.0.0.1', 'localhost'].includes(uri.hostname) ||
      uri.pathname !== '/ciberheroes_ci'
    ) {
      throw new Error('Solo se permite MongoDB local de pruebas');
    }

    mongoose.set('autoIndex', false);
    await connectMongo();
    await Family.init();
    await Guardian.init();
    await Family.createCollection();
    await Guardian.createCollection();
  }, 30000);

  afterAll(async () => {
    await mongoose.disconnect();
    mongoose.set('autoIndex', previousAutoIndex);
  }, 30000);

  test('interrumpe el registro sin dejar documentos parciales', async () => {
    const guardianCount = await Guardian.countDocuments();
    const familyCount = await Family.countDocuments();
    const originalCreate = Family.create.bind(Family);
    const app = baseApp.createApp();

    let disconnected = false;

    const interruption = jest.spyOn(Family, 'create')
      .mockImplementationOnce(async (...args) => {
        const result = await originalCreate(...args);
        await mongoose.disconnect();
        disconnected = mongoose.connection.readyState === 0;
        return result;
      });

    try {
      const response = await request(app)
        .post('/api/auth/register')
        .send({
          email: 'disconnect-cib23@example.com',
          password: 'ClaveFicticiaParaPruebas!123'
        })
        .timeout({ response: 20000, deadline: 25000 });

      expect(disconnected).toBe(true);
      expect(response.status).toBe(500);
      expect(response.body).toEqual({
        error: 'INTERNAL_SERVER_ERROR'
      });
    } finally {
      interruption.mockRestore();

      if (mongoose.connection.readyState !== 1) {
        await connectMongo();
      }
    }

    expect(await Guardian.countDocuments()).toBe(guardianCount);
    expect(await Family.countDocuments()).toBe(familyCount);
  }, 40000);
});
