const os = require('node:os');
const express = require('express');
const mongoose = require('mongoose');
const { MongoStore } = require('connect-mongo');
const request = require('./helpers/supertest');
const baseApp = require('../src/app');
const { createSessionMiddleware } = require('../src/config/session');
const Guardian = require('../src/modules/auth/guardian.model');
const Family = require('../src/modules/profiles/family.model');
const { createAuthRateLimiters } = require('../src/modules/auth/auth-rate-limit');
const { createRouteRateLimiters, ROUTE_RATE_LIMITS, sendRouteRateLimitError } = require('../src/config/route-rate-limit');
const { ensureAuthIndexes } = require('../src/modules/auth/auth-indexes');

// Activación explícita: una URI de desarrollo existente no debe activar limpieza.
const describeWithMongo = process.env.RUN_MONGO_INTEGRATION === '1'
  ? describe
  : describe.skip;

describeWithMongo('integración real: registro, MongoDB y sesión', () => {
  let app;
  let agent;
  let sessionStore;
  let sessionMiddleware;
  let restartedStore;
  let restartedApp;
  const previousAutoIndex = mongoose.get('autoIndex');
  function mongoRateLimiters(challengeVerifier) {
    return createAuthRateLimiters({
      storeClient: mongoose.connection.getClient(),
      dbName: mongoose.connection.name,
      secret: process.env.SESSION_SECRET,
      challengeVerifier
    });
  }

  beforeAll(async () => {
    const mongoUri = new URL(process.env.MONGODB_URI);
    const databaseName = mongoUri.pathname.slice(1);
    const isLocalMongo = ['127.0.0.1', 'localhost'].includes(
      mongoUri.hostname
    );

    if (databaseName !== 'ciberheroes_ci' || !isLocalMongo) {
      throw new Error(
        'La prueba solo puede borrar ciberheroes_ci en MongoDB local.'
      );
    }

    if (!process.env.SESSION_SECRET) {
      throw new Error('SESSION_SECRET debe configurarse para esta prueba.');
    }

    mongoose.set('autoIndex', false);
    await mongoose.connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 10000,
      runtimeAdapters: { os }
    });
    await mongoose.connection.dropDatabase();
    await ensureAuthIndexes();

    sessionStore = MongoStore.create({
      clientPromise: Promise.resolve(mongoose.connection.getClient()),
      collectionName: 'sessions',
      ttl: 60 * 60
    });
    sessionMiddleware = createSessionMiddleware({ store: sessionStore });
    const authRateLimiters = mongoRateLimiters();
    await authRateLimiters.ready;
    app = baseApp.createApp({ sessionMiddleware, authRateLimiters });
    agent = request.agent(app);

    // La segunda aplicación abre su propia conexión de sesiones a la misma base.
    restartedStore = MongoStore.create({
      clientPromise: mongoose.mongo.MongoClient.connect(process.env.MONGODB_URI, {
        serverSelectionTimeoutMS: 10000,
        runtimeAdapters: { os }
      }),
      collectionName: 'sessions',
      ttl: 60 * 60
    });
    restartedApp = baseApp.createApp({
      sessionMiddleware: createSessionMiddleware({ store: restartedStore })
    });
  }, 30000);

  beforeEach(async () => {
    for (const name of ['auth_login_ip', 'auth_login_identity', 'auth_login_account',
      'auth_challenge_tokens', 'auth_register_ip', 'auth_register_email']) {
      await mongoose.connection.db.collection(name).deleteMany({});
    }
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }

    if (restartedStore) {
      await restartedStore.close();
    }

    if (sessionStore) {
      await sessionStore.close();
    }

    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    mongoose.set('autoIndex', previousAutoIndex);
  }, 30000);

  test('persiste Guardián y familia, mantiene la sesión y la invalida al salir', async () => {
    const password = 'ClaveSegura123!abc';
    const registration = await agent
      .post('/api/auth/register')
      .send({ email: 'integracion@example.com', password });

    expect(registration.status).toBe(201);
    expect(registration.body).toEqual({
      guardian: {
        id: expect.any(String),
        email: 'integracion@example.com'
      }
    });

    const cookie = registration.headers['set-cookie']?.join(';') || '';
    expect(cookie).toContain('ciberheroes.sid=');
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);

    const guardian = await Guardian.findOne({
      email: 'integracion@example.com'
    }).select('+passwordHash');
    expect(guardian).not.toBeNull();
    expect(guardian.passwordHash).not.toBe(password);
    expect(guardian.passwordHash).toMatch(/^scrypt\$1\$/);

    const family = await Family.findById(guardian.familyId);
    expect(family.familyCode).toMatch(/^[A-Z0-9]{8}$/);

    const storedSessions = mongoose.connection.db.collection('sessions');
    expect(await storedSessions.countDocuments()).toBe(1);

    const familyResponse = await agent.get('/api/guardian/family');
    expect(familyResponse.status).toBe(200);
    expect(familyResponse.headers['cache-control']).toBe('no-store');
    expect(familyResponse.body).toEqual({ familyCode: family.familyCode });

    const logout = await agent.post('/api/auth/logout');
    expect(logout.status).toBe(200);
    expect(await storedSessions.countDocuments()).toBe(0);

    const afterLogout = await agent.get('/api/guardian/family');
    expect(afterLogout.status).toBe(401);
    expect(afterLogout.body).toEqual({ error: 'AUTHENTICATION_REQUIRED' });

    const wrongLogin = await agent.post('/api/auth/login').send({
      email: 'integracion@example.com',
      password: 'ContraseñaIncorrecta!123'
    });
    expect(wrongLogin.status).toBe(401);
    expect(wrongLogin.body).toEqual({ error: 'INVALID_CREDENTIALS' });
    expect((await agent.get('/api/guardian/family')).status).toBe(401);

    const login = await agent.post('/api/auth/login').send({
      email: 'integracion@example.com',
      password
    });
    expect(login.status).toBe(200);
    expect(login.body).toEqual(registration.body);
    expect((await agent.get('/api/guardian/family')).body)
      .toEqual({ familyCode: family.familyCode });

    const duplicate = await agent.post('/api/auth/register').send({
      email: 'integracion@example.com',
      password
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body).toEqual({ error: 'EMAIL_ALREADY_EXISTS' });
    expect(await Guardian.countDocuments()).toBe(1);
    expect(await Family.countDocuments()).toBe(1);
  });

  test('los índices únicos existen antes de atender registros simultáneos', async () => {
    expect(await Guardian.collection.indexes()).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: { email: 1 }, unique: true })
    ]));
    expect(await Family.collection.indexes()).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: { familyCode: 1 }, unique: true })
    ]));
    const familyCount = await Family.countDocuments();
    const input = { email: 'concurrente@example.com', password: 'ClaveFicticiaParaPruebas!123' };
    const responses = await Promise.all([request(app), request(app)].map(client =>
      client.post('/api/auth/register').send(input)));
    expect(responses.map(response => response.status).sort()).toEqual([201, 409]);
    expect(await Guardian.countDocuments({ email: input.email })).toBe(1);
    expect(await Family.countDocuments()).toBe(familyCount + 1);
    const family = await Family.findOne();
    await expect(Family.create({ familyCode: family.familyCode })).rejects.toMatchObject({ code: 11000 });
  });

  test.each(['regenerate', 'save'])('la cuenta persiste si falla %s y permite login posterior', async failure => {
    const method = failure === 'save' ? 'set' : 'destroy';
    const failingStore = jest.spyOn(sessionStore, method).mockImplementationOnce((...args) => {
      args.at(-1)(new Error('fallo ficticio del almacén de sesión'));
    });
    const client = request.agent(app);
    const input = { email: `parcial-${failure}@example.com`, password: 'ClaveFicticiaParaPruebas!123' };
    try {
      const registration = await client.post('/api/auth/register').send(input).expect(201);
      expect(registration.body.sessionCreated).toBe(false);
      expect(registration.headers['cache-control']).toBe('no-store');
      const guardian = await Guardian.findOne({ email: input.email });
      expect(guardian).not.toBeNull();
      expect(await Family.findById(guardian.familyId)).not.toBeNull();
      await client.get('/api/guardian/family').expect(401);
      await client.post('/api/auth/register').send(input).expect(409);
      await client.post('/api/auth/login').send(input).expect(200);
      const family = await client.get('/api/guardian/family').expect(200);
      expect(family.body.familyCode).toMatch(/^[A-Z0-9]{8}$/);
      expect(await Guardian.countDocuments({ email: input.email })).toBe(1);
    } finally {
      failingStore.mockRestore();
    }
  });
  test('dos cuentas tienen familias distintas y no pueden consultar la familia ajena', async () => {
    const first = request.agent(app);
    const second = request.agent(app);
    const password = 'ClaveFicticiaParaPruebas!123';
    const firstRegistration = await first.post('/api/auth/register')
      .send({ email: 'familia-a@example.com', password });
    const secondRegistration = await second.post('/api/auth/register')
      .send({ email: 'familia-b@example.com', password });
    expect(firstRegistration.status).toBe(201);
    expect(secondRegistration.status).toBe(201);

    const firstGuardian = await Guardian.findById(firstRegistration.body.guardian.id);
    const secondGuardian = await Guardian.findById(secondRegistration.body.guardian.id);
    expect(firstGuardian.familyId.toString()).not.toBe(secondGuardian.familyId.toString());

    const firstFamily = await first.get('/api/guardian/family');
    const secondFamily = await second.get('/api/guardian/family');
    expect(firstFamily.status).toBe(200);
    expect(secondFamily.status).toBe(200);
    expect(firstFamily.body.familyCode).not.toBe(secondFamily.body.familyCode);

    const spoofed = await first.get('/api/guardian/family').query({
      guardianId: secondGuardian.id,
      familyId: secondGuardian.familyId.toString()
    });
    expect(spoofed.body).toEqual(firstFamily.body);
    expect((await first.get(`/api/guardian/family/${secondGuardian.familyId}`)).status)
      .toBe(404);
    expect((await request(app).get('/api/guardian/family')).status).toBe(401);

    const cookie = firstRegistration.headers['set-cookie'][0].split(';')[0];
    const restored = await request(restartedApp)
      .get('/api/guardian/family').set('Cookie', cookie).expect(200);
    expect(restored.body).toEqual(firstFamily.body);
    await first.post('/api/auth/logout').expect(200);
    await request(restartedApp).get('/api/guardian/family').set('Cookie', cookie).expect(401);
    expect((await second.get('/api/guardian/family')).body).toEqual(secondFamily.body);
  });

  test('un fallo al persistir el Guardián revierte también la familia', async () => {
    const guardianCount = await Guardian.countDocuments();
    const familyCount = await Family.countDocuments();
    const db = mongoose.connection.db;
    const collection = Guardian.collection.collectionName;
    // MongoDB rechaza la segunda escritura de la transacción, tras crear la familia.
    await db.command({
      collMod: collection,
      validator: { $jsonSchema: { required: ['cib23TestOnly'] } },
      validationLevel: 'strict',
      validationAction: 'error'
    });
    try {
      const response = await request(app).post('/api/auth/register').send({
        email: 'rollback@example.com', password: 'ClaveFicticiaParaPruebas!123'
      });
      expect(response.status).toBe(500);
      expect(response.body).toEqual({ error: 'INTERNAL_SERVER_ERROR' });
      expect(await Guardian.countDocuments()).toBe(guardianCount);
      expect(await Family.countDocuments()).toBe(familyCount);
    } finally {
      await db.command({ collMod: collection, validator: {} });
    }
  });

  test('el límite persiste entre instancias y expira sin guardar correo ni contraseña', async () => {
    const input = { email: 'limite@example.com', password: 'ClaveFicticia!12345' };
    // Se lanzan juntas para comprobar también el límite con concurrencia real.
    const responses = await Promise.all(Array.from({ length: 6 }, () =>
      request(app).post('/api/auth/login').send(input)));
    expect(responses.filter(response => response.status === 401)).toHaveLength(5);
    expect(responses.filter(response => response.status === 429)).toHaveLength(1);

    const authRateLimiters = mongoRateLimiters();
    await authRateLimiters.ready;
    const restarted = baseApp.createApp({ sessionMiddleware, authRateLimiters });
    await request(restarted).post('/api/auth/login').send(input).expect(429);

    const counters = mongoose.connection.db.collection('auth_login_identity');
    const documents = await counters.find().toArray();
    expect(documents).toHaveLength(1);
    expect(documents[0].points).toBe(5);
    const accountCounter = await mongoose.connection.db.collection('auth_login_account').findOne();
    expect(accountCounter.points).toBe(5);
    expect(JSON.stringify(documents)).not.toContain(input.email);
    expect(JSON.stringify(documents)).not.toContain(input.password);
    expect(await counters.indexes()).toEqual(expect.arrayContaining([
      expect.objectContaining({ expireAfterSeconds: 0 }),
      expect.objectContaining({ unique: true })
    ]));
    await counters.updateMany({}, { $set: { expire: new Date(Date.now() - 1000) } });
    await request(restarted).post('/api/auth/login').send(input).expect(401);
  });

  // Mongo real y varias comprobaciones scrypt pueden superar 5 s en CI.
  test('Mongo conserva la comprobación por cuenta y el uso único del token entre instancias', async () => {
    const verify = jest.fn().mockResolvedValue(true);
    const verifier = { publicConfig: cData => ({ siteKey: 'publica-ficticia', cData }), verify };
    async function protectedApp() {
      const authRateLimiters = mongoRateLimiters(verifier);
      await authRateLimiters.ready;
      const result = baseApp.createApp({ sessionMiddleware, authRateLimiters });
      result.set('trust proxy', 1);
      return result;
    }
    const first = await protectedApp();
    const input = { email: 'distribuido@example.com', password: 'ClaveFicticia!12345' };
    for (let i = 0; i < 10; i++) {
      await request(first).post('/api/auth/login').set('X-Forwarded-For', `192.0.2.${i + 1}`)
        .send(input).expect(401);
    }
    const second = await protectedApp();
    await request(second).post('/api/auth/login').set('X-Forwarded-For', '192.0.2.100')
      .send(input).expect(403);
    verify.mockRejectedValueOnce(new Error('fallo ficticio del proveedor'));
    await request(second).post('/api/auth/login').set('X-Forwarded-For', '192.0.2.100')
      .send({ ...input, challengeToken: 'token-fallo-proveedor' }).expect(503);
    const accounts = mongoose.connection.db.collection('auth_login_account');
    expect((await accounts.findOne()).points).toBe(10);
    const identityCounts = await mongoose.connection.db.collection('auth_login_identity').find().toArray();
    expect(identityCounts.map(counter => counter.points).sort((a, b) => a - b))
      .toEqual([0, ...Array(10).fill(1)]);
    const responses = await Promise.all([first, second].map(server =>
      request(server).post('/api/auth/login').set('X-Forwarded-For', '192.0.2.100')
        .send({ ...input, challengeToken: 'token-concurrente-ficticio' })));
    expect(responses.map(response => response.status).sort()).toEqual([401, 403]);
    expect(verify).toHaveBeenCalledTimes(2);
    const tokens = await mongoose.connection.db.collection('auth_challenge_tokens').find().toArray();
    expect(tokens).toHaveLength(2);
    expect(JSON.stringify(tokens)).not.toContain('token-concurrente-ficticio');
  }, 30000);

  test('en Render Mongo mantiene un contador del visitante entre proxies concurrentes', async () => {
    const authRateLimiters = createAuthRateLimiters({
      storeClient: mongoose.connection.getClient(), dbName: mongoose.connection.name,
      secret: process.env.SESSION_SECRET, renderIngress: true
    });
    await authRateLimiters.ready;
    const server = baseApp.createApp({ sessionMiddleware, authRateLimiters });
    server.set('trust proxy', 1);
    const responses = await Promise.all(Array.from({ length: 6 }, (_, i) =>
      request(server).post('/api/auth/login')
        .set('CF-Connecting-IP', i % 2 === 0 ? '2001:db8::25' : '2001:0DB8:0000:0000:0000:0000:0000:0025')
        .set('X-Forwarded-For', `192.0.2.${i + 1}, 198.51.100.${i + 1}`)
        .send({ email: 'proxy-concurrente@example.com', password: 'FicticiaIncorrecta!123' })));
    expect(responses.filter(response => response.status === 401)).toHaveLength(5);
    expect(responses.filter(response => response.status === 429)).toHaveLength(1);
    const counters = await mongoose.connection.db.collection('auth_login_identity').find().toArray();
    expect(counters).toHaveLength(1);
    expect(counters[0].points).toBe(5);
  });

  test('shares the guardian read limit across two Express instances using MongoDB', async () => {
    const createLimits = () => createRouteRateLimiters({
      storeClient: mongoose.connection.getClient(),
      dbName: mongoose.connection.name,
      secret: process.env.SESSION_SECRET,
      policies: { ...ROUTE_RATE_LIMITS, guardianRead: { points: 1, duration: 60 } },
      renderIngress: true
    });
    const collection = mongoose.connection.db.collection('route_guardianRead');
    await collection.deleteMany({});
    try {
      const first = createLimits();
      const second = createLimits();
      await Promise.all([first.ready, second.ready]);
      const one = baseApp.createApp({ routeRateLimiters: first });
      const two = baseApp.createApp({ routeRateLimiters: second });

      await request(one).get('/api/guardian/family')
        .set('CF-Connecting-IP', '::ffff:192.0.2.83').expect(401);
      const blocked = await request(two).get('/api/guardian/profiles')
        .set('CF-Connecting-IP', '192.0.2.83').expect(429);
      expect(blocked.body.error).toBe('TOO_MANY_REQUESTS');
      expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
      await request(two).get('/api/guardian/profiles')
        .set('CF-Connecting-IP', '192.0.2.84').expect(401);
      const entries = await collection.find().toArray();
      expect(entries).toHaveLength(2);
      for (const entry of entries) expect(entry.key).toMatch(/^route_guardianRead:[0-9a-f]{64}$/);
    } finally {
      await collection.deleteMany({});
    }
  });

  test('OAuth entry shares its HMAC quota across app instances and concurrent requests', async () => {
    const client = mongoose.connection.getClient();
    const collection = client.db(mongoose.connection.name).collection('route_oauthStart');
    const options = {
      storeClient: client,
      dbName: mongoose.connection.name,
      secret: process.env.SESSION_SECRET,
      renderIngress: true,
      policies: { ...ROUTE_RATE_LIMITS, oauthStart: { points: 2, duration: 1 } }
    };
    const first = createRouteRateLimiters(options);
    const second = createRouteRateLimiters(options);
    await Promise.all([first.ready, second.ready]);
    function createApp(limits) {
      const app = express();
      app.get('/oauth', limits.oauthStart, (req, res) => res.sendStatus(204));
      app.use(sendRouteRateLimitError);
      return app;
    }
    const one = createApp(first);
    const two = createApp(second);
    const run = (app, ip) => request(app).get('/oauth').set('CF-Connecting-IP', ip);
    await collection.deleteMany({});
    try {
      const responses = await Promise.all([
        run(one, '::ffff:192.0.2.85'),
        run(two, '192.0.2.85'),
        run(one, '192.0.2.85')
      ]);
      expect(responses.map(response => response.status).sort()).toEqual([204, 204, 429]);
      expect(responses.find(response => response.status === 429).headers['retry-after']).toBe('1');
      const entry = await collection.findOne();
      expect(entry.key).toMatch(/^route_oauthStart:[0-9a-f]{64}$/);
      await run(two, '192.0.2.86').expect(204);
      await collection.updateOne({ key: entry.key }, { $set: { expire: new Date(0) } });
      await run(two, '192.0.2.85').expect(204);
    } finally {
      await collection.deleteMany({});
    }
  });
});
