
const os = require('node:os');
const mongoose = require('mongoose');
const { MongoStore } = require('connect-mongo');
const request = require('./helpers/supertest');

const baseApp = require('../src/app');
const { createSessionMiddleware } = require('../src/config/session');

const Guardian = require('../src/modules/auth/guardian.model');
const Family = require('../src/modules/profiles/family.model');
const ChildProfile = require('../src/modules/profiles/child-profile.model');

const { createAuthRateLimiters } = require('../src/modules/auth/auth-rate-limit');
const { ensureAuthIndexes } = require('../src/modules/auth/auth-indexes');
const {
  createChildPinRateLimiter
} = require('../src/modules/profiles/child-auth-rate-limit');
const {
  createChildFamilySelectionRateLimiter
} = require('../src/modules/profiles/child-family-select-rate-limit');
const {
  createChildPinChangeRateLimiter
} = require('../src/modules/profiles/child-pin-change-rate-limit');
const {
  createGuardianProfileRateLimiters
} = require('../src/modules/profiles/guardian-profile-rate-limit');
const {
  ensureChildProfileIndexes
} = require('../src/modules/profiles/child-profile-indexes');
const {
  verifyPassword
} = require('../src/modules/auth/password.service');

const describeWithMongo = process.env.RUN_MONGO_INTEGRATION === '1'
  ? describe
  : describe.skip;

const OWNED_COLLECTIONS = [
  'sessions',
  'auth_login_ip',
  'auth_login_identity',
  'auth_login_account',
  'auth_challenge_tokens',
  'auth_register_ip',
  'auth_register_email',
  'child_pin_profile',
  'child_pin_ip',
  'child_family_select_ip',
  'child_family_select_global',
  'child_pin_change_profile',
  'guardian_profile_create',
  'guardian_profile_reset'
];

describeWithMongo('integración real: perfiles y autenticación infantil', () => {
  let app;
  let sessionStore;
  let childPinRateLimiter;

  const previousAutoIndex = mongoose.get('autoIndex');

  beforeAll(async () => {
    const childMongoUri = process.env.CHILD_AUTH_MONGODB_URI;

    if (!childMongoUri) {
      throw new Error('CHILD_AUTH_MONGODB_URI debe configurarse para esta prueba.');
    }

    const mongoUri = new URL(childMongoUri);
    const databaseName = mongoUri.pathname.slice(1);
    const isLocalMongo = ['127.0.0.1', 'localhost'].includes(
      mongoUri.hostname
    );

    if (
      databaseName !== 'ciberheroes_cib20_ci' ||
      !isLocalMongo
    ) {
      throw new Error(
        'La integración infantil solo admite MongoDB local y la base ciberheroes_cib20_ci.'
      );
    }

    if (!process.env.SESSION_SECRET) {
      throw new Error('SESSION_SECRET debe configurarse para esta prueba.');
    }

    mongoose.set('autoIndex', false);

    await mongoose.connect(childMongoUri, {
      serverSelectionTimeoutMS: 10000,
      runtimeAdapters: { os }
    });

    await ensureChildProfileIndexes();
    await ensureAuthIndexes();
    await ChildProfile.createIndexes();

    sessionStore = MongoStore.create({
      clientPromise: Promise.resolve(mongoose.connection.getClient()),
      collectionName: 'sessions',
      ttl: 60 * 60
    });

    const sessionMiddleware = createSessionMiddleware({
      store: sessionStore
    });

    const storeClient = mongoose.connection.getClient();
    const dbName = mongoose.connection.name;
    const secret = process.env.SESSION_SECRET;

    const authRateLimiters = createAuthRateLimiters({
      storeClient,
      dbName,
      secret
    });

    childPinRateLimiter = createChildPinRateLimiter({
      storeClient,
      dbName,
      secret
    });
    const childFamilySelectionRateLimiter = createChildFamilySelectionRateLimiter({
      storeClient,
      dbName,
      secret
    });
    const childPinChangeRateLimiter = createChildPinChangeRateLimiter({
      storeClient,
      dbName,
      secret
    });
    const guardianProfileRateLimiters = createGuardianProfileRateLimiters({
      storeClient,
      dbName,
      secret
    });

    await Promise.all([
      authRateLimiters.ready,
      childPinRateLimiter.ready,
      childFamilySelectionRateLimiter.ready,
      childPinChangeRateLimiter.ready,
      guardianProfileRateLimiters.ready
    ]);

    app = baseApp.createApp({
      sessionMiddleware,
      authRateLimiters,
      childPinRateLimiter,
      childFamilySelectionRateLimiter,
      childPinChangeRateLimiter,
      guardianProfileRateLimiters
    });
  }, 30000);

  beforeEach(async () => {
    await Promise.all([
      Guardian.deleteMany({}),
      Family.deleteMany({}),
      ChildProfile.deleteMany({})
    ]);

    for (const name of OWNED_COLLECTIONS) {
      await mongoose.connection.db.collection(name).deleteMany({});
    }
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      for (const name of OWNED_COLLECTIONS) {
        await mongoose.connection.db.collection(name).deleteMany({});
      }

      await Promise.all([
        Guardian.deleteMany({}),
        Family.deleteMany({}),
        ChildProfile.deleteMany({})
      ]);
    }

    if (sessionStore) {
      await sessionStore.close();
    }

    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }

    mongoose.set('autoIndex', previousAutoIndex);
  }, 30000);

  test('distingue reservas simultáneas de fallos y solo fija el bloqueo al quinto fallo', async () => {
    const limiter = createChildPinRateLimiter({
      storeClient: mongoose.connection.getClient(),
      dbName: mongoose.connection.name,
      secret: process.env.SESSION_SECRET
    });
    await limiter.ready;
    const profileId = new mongoose.Types.ObjectId().toHexString();
    const collection = mongoose.connection.db.collection('child_pin_profile');

    const simultaneous = await Promise.all(
      Array.from({ length: 5 }, () => limiter.consumeProfile(profileId))
    );
    expect(simultaneous.every(reservation => reservation.allowed)).toBe(true);
    const window = await collection.findOne({});
    expect(window.points).toBe(0);
    expect(window.pending).toHaveLength(5);
    await expect(limiter.consumeProfile(profileId)).resolves.toEqual({
      allowed: false,
      retryAfter: 1
    });
    await expect(simultaneous[0].recordFailure()).resolves.toBe(true);
    await expect(simultaneous[0].recordFailure()).resolves.toBe(false);
    const releases = await Promise.all(simultaneous.slice(1).map(slot => slot.refund()));
    expect(releases).toEqual([true, true, true, true]);
    await expect(simultaneous[1].refund()).resolves.toBe(false);
    expect(await collection.findOne({ key: window.key })).toMatchObject({
      points: 1,
      pending: [],
      expire: window.expire
    });

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const reservation = await limiter.consumeProfile(profileId);
      expect(reservation.allowed).toBe(true);
      await reservation.recordFailure();
    }
    const locked = await collection.findOne({ key: window.key });
    expect(locked.points).toBe(5);
    expect(locked.pending).toEqual([]);
    await expect(limiter.consumeProfile(profileId)).resolves.toEqual({
      allowed: false,
      retryAfter: expect.any(Number)
    });
    const rejected = await limiter.consumeProfile(profileId);
    expect(rejected.retryAfter).toBeGreaterThan(1);
    expect(await collection.findOne({ key: window.key })).toEqual(locked);
  });

  test('recupera un cupo abandonado y descarta el resultado de la reserva vencida', async () => {
    const limiter = createChildPinRateLimiter({
      storeClient: mongoose.connection.getClient(),
      dbName: mongoose.connection.name,
      secret: process.env.SESSION_SECRET
    });
    await limiter.ready;
    const profileId = new mongoose.Types.ObjectId().toHexString();
    const collection = mongoose.connection.db.collection('child_pin_profile');
    const old = await limiter.consumeProfile(profileId);
    const window = await collection.findOne({});

    await collection.updateOne({ key: window.key }, { $set: { 'pending.0.expiresAt': new Date(0) } });
    const current = await limiter.consumeProfile(profileId);
    expect(current.allowed).toBe(true);
    await expect(old.refund()).resolves.toBe(false);
    await expect(old.recordFailure()).resolves.toBe(false);
    expect(await collection.findOne({ key: window.key })).toMatchObject({
      points: 0,
      pending: [expect.objectContaining({ id: expect.any(String) })]
    });
    await expect(current.refund()).resolves.toBe(true);
  });

  test('al vencer la cuota, mantiene ambas reservas y registra el fallo en la nueva ventana', async () => {
    const id = new mongoose.Types.ObjectId().toHexString();
    const collection = mongoose.connection.db.collection('child_pin_profile');
    const initial = await childPinRateLimiter.consumeProfile(id);
    await initial.refund();
    const { key } = await collection.findOne({});
    const endsSoon = new Date(Date.now() + 10_000);
    await collection.updateOne({ key }, { $set: { points: 3, windowEndsAt: endsSoon, expire: endsSoon } });

    const correct = await childPinRateLimiter.consumeProfile(id);
    const incorrect = await childPinRateLimiter.consumeProfile(id);
    expect(correct.allowed && incorrect.allowed).toBe(true);
    const admitted = await collection.findOne({ key });
    expect(admitted.windowEndsAt.getTime()).toBe(endsSoon.getTime());
    for (const attempt of admitted.pending) {
      expect(attempt.expiresAt.getTime()).toBeGreaterThan(endsSoon.getTime());
      expect(admitted.expire.getTime()).toBeGreaterThanOrEqual(attempt.expiresAt.getTime());
    }

    // Simula el paso de la ventana sin cambiar el plazo de las reservas ni esperar un temporizador.
    await collection.updateOne({ key }, { $set: { windowEndsAt: new Date(0) } });
    await expect(correct.refund()).resolves.toBe(true);
    expect(await collection.findOne({ key })).toMatchObject({ points: 3 });
    await expect(incorrect.recordFailure()).resolves.toBe(true);
    expect(await collection.findOne({ key })).toMatchObject({
      points: 1,
      pending: [],
      windowEndsAt: expect.any(Date)
    });
  });

  test('un PIN personal correcto crea sesión plena si la cuota vence después de admitirlo', async () => {
    const guardian = await registerGuardian('quota-window@example.com');
    const profile = await createChildProfile(guardian);
    const child = request.agent(app);
    await loginChild(child, profile.id, '123456');
    await child.post('/api/child/pin/change')
      .send({ newPin: '654321', confirmationPin: '654321' })
      .expect(200);
    await child.post('/api/auth/logout').set('X-Logout-Scope', 'child').expect(200);
    await selectChildFamily(child, profile.id);

    const collection = mongoose.connection.db.collection('child_pin_profile');
    const { key } = await collection.findOne({});
    const endsSoon = new Date(Date.now() + 10_000);
    await collection.updateOne({ key }, { $set: { points: 0, windowEndsAt: endsSoon, expire: endsSoon } });
    const reserve = childPinRateLimiter.consumeProfile;
    const interceptedReserve = jest.spyOn(childPinRateLimiter, 'consumeProfile')
      .mockImplementationOnce(async id => {
        const admitted = await reserve(id);
        expect(admitted.allowed).toBe(true);
        await collection.updateOne({ key }, { $set: { windowEndsAt: new Date(0) } });
        const nextWindow = await reserve(id);
        expect(nextWindow.allowed).toBe(true);
        await nextWindow.recordFailure();
        return admitted;
      });

    try {
      const response = await child.post('/api/child/pin/verify')
        .send({ profileId: profile.id, pin: '654321' })
        .expect(200);
      expect(response.body).toMatchObject({ status: 'VERIFIED', profile: { mustChangePin: false } });
      await child.get('/api/child/session').expect(200);
      expect(await collection.findOne({ key })).toMatchObject({ points: 1, pending: [] });
    } finally {
      interceptedReserve.mockRestore();
    }
  }, 30000);

  test('las verificaciones concurrentes de PIN solo registran fallos confirmados', async () => {
    const guardian = await registerGuardian('quota-parallel@example.com');
    const profile = await createChildProfile(guardian);
    const setup = request.agent(app);
    await loginChild(setup, profile.id, '123456');
    await setup.post('/api/child/pin/change')
      .send({ newPin: '654321', confirmationPin: '654321' })
      .expect(200);
    await setup.post('/api/auth/logout').set('X-Logout-Scope', 'child').expect(200);

    const attempts = [
      { pin: '654321', expectedStatus: 200 },
      { pin: '234567', expectedStatus: 401 },
      { pin: '654321', expectedStatus: 200 },
      { pin: '345678', expectedStatus: 401 },
      { pin: '456789', expectedStatus: 401 }
    ].map(attempt => ({ ...attempt, child: request.agent(app) }));
    for (const { child } of attempts) {
      await selectChildFamily(child, profile.id);
    }

    const responses = await Promise.all(attempts.map(async ({ child, pin, expectedStatus }) => {
      const response = await child.post('/api/child/pin/verify').send({ profileId: profile.id, pin });
      return { child, expectedStatus, response };
    }));
    for (const { child, expectedStatus, response } of responses) {
      expect(response.status).toBe(expectedStatus);
      if (expectedStatus === 200) {
        expect(response.body).toMatchObject({ status: 'VERIFIED', profile: { mustChangePin: false } });
        await child.get('/api/child/session').expect(200);
      } else {
        expect(response.body).toEqual({ error: 'INVALID_CREDENTIALS' });
      }
    }

    const collection = mongoose.connection.db.collection('child_pin_profile');
    expect(await collection.findOne({})).toMatchObject({ points: 3, pending: [] });
  }, 30000);

  async function registerGuardian(email) {
    const guardianAgent = request.agent(app);

    const response = await guardianAgent
      .post('/api/auth/register')
      .send({
        email,
        password: 'ClaveSegura123!abc'
      });

    expect(response.status).toBe(201);
    guardianAgent.initialSessionCookie = response.headers['set-cookie']
      ?.find((cookie) => cookie.startsWith('ciberheroes.sid='))
      ?.split(';')[0];

    return guardianAgent;
  }

  async function createChildProfile(guardianAgent) {
    const response = await guardianAgent
      .post('/api/guardian/profiles')
      .send({
        nickname: 'Pipo',
        avatarId: 'zorro',
        temporaryPin: '123456',
        confirmationPin: '123456'
      });

    expect(response.status).toBe(201);

    return response.body.profile;
  }

  async function selectChildFamily(childAgent, profileId) {
    const profile = await ChildProfile.findById(profileId).select('familyId');
    const family = await Family.findById(profile.familyId).select('familyCode');
    return childAgent.post('/api/child/family/select')
      .set('CF-Connecting-IP', '192.0.2.1')
      .send({ familyCode: family.familyCode })
      .expect(200);
  }

  async function loginChild(childAgent, profileId, pin, expectedStatus = 200) {
    await selectChildFamily(childAgent, profileId);
    return childAgent.post('/api/child/login')
      .send({ profileId, pin })
      .expect(expectedStatus);
  }

  test('la sesión restringida solo restaura el perfil propio y no otorga permisos de Guardián', async () => {
    const guardian = await registerGuardian('guardian-restricted@example.com');
    const ownProfile = await createChildProfile(guardian);
    const otherGuardian = await registerGuardian('guardian-other-restricted@example.com');
    const otherProfile = await createChildProfile(otherGuardian);
    const otherFamily = await otherGuardian.get('/api/guardian/family').expect(200);
    const login = await loginChild(request.agent(app), ownProfile.id, '123456');
    const cookie = login.headers['set-cookie'].find(value => value.startsWith('ciberheroes.sid=')).split(';')[0];

    const otherProfileRoute = `/api/guardian/profiles/${otherProfile.id}`;
    const denial = { error: 'AUTHENTICATION_REQUIRED' };
    await request(app).get('/api/guardian/family').set('Cookie', cookie).expect(401, denial);
    await request(app).get('/api/guardian/profiles').set('Cookie', cookie).expect(401, denial);
    await request(app).post('/api/guardian/profiles').set('Cookie', cookie).expect(401, denial);
    await request(app).patch(otherProfileRoute).set('Cookie', cookie).expect(401, denial);
    await request(app).post(`${otherProfileRoute}/pin/reset`).set('Cookie', cookie).expect(401, denial);
    await request(app).delete(otherProfileRoute).set('Cookie', cookie).expect(401, denial);

    for (const route of ['/api/child/family/select', '/api/child/family/lookup']) {
      await request(app).post(route).set('Cookie', cookie)
        .send({ familyCode: otherFamily.body.familyCode })
        .expect(403, { error: 'INVALID_SESSION_STATE' });
    }
    await request(app).get('/api/child/session').set('Cookie', cookie)
      .query({ profileId: otherProfile.id })
      .expect(200, { profile: ownProfile });
  });

  test('el vencimiento de la sesión restringida impide cambiar el PIN', async () => {
    const guardian = await registerGuardian('guardian-restricted-expiry@example.com');
    const profile = await createChildProfile(guardian);
    const childAgent = request.agent(app);
    const login = await loginChild(childAgent, profile.id, '123456');
    const cookie = login.headers['set-cookie'].find(value => value.startsWith('ciberheroes.sid=')).split(';')[0];
    const sessions = mongoose.connection.db.collection('sessions');
    const restricted = await sessions.findOne({
      session: { $regex: '"sessionRole":"child"' }
    });
    const session = JSON.parse(restricted.session);
    session.flowExpiresAt = new Date(Date.now() - 1).toISOString();
    await sessions.updateOne({ _id: restricted._id }, { $set: { session: JSON.stringify(session) } });

    await request(app).post('/api/child/pin/change').set('Cookie', cookie)
      .send({ newPin: '654321', confirmationPin: '654321' })
      .expect(401, { error: 'SESSION_EXPIRED' });
    expect(await sessions.findOne({ _id: restricted._id })).toBeNull();
    await request(app).get('/api/child/session').set('Cookie', cookie)
      .expect(401, { error: 'CHILD_AUTHENTICATION_REQUIRED' });
    await guardian.get('/api/guardian/profiles').expect(200, { profiles: [profile] });
  });

  test.each(['/api/child/logout', '/api/auth/logout'])(
    '%s revoca la cookie de la sesión restringida en el servidor',
    async (route) => {
      const guardian = await registerGuardian('guardian-restricted-logout@example.com');
      const profile = await createChildProfile(guardian);
      const login = await loginChild(request.agent(app), profile.id, '123456');
      const cookie = login.headers['set-cookie'].find(value => value.startsWith('ciberheroes.sid=')).split(';')[0];

      const logout = await request(app).post(route).set('Cookie', cookie)
        .set('X-Logout-Scope', 'child').expect(200);
      expect(logout.headers['set-cookie']?.join(';')).toMatch(
        /ciberheroes\.sid=;.*Expires=Thu, 01 Jan 1970 00:00:00 GMT/i
      );
      await request(app).post('/api/child/pin/change').set('Cookie', cookie)
        .send({ newPin: '654321', confirmationPin: '654321' })
        .expect(401, { error: 'CHILD_AUTHENTICATION_REQUIRED' });
      await request(app).get('/api/child/session').set('Cookie', cookie)
        .expect(401, { error: 'CHILD_AUTHENTICATION_REQUIRED' });
    }
  );

  test('crea el perfil, guarda el hash y exige cambiar el PIN temporal', async () => {
    const guardianAgent = await registerGuardian(
      'guardian-integration@example.com'
    );

    const createdProfile = await createChildProfile(guardianAgent);

    expect(createdProfile).toEqual({
      id: expect.any(String),
      nickname: 'Pipo',
      avatarId: 'zorro',
      mustChangePin: true
    });

    expect(createdProfile).not.toHaveProperty('pinHash');
    expect(createdProfile).not.toHaveProperty('temporaryPin');

    const storedProfile = await ChildProfile.findById(
      createdProfile.id
    ).select('+pinHash');

    expect(storedProfile).not.toBeNull();
    expect(storedProfile.pinHash).not.toBe('123456');
    expect(
      await verifyPassword('123456', storedProfile.pinHash)
    ).toBe(true);
    expect(storedProfile.mustChangePin).toBe(true);

    const childAgent = request.agent(app);
    const family = await guardianAgent.get('/api/guardian/family').expect(200);
    const selection = await childAgent.post('/api/child/family/select')
      .send({ familyCode: family.body.familyCode })
      .expect(200);

    expect(selection.body.profiles).toEqual([{
      id: createdProfile.id,
      nickname: 'Pipo',
      avatarId: 'zorro'
    }]);
    expect(JSON.stringify(selection.body)).not.toMatch(
      /familyId|familySelectionId|pinVersion|pinHash/
    );

    const login = await childAgent.post('/api/child/login')
      .send({ profileId: createdProfile.id, pin: '123456' })
      .expect(200);

    expect(login.status).toBe(200);
    expect(login.body.profile).toEqual({
      id: createdProfile.id,
      nickname: 'Pipo',
      avatarId: 'zorro',
      mustChangePin: true
    });

    expect(login.body.profile).not.toHaveProperty('pinHash');

    // La sesión infantil no hereda permisos del Guardián.
    await childAgent
      .get('/api/guardian/family')
      .expect(401);

    const childSession = await childAgent.get('/api/child/session').expect(200);
    expect(childSession.headers['cache-control']).toBe('no-store');
    expect(childSession.body.profile).toEqual(login.body.profile);
    expect(JSON.stringify(childSession.body)).not.toMatch(
      /pinVersion|authVersion|pinHash/
    );

    const sessions = mongoose.connection.db.collection('sessions');
    const restricted = await sessions.findOne({
      session: { $regex: '"sessionRole":"child"' }
    });
    expect(JSON.parse(restricted.session)).toMatchObject({
      childProfileId: createdProfile.id,
      mustChangePin: true
    });

    for (const route of ['/api/child/family/select', '/api/child/family/lookup']) {
      const denied = await childAgent.post(route)
        .send({ familyCode: family.body.familyCode })
        .expect(403, { error: 'INVALID_SESSION_STATE' });
      expect(denied.headers['set-cookie']).toBeUndefined();
    }

    await childAgent.post('/api/child/login')
      .send({ profileId: createdProfile.id, pin: '123456' })
      .expect(401, { error: 'FAMILY_SELECTION_REQUIRED' });
    await childAgent.post('/api/child/pin/verify')
      .send({ profileId: createdProfile.id, pin: '123456' })
      .expect(401, { error: 'INVALID_CREDENTIALS', resetSelection: true });

    for (const route of ['/api/lecciones', '/api/lecciones/1']) {
      await childAgent.get(route).expect(403, { error: 'PIN_CHANGE_REQUIRED' });
    }
    await childAgent.post('/api/lecciones/1/responder')
      .send({ questionId: 1, answer: 2 })
      .expect(403, { error: 'PIN_CHANGE_REQUIRED' });

    expect(await sessions.countDocuments({})).toBe(2);
    expect((await sessions.findOne({ _id: restricted._id })).session).toEqual(restricted.session);
    await childAgent.get('/api/child/session').expect(200, childSession.body);

    // La sesión original del Guardián sigue funcionando.
    await guardianAgent
      .get('/api/guardian/family')
      .expect(200);

    const changePin = await childAgent
      .post('/api/child/change-pin')
      .send({
        newPin: '654321',
        confirmationPin: '654321'
      });

    expect(changePin.status).toBe(200);
    expect(changePin.body.profile.mustChangePin).toBe(false);

    const updatedProfile = await ChildProfile.findById(
      createdProfile.id
    ).select('+pinHash');

    expect(updatedProfile.mustChangePin).toBe(false);

    expect(
      await verifyPassword('123456', updatedProfile.pinHash)
    ).toBe(false);

    expect(
      await verifyPassword('654321', updatedProfile.pinHash)
    ).toBe(true);

    // El PIN temporal ya no permite iniciar sesión.
    const oldPinAgent = request.agent(app);

    const oldPin = await loginChild(oldPinAgent, createdProfile.id, '123456', 401);

    // El PIN definitivo sí permite iniciar sesión.
    const newPinAgent = request.agent(app);

    const definitiveLogin = await loginChild(
      newPinAgent,
      createdProfile.id,
      '654321'
    );

    expect(definitiveLogin.status).toBe(200);
    expect(definitiveLogin.body.profile.mustChangePin).toBe(false);
    await newPinAgent.get('/api/lecciones').expect(200);

    const guardianProfiles = await guardianAgent.get('/api/guardian/profiles').expect(200);
    expect(guardianProfiles.body).toEqual({
      profiles: [{ ...createdProfile, mustChangePin: false }]
    });
    for (const response of [selection, login, childSession, changePin, oldPin, definitiveLogin, guardianProfiles]) {
      const body = JSON.stringify(response.body);
      for (const sensitive of ['123456', '654321', storedProfile.pinHash, updatedProfile.pinHash]) {
        expect(body.includes(sensitive)).toBe(false);
      }
    }

    const malformed = await childAgent.post('/api/child/pin/change')
      .set('Content-Type', 'application/json')
      .send('{"newPin":"654321",')
      .expect(400, { error: 'INVALID_INPUT' });
    expect(malformed.text.includes('654321')).toBe(false);
  }, 30000);

  test('impide que un Guardián consulte o modifique perfiles de otra familia', async () => {
    const firstGuardian = await registerGuardian(
      'guardian-one@example.com'
    );

    const secondGuardian = await registerGuardian(
      'guardian-two@example.com'
    );

    const firstProfile = await createChildProfile(firstGuardian);

    const secondFamilyProfiles = await secondGuardian
      .get('/api/guardian/profiles');

    expect(secondFamilyProfiles.status).toBe(200);
    expect(secondFamilyProfiles.body).toEqual({
      profiles: []
    });

    const unauthorizedUpdate = await secondGuardian
      .patch(`/api/guardian/profiles/${firstProfile.id}`)
      .send({
        nickname: 'Perfil ajeno'
      });

    expect(unauthorizedUpdate.status).toBe(404);
    expect(unauthorizedUpdate.body).toEqual({
      error: 'PROFILE_NOT_FOUND'
    });

    const originalProfile = await ChildProfile.findById(
      firstProfile.id
    );

    expect(originalProfile.nickname).toBe('Pipo');

    const firstFamilyProfiles = await firstGuardian
      .get('/api/guardian/profiles');

    expect(firstFamilyProfiles.status).toBe(200);
    expect(firstFamilyProfiles.body.profiles).toHaveLength(1);
    expect(firstFamilyProfiles.body.profiles[0].nickname).toBe('Pipo');
  });

  test('limita la búsqueda familiar incluso cuando los códigos no existen', async () => {
    const guardianAgent = await registerGuardian(
      'guardian-family-select-limit@example.com'
    );
    await createChildProfile(guardianAgent);
    const family = await guardianAgent.get('/api/guardian/family').expect(200);
    const invalidCode = `${family.body.familyCode[0] === 'A' ? 'B' : 'A'}${
      family.body.familyCode.slice(1)
    }`;
    const childAgent = request.agent(app);

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await childAgent.post('/api/child/family/select')
        .send({ familyCode: invalidCode })
        .expect(404, { error: 'FAMILY_NOT_FOUND' });
    }

    const blockedSelection = await childAgent
      .post('/api/child/family/select')
      .send({ familyCode: family.body.familyCode })
      .expect(429);

    expect(blockedSelection.body).toEqual({
      error: 'FAMILY_LOOKUP_RATE_LIMITED',
      retryAfter: expect.any(Number)
    });
    expect(blockedSelection.headers['retry-after']).toBeTruthy();
  }, 30000);

  test('impide que un Guardián elimine un perfil de otra familia', async () => {
    const profileOwner = await registerGuardian(
      'guardian-delete-owner@example.com'
    );
    const otherGuardian = await registerGuardian(
      'guardian-delete-other@example.com'
    );
    const profile = await createChildProfile(profileOwner);

    await otherGuardian
      .delete(`/api/guardian/profiles/${profile.id}`)
      .expect(404, { error: 'PROFILE_NOT_FOUND' });

    const unchangedProfile = await ChildProfile.findById(profile.id);
    expect(unchangedProfile.active).toBe(true);
    expect(unchangedProfile.nickname).toBe('Pipo');
  });

  test('la búsqueda no reemplaza una sesión adulta y exige cerrar sesión para cambiar de rol', async () => {
    const guardianAgent = await registerGuardian('guardian-role-switch@example.com');
    const profile = await createChildProfile(guardianAgent);
    const family = await guardianAgent.get('/api/guardian/family').expect(200);
    const oldGuardianCookie = guardianAgent.initialSessionCookie;

    await guardianAgent.post('/api/child/family/lookup')
      .send({ familyCode: family.body.familyCode })
      .expect(403, { error: 'INVALID_SESSION_STATE' });
    await guardianAgent.get('/api/guardian/family').expect(200);

    await guardianAgent.post('/api/auth/logout').expect(200);
    const selection = await guardianAgent.post('/api/child/family/lookup')
      .send({ familyCode: family.body.familyCode })
      .expect(200);
    const selectedSessionCookie = selection.headers['set-cookie']
      .find((cookie) => cookie.startsWith('ciberheroes.sid='))
      .split(';')[0];
    expect(selectedSessionCookie).not.toBe(oldGuardianCookie);

    await guardianAgent.get('/api/guardian/family')
      .expect(401, { error: 'AUTHENTICATION_REQUIRED' });
    if (oldGuardianCookie) {
      await request(app)
        .get('/api/guardian/family')
        .set('Cookie', `ciberheroes.sid=${oldGuardianCookie}`)
        .expect(401, { error: 'AUTHENTICATION_REQUIRED' });
    }

    const login = await guardianAgent.post('/api/child/pin/verify')
      .send({ profileId: profile.id, pin: '123456' })
      .expect(200);
    const childSessionCookie = login.headers['set-cookie']
      .find((cookie) => cookie.startsWith('ciberheroes.sid='))
      .split(';')[0];
    expect(childSessionCookie).not.toBe(selectedSessionCookie);
    await guardianAgent.get('/api/child/session').expect(200);
    await guardianAgent.get('/api/guardian/family')
      .expect(401, { error: 'AUTHENTICATION_REQUIRED' });
  });

  test('permite PIN temporales iguales sin compararlos ni revelarlos', async () => {
    const guardianAgent = await registerGuardian('guardian-pin-privacy@example.com');
    const firstProfile = await createChildProfile(guardianAgent);
    const childAgent = request.agent(app);
    await loginChild(childAgent, firstProfile.id, '123456');
    await childAgent.post('/api/child/change-pin')
      .send({ newPin: '654321', confirmationPin: '654321' }).expect(200);

    const second = await guardianAgent.post('/api/guardian/profiles').send({
      nickname: 'Luna', avatarId: 'gato',
      temporaryPin: '654321', confirmationPin: '654321'
    });
    expect(second.status).toBe(201);

    const duplicatePending = await guardianAgent.post('/api/guardian/profiles').send({
      nickname: 'Sol', avatarId: 'zorro',
      temporaryPin: '654321', confirmationPin: '654321'
    });
    expect(duplicatePending.status).toBe(201);
    expect(JSON.stringify(duplicatePending.body)).not.toContain('654321');
  });

  test('regenera la sesión al completar el PIN temporal e invalida el ID anterior', async () => {
    const guardianAgent = await registerGuardian('guardian-pin-session-regen@example.com');
    const profile = await createChildProfile(guardianAgent);
    const childAgent = request.agent(app);
    const login = await loginChild(childAgent, profile.id, '123456');
    const oldSessionCookie = login.headers['set-cookie']
      .find(cookie => cookie.startsWith('ciberheroes.sid='))
      .split(';')[0];

    await childAgent.post('/api/child/change-pin')
      .send({ newPin: '654321', confirmationPin: '654321' }).expect(200);

    await request(app).get('/api/lecciones')
      .set('Cookie', oldSessionCookie)
      .expect(401, { error: 'CHILD_AUTHENTICATION_REQUIRED' });
    await childAgent.get('/api/lecciones').expect(200);
  });

  test('rechaza PIN vencido, permite restablecerlo y revoca la sesión anterior', async () => {
    const guardianAgent = await registerGuardian('guardian-pin-expiry@example.com');
    const profile = await createChildProfile(guardianAgent);
    const oldChildAgent = request.agent(app);
    await loginChild(oldChildAgent, profile.id, '123456');

    await ChildProfile.updateOne(
      { _id: profile.id },
      { $set: { temporaryPinExpiresAt: new Date(Date.now() - 1) } }
    );
    await oldChildAgent.post('/api/child/change-pin')
      .send({ newPin: '654321', confirmationPin: '654321' })
      .expect(403, { error: 'TEMPORARY_PIN_EXPIRED' });
    const expiredLoginAgent = request.agent(app);
    await selectChildFamily(expiredLoginAgent, profile.id);
    await expiredLoginAgent.post('/api/child/login')
      .send({ profileId: profile.id, pin: '123456' })
      .expect(401, { error: 'INVALID_CREDENTIALS' });

    const reset = await guardianAgent.post(`/api/guardian/profiles/${profile.id}/pin/reset`)
      .send({ temporaryPin: '654321', confirmationPin: '654321' });
    expect(reset.status).toBe(200);
    expect(reset.body.profile.mustChangePin).toBe(true);
    expect(JSON.stringify(reset.body)).not.toContain('654321');

    // La versión del PIN revoca cualquier sesión previa al reset.
    await oldChildAgent.get('/api/lecciones')
      .expect(401, { error: 'CHILD_AUTHENTICATION_REQUIRED' });

    const refreshedChildAgent = request.agent(app);
    await loginChild(refreshedChildAgent, profile.id, '654321');
    await refreshedChildAgent.post('/api/child/change-pin')
      .send({ newPin: '777777', confirmationPin: '777777' }).expect(200);
  });

  test('restablecer el PIN invalida inmediatamente las sesiones infantiles anteriores', async () => {
    const guardianAgent = await registerGuardian('guardian-session-revoke@example.com');
    const profile = await createChildProfile(guardianAgent);
    const oldChildAgent = request.agent(app);

    await loginChild(oldChildAgent, profile.id, '123456');

    await guardianAgent.post(`/api/guardian/profiles/${profile.id}/pin/reset`)
      .send({ temporaryPin: '654321', confirmationPin: '654321' })
      .expect(200);

    await oldChildAgent.get('/api/lecciones')
      .expect(401, { error: 'CHILD_AUTHENTICATION_REQUIRED' });

    const newChildAgent = request.agent(app);
    const newPinLogin = await loginChild(newChildAgent, profile.id, '654321');
    expect(newPinLogin.status).toBe(200);
    expect(newPinLogin.body.profile).toMatchObject({
      id: profile.id,
      mustChangePin: true
    });
  });

  // Incluye registro y dos accesos con scrypt sobre Mongo real.
  test('logout destruye la sesión infantil y un perfil eliminado pierde acceso', async () => {
    const guardianAgent = await registerGuardian('guardian-logout@example.com');
    const profile = await createChildProfile(guardianAgent);
    const childAgent = request.agent(app);
    await loginChild(childAgent, profile.id, '123456');

    const logout = await childAgent.post('/api/auth/logout')
      .expect(200, { message: 'Sesión cerrada' });
    expect(logout.headers['set-cookie']?.join(';')).toMatch(
      /ciberheroes\.sid=;.*Expires=Thu, 01 Jan 1970 00:00:00 GMT/i
    );
    await childAgent.get('/api/lecciones')
      .expect(401, { error: 'CHILD_AUTHENTICATION_REQUIRED' });

    await guardianAgent.post('/api/child/logout')
      .expect(401, { error: 'CHILD_AUTHENTICATION_REQUIRED' });
    await guardianAgent.get('/api/guardian/family').expect(200);

    const activeChildAgent = request.agent(app);
    await loginChild(activeChildAgent, profile.id, '123456');
    await guardianAgent.delete(`/api/guardian/profiles/${profile.id}`).expect(200);
    await activeChildAgent.get('/api/lecciones')
      .expect(401, { error: 'CHILD_AUTHENTICATION_REQUIRED' });
  }, 30000);

  test('logout común cierra selección familiar y sesión de cambio de PIN', async () => {
    const guardianAgent = await registerGuardian('guardian-child-logout-states@example.com');
    const profile = await createChildProfile(guardianAgent);
    const family = await guardianAgent.get('/api/guardian/family').expect(200);

    const selectionAgent = request.agent(app);
    await selectionAgent.post('/api/child/family/select')
      .send({ familyCode: family.body.familyCode })
      .expect(200);
    await selectionAgent.post('/api/auth/logout')
      .expect(200, { message: 'Sesión cerrada' });
    await selectionAgent.post('/api/child/login')
      .send({ profileId: profile.id, pin: '123456' })
      .expect(401, { error: 'FAMILY_SELECTION_REQUIRED' });

    const temporaryAgent = request.agent(app);
    await loginChild(temporaryAgent, profile.id, '123456');
    await temporaryAgent.post('/api/auth/logout').set('X-Logout-Scope', 'child')
      .expect(200, { message: 'Sesión cerrada' });
    await temporaryAgent.get('/api/child/session')
      .expect(401, { error: 'CHILD_AUTHENTICATION_REQUIRED' });
  });

  test('solo una de dos asignaciones simultáneas del mismo apodo familiar se guarda', async () => {
    const guardianAgent = await registerGuardian('guardian-race-create@example.com');
    const submit = (nickname) => guardianAgent.post('/api/guardian/profiles').send({
      nickname, avatarId: 'zorro',
      temporaryPin: '314159', confirmationPin: '314159'
    });

    const responses = await Promise.all([submit('Luna'), submit(' luna ')]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    const repeated = await submit('Tercero');
    expect(repeated.status).toBe(201);
    const profiles = await guardianAgent.get('/api/guardian/profiles').expect(200);
    expect(profiles.body.profiles).toHaveLength(2);
  });

  test('familias diferentes pueden usar el mismo PIN temporal', async () => {
    const firstGuardian = await registerGuardian('guardian-pin-family-a@example.com');
    const secondGuardian = await registerGuardian('guardian-pin-family-b@example.com');

    const [first, second] = await Promise.all([
      firstGuardian.post('/api/guardian/profiles').send({
        nickname: 'Luna', avatarId: 'zorro',
        temporaryPin: '271828', confirmationPin: '271828'
      }),
      secondGuardian.post('/api/guardian/profiles').send({
        nickname: 'Sol', avatarId: 'gato',
        temporaryPin: '271828', confirmationPin: '271828'
      })
    ]);
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
  });

  test('restablecimientos simultáneos usan control de versión y no se pisan', async () => {
    const guardianAgent = await registerGuardian('guardian-race-reset@example.com');
    const profile = await createChildProfile(guardianAgent);
    const reset = (pin) => guardianAgent
      .post(`/api/guardian/profiles/${profile.id}/pin/reset`)
      .send({ temporaryPin: pin, confirmationPin: pin });

    const responses = await Promise.all([reset('111111'), reset('222222')]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const stored = await ChildProfile.findById(profile.id).select('+pinHash');
    const winningPin = responses[0].status === 200 ? '111111' : '222222';
    expect(await verifyPassword(winningPin, stored.pinHash)).toBe(true);
    expect(stored.pinVersion).toBe(2);
    expect(stored.profileVersion).toBe(1);
  });

  test('un PIN temporal vencido no bloquea la creación de otro perfil', async () => {
    const guardianAgent = await registerGuardian('guardian-pin-expired-reservation@example.com');
    const expiredProfile = await createChildProfile(guardianAgent);
    await ChildProfile.updateOne(
      { _id: expiredProfile.id },
      { $set: { temporaryPinExpiresAt: new Date(Date.now() - 1) } }
    );

    const replacement = await guardianAgent.post('/api/guardian/profiles').send({
      nickname: 'Luna', avatarId: 'gato',
      temporaryPin: '123456', confirmationPin: '123456'
    });
    expect(replacement.status).toBe(201);
    const expiredStored = await ChildProfile.findById(expiredProfile.id)
      .select('+pinHash');
    expect(expiredStored.temporaryPinExpiresAt.getTime()).toBeLessThan(Date.now());
  });

  test('la baja conserva el progreso y permite volver a usar el apodo', async () => {
    const guardianAgent = await registerGuardian('guardian-pin-release@example.com');
    const firstProfile = await createChildProfile(guardianAgent);
    const childAgent = request.agent(app);
    await loginChild(childAgent, firstProfile.id, '123456');
    await childAgent.post('/api/child/change-pin')
      .send({ newPin: '654321', confirmationPin: '654321' }).expect(200);

    const afterDefinitive = await guardianAgent.post('/api/guardian/profiles').send({
      nickname: 'Luna', avatarId: 'gato',
      temporaryPin: '123456', confirmationPin: '123456'
    });
    expect(afterDefinitive.status).toBe(201);

    const profileToDelete = afterDefinitive.body.profile;
    await guardianAgent.delete(`/api/guardian/profiles/${profileToDelete.id}`).expect(200);
    const inactiveProfile = await ChildProfile.findById(profileToDelete.id)
      .select('+pinHash');
    expect(inactiveProfile).toMatchObject({
      active: false,
      nickname: 'Luna'
    });
    expect(inactiveProfile.pinHash).toBeTruthy();
    const afterDelete = await guardianAgent.post('/api/guardian/profiles').send({
      nickname: 'Luna', avatarId: 'zorro',
      temporaryPin: '123456', confirmationPin: '123456'
    });
    expect(afterDelete.status).toBe(201);
  });

  test('limita altas y renovaciones de PIN a cinco por ventana y por clave', async () => {
    const guardianAgent = await registerGuardian('guardian-profile-limits@example.com');

    for (let index = 0; index < 5; index += 1) {
      await guardianAgent.post('/api/guardian/profiles').send({
        nickname: `Heroe ${index}`,
        avatarId: 'zorro',
        temporaryPin: '123456',
        confirmationPin: '123456'
      }).expect(201);
    }

    const blockedCreate = await guardianAgent.post('/api/guardian/profiles').send({
      nickname: 'Heroe extra',
      avatarId: 'zorro',
      temporaryPin: '123456',
      confirmationPin: '123456'
    });
    expect(blockedCreate.status).toBe(429);
    expect(blockedCreate.headers['retry-after']).toBeTruthy();

    const profile = (await guardianAgent.get('/api/guardian/profiles')
      .expect(200)).body.profiles[0];
    const profileId = profile.id || profile._id;
    for (let index = 0; index < 5; index += 1) {
      await guardianAgent.post(`/api/guardian/profiles/${profileId}/pin/reset`)
        .send({ temporaryPin: '654321', confirmationPin: '654321' })
        .expect(200);
    }

    const blockedReset = await guardianAgent
      .post(`/api/guardian/profiles/${profileId}/pin/reset`)
      .send({ temporaryPin: '654321', confirmationPin: '654321' });
    expect(blockedReset.status).toBe(429);
    expect(blockedReset.headers['retry-after']).toBeTruthy();
  }, 30000);

  test.each([
    ['2001:db8::1', '2001:0DB8:0000:0000:0000:0000:0000:0001'],
    ['203.0.113.10', '::ffff:203.0.113.10']
  ])('normaliza las IP equivalentes del login infantil: %s y %s', async (firstIp, equivalentIp) => {
    const previousRender = process.env.RENDER;
    process.env.RENDER = 'true';

    try {
      const guardianAgent = await registerGuardian(
        'guardian-ip-integration@example.com'
      );
      const profile = await createChildProfile(guardianAgent);
      const childAgent = request.agent(app);
      await selectChildFamily(childAgent, profile.id);

      for (const ip of [firstIp, equivalentIp]) {
        await childAgent
          .post('/api/child/login')
          .set('CF-Connecting-IP', ip)
          .send({ profileId: profile.id, pin: '000000' })
          .expect(401);
      }

      const ipCounterCount = await mongoose.connection.db
        .collection('child_pin_ip')
        .countDocuments();

      expect(ipCounterCount).toBe(1);
    } finally {
      if (previousRender === undefined) {
        delete process.env.RENDER;
      } else {
        process.env.RENDER = previousRender;
      }
    }
  });
});
