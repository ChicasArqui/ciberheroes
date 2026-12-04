
const os = require('node:os');
const mongoose = require('mongoose');
const { MongoStore } = require('connect-mongo');
const request = require('./helpers/supertest');

const baseApp = require('../src/app');
const { createRouteRateLimiters } = require('../src/config/route-rate-limit');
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
  ensureChildShopIndexes
} = require('../src/modules/profiles/child-shop.indexes');
const {
  verifyPassword
} = require('../src/modules/auth/password.service');

const describeWithMongo = process.env.RUN_MONGO_INTEGRATION === '1'
  ? describe
  : describe.skip;

const LearningAttempt = require('../src/modules/learning/learning-attempt.model');
const LearningAnswerRequest = require('../src/modules/learning/learning-answer-request.model');
const catalog = require('../src/modules/learning/learning-catalog.us05-v2.json');
const currentCatalog = require('../src/modules/learning/learning-catalog.us05-v3.json');

test('us05-v3 limita los cambios de contenido a las seis preguntas revisadas', () => {
  validateLearningCatalog(currentCatalog);
  const structure = ({ modules }) => modules.map(({ levels, ...module }) => ({
    ...module,
    levels: levels.map(({ questions, ...level }) => ({
      ...level,
      questions: questions.map(({ id, correctOptionId, options }) => ({
        id, correctOptionId, optionIds: options.map(option => option.id)
      }))
    }))
  }));
  expect(structure(currentCatalog)).toEqual(structure(catalog));

  const flatten = ({ modules }) => modules.flatMap(module => module.levels.flatMap(level => level.questions));
  const questions = flatten(currentCatalog);
  const oldQuestions = Object.fromEntries(flatten(catalog).map(question => [question.id, question]));
  const reviewedIds = [
    'desconocidos-pregunta-2',
    'contrasenas-unicas-pregunta-1',
    'ubicacion-privada-pregunta-2',
    'enlaces-falsos-pregunta-2',
    'sitios-falsos-pregunta-2',
    'detectar-reportar-phishing-pregunta-3'
  ];
  expect(questions).toHaveLength(60);
  expect(questions.filter(question => JSON.stringify(question) !== JSON.stringify(oldQuestions[question.id]))
    .map(question => question.id)).toEqual(reviewedIds);
  for (const id of ['enlaces-falsos-pregunta-2', 'sitios-falsos-pregunta-2']) {
    const { scene } = questions.find(question => question.id === id);
    const examples = scene.addressText.match(/[a-z-]+\.example/g);
    expect(examples).toHaveLength(2);
    expect(new Set(examples).size).toBe(2);
  }
});

const {
  findPublishedLearningCatalog, publishLearningCatalog, publishRenderDevCatalog, validateLearningCatalog
} = require('../src/modules/learning/learning-catalog');

const OWNED_COLLECTIONS = [
  'learning_catalogs',
  'learning_catalog_publication',
  'learning_attempts',
  'learning_answer_requests',
  'child_progress',
  'accessory_catalog',
  'shop_redemptions',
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
  'guardian_profile_reset',
  'route_oauthStart',
  'route_oauthCallback',
  'route_childLogin',
  'route_childSession',
  'route_childPinChange',
  'route_guardianRead',
  'route_guardianWrite'
];

describeWithMongo('integración real: perfiles y autenticación infantil', () => {
  let app;
  let sessionStore;
  let childPinRateLimiter;
  let childPinChangeRateLimiter;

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
    await ensureChildShopIndexes();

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
    childPinChangeRateLimiter = createChildPinChangeRateLimiter({
      storeClient,
      dbName,
      secret
    });
    const guardianProfileRateLimiters = createGuardianProfileRateLimiters({
      storeClient,
      dbName,
      secret
    });

    const routeRateLimiters = createRouteRateLimiters({
      storeClient,
      dbName,
      secret
    });

    await Promise.all([
      routeRateLimiters.ready,
      authRateLimiters.ready,
      childPinRateLimiter.ready,
      childFamilySelectionRateLimiter.ready,
      childPinChangeRateLimiter.ready,
      guardianProfileRateLimiters.ready
    ]);

    app = baseApp.createApp({
      sessionMiddleware,
      routeRateLimiters,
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

  test('reanuda una mision y acredita el primer premio una sola vez', async () => {
    await LearningAttempt.createIndexes();
    await LearningAnswerRequest.createIndexes();

    const db = mongoose.connection.db;
    const original = structuredClone(catalog);
    const firstLevel = original.modules[0].levels[0];
    firstLevel.questions = [{
      ...firstLevel.questions[0],
      id: 'invitacion',
      options: [
        { id: 'contar', text: 'Contar mis datos', feedback: 'Protege tus datos.' },
        { id: 'pedir-ayuda', text: 'Pedir ayuda', feedback: 'Bien hecho.' }
      ],
      correctOptionId: 'pedir-ayuda'
    }];
    expect(await publishLearningCatalog(db, original)).toBe(true);

    const guardian = await registerGuardian('learning-attempt@example.com');
    const profile = await createChildProfile(guardian);
    const guardianProgressUrl = id => `/api/guardian/profiles/${id}/progress`;
    const profileProgressUrl = guardianProgressUrl(profile.id);
    const expectedModules = catalog.modules.map(({ id, title, levels }) => ({
      id, title, completedLevels: 0, totalLevels: levels.length
    }));
    const expectedProfile = { id: profile.id, nickname: profile.nickname, avatarId: profile.avatarId };
    const beforeGuardian = await guardian.get(profileProgressUrl).expect('Cache-Control', 'no-store').expect(200);
    expect(beforeGuardian.body).toEqual({
      profile: expectedProfile,
      progress: { xp: 0, completedLevelIds: [], modules: expectedModules }
    });
    await guardian.get(guardianProgressUrl('no-es-un-id')).expect(400, { error: 'INVALID_PROFILE_ID' });
    await guardian.get(guardianProgressUrl(new mongoose.Types.ObjectId())).expect(404, { error: 'PROFILE_NOT_FOUND' });
    const child = request.agent(app);
    const trophiesUrl = '/api/child/me/achievements';
    await request(app).get(trophiesUrl).expect(401, { error: 'CHILD_AUTHENTICATION_REQUIRED' });
    await loginChild(child, profile.id, '123456');
    await child.get(trophiesUrl).expect(403, { error: 'PIN_CHANGE_REQUIRED' });
    const setup = await child.post('/api/child/pin/change')
      .send({ newPin: '654321', confirmationPin: '654321' })
      .expect(200);
    await child.get(profileProgressUrl).expect(401, { error: 'AUTHENTICATION_REQUIRED' });

    const base = '/api/child/learning';
    const start = () => child.post(`${base}/attempts`).send({ levelId: 'desconocidos' });
    const latestUrl = `${base}/levels/desconocidos/attempt`;
    const progressUrl = '/api/child/me/progress';
    const revisionHeader = 'x-child-progress-revision';
    const cookie = setup.headers['set-cookie'].find(value => value.startsWith('ciberheroes.sid=')).split(';')[0];
    const otherTab = url => request(app).post(url).set('Cookie', cookie);
    const trophiesBefore = await child.get(trophiesUrl).expect('Cache-Control', 'no-store').expect(200);
    const initialRevision = trophiesBefore.headers['x-child-progress-revision'];
    expect(initialRevision).toMatch(/^[a-f0-9]{64}$/);
    await child.get(progressUrl).expect(revisionHeader, initialRevision).expect(200);
    expect(trophiesBefore.body.achievements).toHaveLength(4);
    expect(trophiesBefore.body.achievements.every(trophy => trophy.unlocked === false)).toBe(true);
    await request(app).get(latestUrl).expect(401, { error: 'CHILD_AUTHENTICATION_REQUIRED' });
    await child.get(latestUrl).expect('Cache-Control', 'no-store').expect(200, { attempt: null });
    await child.get(`${base}/levels/no-existe/attempt`).expect(404, { error: 'LEVEL_NOT_FOUND' });
    expect(await LearningAttempt.countDocuments()).toBe(0);
    await child.post(`${base}/attempts`).send({})
      .expect(400, { error: 'INVALID_INPUT' });
    await child.post(`${base}/attempts`).send({ levelId: 'no-existe' })
      .expect(404, { error: 'LEVEL_NOT_FOUND' });
    await child.post(`${base}/attempts`).send({ levelId: 'regalos' })
      .expect(409, { error: 'LEVEL_LOCKED' });

    const [first, second] = await Promise.all([
      start(),
      otherTab(`${base}/attempts`).send({ levelId: 'desconocidos' })
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 201]);
    expect(first.body.attempt).toEqual(second.body.attempt);
    expect(first.body.attempt).toMatchObject({ revision: 0, shieldsRemaining: 2 });
    expect(first.body.attempt.currentQuestion).not.toHaveProperty('correctOptionId');

    const answers = `${base}/attempts/${first.body.attempt.id}/answers`;
    const invalid = {
      questionId: 'invitacion', optionId: 'contar', requestId: 'id-prueba-invalida', expectedRevision: 0
    };
    await child.post(answers).send({ ...invalid, xp: 500 })
      .expect(400, { error: 'INVALID_INPUT' });
    for (const expectedRevision of [undefined, -1, 0.5, '0', null, Number.MAX_SAFE_INTEGER + 1]) {
      await child.post(answers).send({ ...invalid, expectedRevision })
        .expect(400, { error: 'INVALID_INPUT' });
    }
    await child.post(`${base}/attempts/no-existe/answers`).send(invalid)
      .expect(404, { error: 'ATTEMPT_NOT_FOUND' });
    await child.post(answers).send({ ...invalid, questionId: 'otra-pregunta' })
      .expect(409, { error: 'QUESTION_NOT_CURRENT', attempt: first.body.attempt });
    await child.post(answers).send({ ...invalid, optionId: 'otra-opcion' })
      .expect(400, { error: 'INVALID_INPUT' });

    const wrong = { questionId: 'invitacion', optionId: 'contar', requestId: 'fallo-1', expectedRevision: 0 };
    const [failed, concurrentReplay] = await Promise.all([
      child.post(answers).send(wrong).expect(200),
      otherTab(answers).send(wrong).expect(200)
    ]);
    expect(concurrentReplay.body).toEqual(failed.body);
    expect(failed.body.attempt).toMatchObject({ revision: 1, shieldsRemaining: 1 });
    const attempts = db.collection('learning_attempts');
    const attemptFilter = { _id: first.body.attempt.id };
    const committed = await attempts.findOne(attemptFilter);
    expect(committed).toMatchObject({ revision: 1, shieldsRemaining: 1 });
    const staleRequest = { ...wrong, requestId: 'fallo-otra-pestana', expectedRevision: second.body.attempt.revision };
    await otherTab(answers).send(staleRequest)
      .expect(409, { error: 'QUESTION_NOT_CURRENT', attempt: failed.body.attempt });

    const foreignGuardian = await registerGuardian('learning-foreign@example.com');
    const foreignProfile = await createChildProfile(foreignGuardian);
    const ownFamily = await ChildProfile.findById(profile.id).select('familyId');
    await foreignGuardian.get(profileProgressUrl).query({ familyId: String(ownFamily.familyId) })
      .expect(404, { error: 'PROFILE_NOT_FOUND' });
    await guardian.get(guardianProgressUrl(foreignProfile.id))
      .expect(404, { error: 'PROFILE_NOT_FOUND' });
    const foreign = request.agent(app);
    await loginChild(foreign, foreignProfile.id, '123456');
    await foreign.post('/api/child/pin/change')
      .send({ newPin: '654321', confirmationPin: '654321' }).expect(200);
    await foreign.post(answers).send(staleRequest).expect(404, { error: 'ATTEMPT_NOT_FOUND' });
    await foreign.post(answers).send(wrong).expect(404, { error: 'ATTEMPT_NOT_FOUND' });
    await foreign.get(latestUrl).expect(200, { attempt: null });

    const replayed = await otherTab(answers).send(wrong).expect(200);
    expect(replayed.body).toEqual(failed.body);
    expect(await attempts.findOne(attemptFilter)).toEqual(committed);
    expect(await db.collection('child_progress').countDocuments()).toBe(0);
    expect(await db.collection('learning_answer_requests').countDocuments()).toBe(1);

    const catalogs = db.collection('learning_catalogs');
    const newer = structuredClone(original);
    newer._id = 'us05-v3';
    newer.modules[0].levels[0].questions[0].id = 'invitacion-revisada';
    newer.modules[0].levels[0].questions[0].text = 'Pregunta revisada';
    expect(await publishLearningCatalog(db, newer)).toBe(true);
    await child.get(`${base}/modules`).expect(200)
      .expect(({ body }) => expect(body.catalogVersion).toBe(newer._id));
    const resumed = await start().expect(200);
    expect(resumed.body.attempt).toEqual(failed.body.attempt);
    expect(resumed.body.attempt.catalogVersion).toBe(original._id);
    await request(app).get(latestUrl).set('Cookie', cookie).expect(200, resumed.body);
    expect(await LearningAttempt.countDocuments()).toBe(1);

    await child.post(answers).send({ ...wrong, requestId: { value: wrong.requestId } })
      .expect(400, { error: 'INVALID_INPUT' });

    await child.post(answers).send({ ...wrong, optionId: 'pedir-ayuda' })
      .expect(409, { error: 'REQUEST_ID_CONFLICT' });
    await child.post(answers).send({ ...wrong, expectedRevision: 1 })
      .expect(409, { error: 'REQUEST_ID_CONFLICT' });

    const correct = { questionId: 'invitacion', optionId: 'pedir-ayuda', requestId: 'acierto-1', expectedRevision: 1 };
    const results = await Promise.all([
      child.post(answers).send(correct),
      otherTab(answers).send({ ...correct, requestId: 'acierto-otra-pestana' })
    ]);
    expect(results.map(result => result.status).sort()).toEqual([200, 409]);
    const passed = results.find(result => result.status === 200);
    const conflict = results.find(result => result.status === 409);
    expect(conflict.body).toEqual({ error: 'QUESTION_NOT_CURRENT', attempt: passed.body.attempt });
    expect(passed.body.attempt).toMatchObject({ status: 'PASSED', currentQuestion: null, revision: 2 });
    expect(passed.body.reward).toEqual({ xp: 50, gems: 20, firstCompletion: true });
    const afterGuardian = await guardian.get(profileProgressUrl).expect(200);
    expect(afterGuardian.body).toEqual({
      profile: expectedProfile,
      progress: {
        xp: 50,
        completedLevelIds: ['desconocidos'],
        modules: expectedModules.map(module => ({
          ...module, completedLevels: module.id === 'contacto-seguro' ? 1 : 0
        }))
      }
    });
    expect(await attempts.findOne(attemptFilter))
      .toMatchObject({ status: 'PASSED', questionIndex: 1, revision: 2, shieldsRemaining: 1 });
    expect(await db.collection('child_progress').findOne({}))
      .toMatchObject({ xp: 50, gems: 20, completedLevelIds: ['desconocidos'], revision: 1 });
    await child.get(latestUrl).expect(200, { attempt: passed.body.attempt });
    await child.get(progressUrl).expect(200, { progress: passed.body.progress });
    const trophiesAfter = await child.get(trophiesUrl).expect(200);
    const awardedRevision = trophiesAfter.headers['x-child-progress-revision'];
    expect(awardedRevision).not.toBe(initialRevision);
    await child.get(progressUrl).expect(revisionHeader, awardedRevision).expect(200);
    expect(trophiesAfter.body.achievements.filter(trophy => trophy.unlocked).map(trophy => trophy.id))
      .toEqual(['desconocidos']);
    await request(app).get(trophiesUrl).set('Cookie', cookie).expect(200, trophiesAfter.body);
    await foreign.get(trophiesUrl).expect(200, trophiesBefore.body);
    await foreign.get(trophiesUrl).query({ profileId: profile.id, unlocked: true })
      .expect(400, { error: 'INVALID_INPUT' });
    await foreign.get(trophiesUrl).send({ profileId: profile.id, unlocked: true })
      .expect(400, { error: 'INVALID_INPUT' });

    const map = await child.get(`${base}/modules`).expect(200);
    expect(map.body.modules[0].levels.map(level => level.state))
      .toEqual(['COMPLETED', 'AVAILABLE', 'LOCKED', 'LOCKED', 'LOCKED']);

    const next = await start().expect(201);
    expect(next.body.attempt.id).not.toBe(first.body.attempt.id);
    expect(next.body.attempt).toMatchObject({
      catalogVersion: newer._id,
      currentQuestion: { text: 'Pregunta revisada' }
    });
    await child.get(latestUrl).expect(200, next.body);
    const winningRequest = results[0].status === 200
      ? correct
      : { ...correct, requestId: 'acierto-otra-pestana' };
    const [repeat, again] = await Promise.all([
      otherTab(answers).send(winningRequest).expect(200),
      child.post(`${base}/attempts/${next.body.attempt.id}/answers`)
        .send({ ...correct, questionId: 'invitacion-revisada', expectedRevision: next.body.attempt.revision })
        .expect(200)
    ]);
    expect(repeat.body).toEqual(passed.body);
    expect(again.body.reward).toEqual({ xp: 0, gems: 0, firstCompletion: false });
    expect(again.body.progress).toEqual({
      xp: 50, gems: 20, completedLevelIds: ['desconocidos']
    });
    await child.get(trophiesUrl).expect(200, trophiesAfter.body);

    expect(await db.collection('learning_answer_requests').countDocuments()).toBe(3);

    // Simula un débito confirmado en la colección que consumirá la tienda.
    await db.collection('child_progress').updateOne(
      { _id: new mongoose.Types.ObjectId(profile.id), gems: { $gte: 5 } },
      { $inc: { gems: -5 } }
    );
    await otherTab(answers).send(winningRequest).expect(200, passed.body);
    const debitedProgress = await child.get(progressUrl).expect(200, {
      progress: { xp: 50, gems: 15, completedLevelIds: ['desconocidos'] }
    });
    const debitedRevision = debitedProgress.headers['x-child-progress-revision'];
    expect(debitedRevision).not.toBe(awardedRevision);
    await child.get(trophiesUrl).expect(revisionHeader, debitedRevision)
      .expect(200, trophiesAfter.body);
    await foreign.get(progressUrl).expect(200, {
      progress: { xp: 0, gems: 0, completedLevelIds: [] }
    });

    await child.post(answers).send({
      ...correct, requestId: 'despues-de-aprobar', expectedRevision: passed.body.attempt.revision
    })
      .expect(409, { error: 'ATTEMPT_NOT_ACTIVE' });

    await start().expect(201);
    await catalogs.deleteMany({ _id: { $in: [original._id, newer._id] } });

    await child.get(`${base}/modules`)
      .expect(503, { error: 'LEARNING_SERVICE_UNAVAILABLE' });
    await child.get(trophiesUrl).expect(503, { error: 'LEARNING_SERVICE_UNAVAILABLE' });
    await start().expect(503, { error: 'LEARNING_SERVICE_UNAVAILABLE' });
    await child.post(`${base}/attempts`).send({ levelId: 'regalos' })
      .expect(503, { error: 'LEARNING_SERVICE_UNAVAILABLE' });
    await guardian.get(profileProgressUrl).expect(503, { error: 'LEARNING_SERVICE_UNAVAILABLE' });
    await guardian.delete(`/api/guardian/profiles/${profile.id}`).expect(200);
    await guardian.get(profileProgressUrl).expect(404, { error: 'PROFILE_NOT_FOUND' });
    const signedCookie = decodeURIComponent(guardian.initialSessionCookie.split('=')[1]);
    const guardianSessionId = signedCookie.slice(2).split('.')[0];
    const expired = await db.collection('sessions').updateOne(
      { _id: guardianSessionId }, { $set: { expires: new Date(0) } }
    );
    expect(expired.matchedCount).toBe(1);
    await guardian.get(profileProgressUrl).expect(401, { error: 'AUTHENTICATION_REQUIRED' });
  }, 30000);

  test('revierte el premio, el intento y el recibo si falla la respuesta antes del commit', async () => {
    await LearningAttempt.createIndexes();
    await LearningAnswerRequest.createIndexes();
    const db = mongoose.connection.db;
    const fixture = structuredClone(catalog);
    const level = fixture.modules[0].levels[0];
    const [question] = level.questions;
    level.questions = [question];
    await publishLearningCatalog(db, fixture);
    const guardian = await registerGuardian('learning-rollback@example.com');
    const profile = await createChildProfile(guardian);
    const child = request.agent(app);
    const base = '/api/child/learning';
    const mapUrl = `${base}/modules`;
    await loginChild(child, profile.id, '123456');
    await child.post(`${base}/attempts`).send({ levelId: level.id })
      .expect(403, { error: 'PIN_CHANGE_REQUIRED' });
    await child.post('/api/child/pin/change')
      .send({ newPin: '654321', confirmationPin: '654321' }).expect(200);

    const start = () => child.post(`${base}/attempts`).send({ levelId: level.id });
    const { body: { attempt } } = await start().expect(201);
    const answers = `${base}/attempts/${attempt.id}/answers`;
    const attempts = db.collection('learning_attempts');
    const receipts = db.collection('learning_answer_requests');
    const progress = db.collection('child_progress');
    const profileId = new mongoose.Types.ObjectId(profile.id);
    const before = await attempts.findOne({ _id: attempt.id });
    const answer = {
      questionId: question.id,
      optionId: question.correctOptionId,
      requestId: 'premio-con-rollback',
      expectedRevision: attempt.revision
    };

    const save = LearningAnswerRequest.prototype.save;
    const injectedError = jest.spyOn(LearningAnswerRequest.prototype, 'save')
      .mockImplementationOnce(async function (options) {
        await save.call(this, options);
        throw new Error('Fallo de prueba antes del commit');
      });
    try {
      await child.post(answers).send(answer).expect(500);
      expect(injectedError).toHaveBeenCalledTimes(1);
    } finally {
      injectedError.mockRestore();
    }

    expect(await attempts.findOne({ _id: attempt.id })).toEqual(before);
    expect(await progress.findOne({ _id: profileId })).toBeNull();
    expect(await receipts.countDocuments({ attemptId: attempt.id })).toBe(0);
    await child.get(mapUrl).expect(200)
      .expect(({ body }) => expect(body.progress).toEqual({ xp: 0, gems: 0, completedLevelIds: [] }));

    const { body: confirmed } = await child.post(answers).send(answer).expect(200);
    expect(confirmed.reward).toEqual({ ...level.reward, firstCompletion: true });
    await child.post(answers).send(answer).expect(200, confirmed);
    expect(await receipts.countDocuments({ attemptId: attempt.id })).toBe(1);
    expect(await progress.findOne({ _id: profileId }))
      .toMatchObject({ ...level.reward, completedLevelIds: [level.id], revision: 1 });

    const otherGuardian = await registerGuardian('learning-rollback-other@example.com');
    const otherProfile = await createChildProfile(otherGuardian);
    const otherChild = request.agent(app);
    await loginChild(otherChild, otherProfile.id, '123456');
    await otherChild.post(answers).send(answer).expect(403, { error: 'PIN_CHANGE_REQUIRED' });
    await otherChild.post('/api/child/pin/change')
      .send({ newPin: '654321', confirmationPin: '654321' }).expect(200);
    await otherChild.post(answers).send(answer).expect(404, { error: 'ATTEMPT_NOT_FOUND' });
    await otherChild.get(mapUrl).query({ profileId: profile.id }).expect(200)
      .expect(({ body }) => {
        expect(body.progress).toEqual({ xp: 0, gems: 0, completedLevelIds: [] });
        expect(body.modules[0].levels.slice(0, 2).map(level => level.state)).toEqual(['AVAILABLE', 'LOCKED']);
      });

    const { body: { attempt: replay } } = await start().expect(201);
    const wrong = question.options.find(option => option.id !== question.correctOptionId);
    const respond = revision => child.post(`${base}/attempts/${replay.id}/answers`).send({
      questionId: question.id, optionId: wrong.id, requestId: `fallo-${revision}`, expectedRevision: revision
    });
    await respond(0).expect(200);
    const { body: { attempt: exhausted } } = await respond(1).expect(200);
    expect(exhausted).toMatchObject({ status: 'EXHAUSTED', shieldsRemaining: 0, revision: 2, currentQuestion: null });
    expect(await attempts.findOne({ _id: replay.id })).toMatchObject({
      status: 'EXHAUSTED', shieldsRemaining: 0, revision: 2, lastFeedback: exhausted.lastFeedback
    });
    const { body: { attempt: fresh } } = await start().expect(201);
    expect(fresh.id).not.toBe(replay.id);
    expect(fresh).toMatchObject({ status: 'ACTIVE', shieldsRemaining: level.initialShields, revision: 0 });
    await child.get(mapUrl).expect(200)
      .expect(({ body }) => expect(body.progress).toEqual(confirmed.progress));
  }, 30000);

  test('el catálogo activo usa la versión numérica válida y excluye borradores', async () => {
    const db = mongoose.connection.db;
    const olderDate = new Date('2025-01-01');
    const newerDate = new Date('2025-02-01');
    const catalogs = db.collection('learning_catalogs');
    await catalogs.insertMany([
      { ...catalog, _id: 'us05-v2', publishedAt: newerDate },
      { ...catalog, _id: 'us05-v3', publishedAt: olderDate },
      { ...catalog, _id: 'us05-v30' },
      { _id: 'us05-v40', publishedAt: newerDate, modules: [] },
      { ...catalog, _id: 'us05-v05', publishedAt: newerDate },
      { ...catalog, _id: 'mapa-demo-2', publishedAt: newerDate }
    ]);
    expect((await findPublishedLearningCatalog(db))._id).toBe('us05-v3');

    await catalogs.insertMany([
      { ...catalog, _id: 'us05-v9', publishedAt: newerDate },
      { ...catalog, _id: 'us05-v10', publishedAt: olderDate }
    ]);
    expect((await findPublishedLearningCatalog(db))._id).toBe('us05-v10');
  });

  test('rechaza publicaciones antiguas y conserva intacta una versión histórica idéntica', async () => {
    const db = mongoose.connection.db;
    const catalogs = db.collection('learning_catalogs');
    const historical = { ...catalog, _id: 'us05-v3' };
    const active = { ...catalog, _id: 'us05-v10' };
    const draft = { ...catalog, _id: 'us05-v9' };
    expect(await publishLearningCatalog(db, historical)).toBe(true);
    expect(await publishLearningCatalog(db, active)).toBe(true);
    await catalogs.insertOne(draft);
    const before = await catalogs.find().sort({ _id: 1 }).toArray();
    const publication = db.collection('learning_catalog_publication');
    const marker = await publication.findOne({ _id: 'publisher' });

    await expect(publishLearningCatalog(db, catalog)).rejects.toThrow('la versión activa es us05-v10');
    await expect(publishLearningCatalog(db, draft)).rejects.toThrow('la versión activa es us05-v10');
    await expect(publishLearningCatalog(db, historical)).resolves.toBe(false);
    await expect(publishLearningCatalog(db, active)).resolves.toBe(false);
    expect(await catalogs.find().sort({ _id: 1 }).toArray()).toEqual(before);
    expect(await publication.findOne({ _id: 'publisher' })).toEqual(marker);
    expect((await findPublishedLearningCatalog(db))._id).toBe(active._id);
  });

  test('publicaciones simultáneas conservan la versión más alta y no duplican publicaciones', async () => {
    const db = mongoose.connection.db;
    const catalogs = db.collection('learning_catalogs');
    const lower = { ...catalog, _id: 'us05-v9' };
    const higher = { ...catalog, _id: 'us05-v10' };
    const [first, second, repeated] = await Promise.allSettled([
      publishLearningCatalog(db, higher).then(async created => {
        expect((await findPublishedLearningCatalog(db))._id).toBe(higher._id);
        return created;
      }),
      publishLearningCatalog(db, lower),
      publishLearningCatalog(db, higher)
    ]);
    expect(first.status).toBe('fulfilled');
    expect(repeated.status).toBe('fulfilled');
    expect([first.value, repeated.value].sort()).toEqual([false, true]);
    if (second.status === 'rejected') {
      expect(second.reason.message).toContain('la versión activa es us05-v10');
      expect(await catalogs.findOne({ _id: lower._id })).toBeNull();
    } else {
      expect(second.value).toBe(true);
      expect(await catalogs.countDocuments({ _id: lower._id })).toBe(1);
    }
    expect(await catalogs.countDocuments({ _id: higher._id })).toBe(1);
    expect((await findPublishedLearningCatalog(db))._id).toBe(higher._id);

    // Deja que v11 lea v10 y que v12 confirme antes de que v11 intente escribir.
    const reachedPublication = Promise.withResolvers();
    const continuePublication = Promise.withResolvers();
    const delayedDb = {
      client: db.client,
      collection(name) {
        const collection = db.collection(name);
        if (name !== 'learning_catalog_publication') return collection;
        return {
          async updateOne(...args) {
            reachedPublication.resolve();
            await continuePublication.promise;
            return collection.updateOne(...args);
          }
        };
      }
    };
    const late = publishLearningCatalog(delayedDb, { ...catalog, _id: 'us05-v11' });
    try {
      await Promise.race([reachedPublication.promise, late]);
      await expect(publishLearningCatalog(db, { ...catalog, _id: 'us05-v12' })).resolves.toBe(true);
    } finally {
      continuePublication.resolve();
    }
    await expect(late).rejects.toThrow('la versión activa es us05-v12');
    expect(await catalogs.findOne({ _id: 'us05-v11' })).toBeNull();
    expect((await findPublishedLearningCatalog(db))._id).toBe('us05-v12');
  });

  test('Render Dev publica un borrador idéntico una sola vez y conserva una versión posterior', async () => {
    await LearningAttempt.createIndexes();
    await LearningAnswerRequest.createIndexes();
    const db = mongoose.connection.db;
    const catalogs = db.collection('learning_catalogs');
    const env = {
      RENDER: 'true',
      RENDER_EXTERNAL_URL: 'https://miapp-dev-0pav.onrender.com',
      RENDER_GIT_BRANCH: 'main',
      APP_ORIGIN: 'https://miapp-dev-0pav.onrender.com',
      LEARNING_DEV_DATABASE: db.databaseName
    };
    const guardian = await registerGuardian('learning-dev@example.com');
    const profile = await createChildProfile(guardian);
    const child = request.agent(app);
    await loginChild(child, profile.id, '123456');
    await child.post('/api/child/pin/change')
      .send({ newPin: '654321', confirmationPin: '654321' }).expect(200);

    await catalogs.insertOne(structuredClone(currentCatalog));
    const map = '/api/child/learning/modules';
    await child.get(map).expect(503, { error: 'LEARNING_SERVICE_UNAVAILABLE' });
    await expect(publishRenderDevCatalog(db, { ...env, RENDER: undefined })).resolves.toBe(false);
    await expect(publishRenderDevCatalog(db, { ...env, RENDER_GIT_BRANCH: 'feature/preview' }))
      .resolves.toBe(false);
    await expect(publishRenderDevCatalog(db, { ...env, IS_PULL_REQUEST: 'true' })).resolves.toBe(false);
    await expect(publishRenderDevCatalog(db, { ...env, RENDER_EXTERNAL_URL: 'https://prod.onrender.com' }))
      .resolves.toBe(false);
    await expect(publishRenderDevCatalog(db, { ...env, LEARNING_DEV_DATABASE: 'otra_base' }))
      .rejects.toThrow('DEV_CATALOG_TARGET_MISMATCH');
    expect(await catalogs.findOne({ _id: currentCatalog._id })).not.toHaveProperty('publishedAt');

    await publishLearningCatalog(db, catalog);
    const historical = await catalogs.findOne({ _id: catalog._id });
    const base = '/api/child/learning';
    const level = catalog.modules[0].levels[0];
    const { body: { attempt } } = await child.post(`${base}/attempts`).send({ levelId: level.id }).expect(201);
    const question = level.questions[0];
    const { body: { attempt: saved } } = await child.post(`${base}/attempts/${attempt.id}/answers`)
      .send({ questionId: question.id, optionId: question.correctOptionId, requestId: 'respuesta-v2', expectedRevision: attempt.revision })
      .expect(200);
    expect(saved.currentQuestion.scene).toEqual(level.questions[1].scene);
    expect(saved.currentQuestion.scene).not.toEqual(currentCatalog.modules[0].levels[0].questions[1].scene);
    await expect(Promise.all([publishRenderDevCatalog(db, env), publishRenderDevCatalog(db, env)]))
      .resolves.toEqual([true, true]);
    expect(await catalogs.countDocuments()).toBe(2);
    const original = await catalogs.findOne({ _id: currentCatalog._id });
    expect(original.modules).toEqual(currentCatalog.modules);
    expect(await catalogs.findOne({ _id: catalog._id })).toEqual(historical);
    await child.get(`${base}/levels/${level.id}/attempt`).expect(200, { attempt: saved });
    await child.get(map).expect(200).expect(({ body }) => {
      expect(body.catalogVersion).toBe(currentCatalog._id);
      expect(body.modules.map(module => module.levels.length)).toEqual([5, 5, 5, 5]);
    });

    await expect(publishLearningCatalog(db, { ...catalog, _id: currentCatalog._id }))
      .rejects.toThrow('ya existe con otros datos');
    const next = { ...currentCatalog, _id: 'us05-v4', publishedAt: new Date(original.publishedAt.getTime() - 1000) };
    await catalogs.insertOne(next);
    await expect(publishRenderDevCatalog(db, env)).resolves.toBe(true);
    expect(await catalogs.countDocuments()).toBe(3);
    expect(await catalogs.findOne({ _id: currentCatalog._id })).toEqual(original);
    await child.get(map).expect(200).expect(({ body }) => expect(body.catalogVersion).toBe(next._id));

    // Un respaldo que solo incluya la versión más reciente no debe reactivar la anterior.
    await catalogs.deleteMany({ _id: { $in: [catalog._id, currentCatalog._id] } });
    await expect(publishRenderDevCatalog(db, env)).resolves.toBe(true);
    expect(await catalogs.countDocuments()).toBe(1);
    await child.get(map).expect(200).expect(({ body }) => expect(body.catalogVersion).toBe(next._id));
  });

  test('publica el catálogo completo y verifica la progresión y los premios de sus 20 niveles', async () => {
    const catalog = currentCatalog;
    await LearningAttempt.createIndexes();
    await LearningAnswerRequest.createIndexes();
    const db = mongoose.connection.db;
    const guardian = await registerGuardian('learning-catalog@example.com');
    const profile = await createChildProfile(guardian);
    const child = request.agent(app);
    const base = '/api/child/learning';
    const mapUrl = `${base}/modules`;
    const emptyProgress = { xp: 0, gems: 0, completedLevelIds: [] };
    await request(app).get(mapUrl).expect(401, { error: 'CHILD_AUTHENTICATION_REQUIRED' });
    await guardian.get(mapUrl).expect(401, { error: 'CHILD_AUTHENTICATION_REQUIRED' });
    await loginChild(child, profile.id, '123456');
    await child.get(mapUrl).expect(403, { error: 'PIN_CHANGE_REQUIRED' });
    await child.post('/api/child/pin/change')
      .send({ newPin: '654321', confirmationPin: '654321' }).expect(200);
    const invalid = structuredClone(catalog);
    invalid.modules[0].levels[0].requiresLevelIds = ['regalos'];
    expect(() => validateLearningCatalog(invalid)).toThrow('Nivel inválido: desconocidos');
    invalid.modules[0].levels[0].requiresLevelIds = [];
    invalid.modules[0].levels[0].questions[0].correctOptionId = 'inexistente';
    expect(() => validateLearningCatalog(invalid)).toThrow('Nivel inválido: desconocidos');
    invalid.modules[0].levels[0].questions[0] = structuredClone(catalog.modules[0].levels[0].questions[0]);
    invalid.modules[0].levels[0].questions[0].scene.addressText = 'https://premios.example';
    expect(() => validateLearningCatalog(invalid)).toThrow('Nivel inválido: desconocidos');
    expect(await publishLearningCatalog(db, catalog)).toBe(true);
    await child.get(mapUrl).expect('Cache-Control', 'no-store').expect(200)
      .expect(({ body }) => expect(body.progress).toEqual(emptyProgress));
    expect(await db.collection('child_progress').countDocuments()).toBe(0);
    const published = await db.collection('learning_catalogs').findOne({ _id: catalog._id });
    const revised = structuredClone(catalog);
    revised.modules[0].levels[0].questions[0].text = 'Pregunta nueva';
    await expect(publishLearningCatalog(db, revised)).rejects.toThrow('Publica una versión nueva');

    const levels = catalog.modules.flatMap(module => module.levels);
    expect(levels).toHaveLength(20);
    expect(levels.flatMap(level => level.questions)).toHaveLength(60);
    const reference = levels.filter(level => ['desconocidos', 'regalos', 'contrasenas'].includes(level.id));
    expect(reference.map(({ id, initialShields, reward }) => [id, initialShields, reward.xp, reward.gems]))
      .toEqual([['desconocidos', 2, 50, 20], ['regalos', 3, 75, 35], ['contrasenas', 2, 100, 45]]);
    for (const level of levels.filter(level => !reference.includes(level))) {
      expect(level).toMatchObject({ initialShields: 2, reward: { xp: 50, gems: 20 } });
    }
    const start = levelId => child.post(`${base}/attempts`).send({ levelId });
    let xp = 0;
    let gems = 0;
    const completed = [];

    for (const [index, level] of levels.entries()) {
      const latestUrl = `${base}/levels/${level.id}/attempt`;
      const next = levels[index + 1];
      const map = await child.get(`${base}/modules`).expect(200);
      expect(map.body.catalogVersion).toBe(catalog._id);
      expect(map.body.progress).toEqual({ xp, gems, completedLevelIds: completed });
      expect(map.body.modules.map(module => module.levels.length)).toEqual([5, 5, 5, 5]);
      expect(map.body.modules.flatMap(module => module.levels).map(entry => entry.state))
        .toEqual(levels.map((_, position) => position < index ? 'COMPLETED' :
          position === index ? 'AVAILABLE' : 'LOCKED'));
      if (next) {
        await start(next.id).expect(409, { error: 'LEVEL_LOCKED' });
      }

      let result = await start(level.id).expect(201);
      const attempt = result.body.attempt;
      expect(attempt).toMatchObject({ status: 'ACTIVE', catalogVersion: catalog._id, shieldsRemaining: level.initialShields });
      const answer = (question, optionId, requestId) => child
        .post(`${base}/attempts/${attempt.id}/answers`)
        .send({ questionId: question.id, optionId, requestId, expectedRevision: result.body.attempt.revision });
      const first = level.questions[0];
      const wrong = first.options.find(option => option.id !== first.correctOptionId);
      result = await answer(first, wrong.id, 'fallo').expect(200);
      expect(result.body).toMatchObject({ correct: false, feedback: wrong.feedback });
      expect(result.body.attempt.shieldsRemaining).toBe(level.initialShields - 1);
      expect((await start(level.id).expect(200)).body.attempt).toEqual(result.body.attempt);
      expect((await child.get(latestUrl).expect(200)).body.attempt).toEqual(result.body.attempt);

      for (const question of level.questions) {
        expect(result.body.attempt.currentQuestion).toEqual({
          id: question.id,
          text: question.text,
          scene: question.scene,
          hints: question.hints,
          options: question.options.map(({ id, text }) => ({ id, text }))
        });
        result = await answer(question, question.correctOptionId, question.id).expect(200);
        expect(result.body.correct).toBe(true);
        expect(result.body.feedback).toBe(question.options.find(option => option.id === question.correctOptionId).feedback);
      }
      xp += level.reward.xp;
      gems += level.reward.gems;
      completed.push(level.id);
      expect(result.body.attempt).toMatchObject({ status: 'PASSED', currentQuestion: null });
      expect(result.body.reward).toEqual({ ...level.reward, firstCompletion: true });
      expect(result.body.progress).toEqual({ xp, gems, completedLevelIds: completed });
      expect((await child.get(latestUrl).expect(200)).body.attempt).toEqual(result.body.attempt);
      await child.get('/api/child/me/progress').expect(200, {
        progress: { xp, gems, completedLevelIds: completed }
      });
      await child.get(mapUrl).expect(200).expect(({ body }) => {
        expect(body.progress).toEqual({ xp, gems, completedLevelIds: completed });
        expect(body.modules.flatMap(module => module.levels).map(entry => entry.state))
          .toEqual(levels.map((_, position) => position <= index ? 'COMPLETED' :
            position === index + 1 ? 'AVAILABLE' : 'LOCKED'));
      });
    }

    await child.get(mapUrl).expect(200)
      .expect(({ body }) => expect(body.progress).toEqual({ xp, gems, completedLevelIds: completed }));
    const childProgress = db.collection('child_progress');
    const profileId = new mongoose.Types.ObjectId(profile.id);
    const availableGems = gems - 5;
    // Simula gemas consumidas por una compra futura, usando la misma fuente de saldo.
    await childProgress.updateOne({ _id: profileId }, { $set: { gems: availableGems } });
    await child.post('/api/child/logout').expect(200);
    const fresh = request.agent(app);
    await loginChild(fresh, profile.id, '654321');
    const reloaded = await fresh.get(mapUrl).expect(200);
    expect(reloaded.body.progress).toEqual({ xp, gems: availableGems, completedLevelIds: completed });
    expect(reloaded.body.modules.flatMap(module => module.levels).every(level => level.state === 'COMPLETED'))
      .toBe(true);
    expect(await publishLearningCatalog(db, catalog)).toBe(false);
    expect(await db.collection('learning_catalogs').findOne({ _id: catalog._id })).toEqual(published);
    const savedProgress = await childProgress.findOne({ _id: profileId });
    const expectedProgress = { xp, gems: availableGems, completedLevelIds: completed };
    expect(savedProgress).toMatchObject(expectedProgress);

    const [replayLevel] = levels;
    const replay = () => fresh.post(`${base}/attempts`).send({ levelId: replayLevel.id });
    const { body: { attempt: historical } } = await replay().expect(201);
    expect(historical.catalogVersion).toBe(catalog._id);
    const newer = { ...catalog, _id: 'us05-v4' };
    expect(await publishLearningCatalog(db, newer)).toBe(true);
    expect(await db.collection('learning_catalogs').findOne({ _id: catalog._id })).toEqual(published);
    await fresh.get(mapUrl).expect(200).expect(({ body }) => {
      expect(body.catalogVersion).toBe(newer._id);
      expect(body.progress).toEqual(expectedProgress);
    });
    expect((await replay().expect(200)).body.attempt).toEqual(historical);

    let continued = historical;
    for (const question of replayLevel.questions) {
      const { body } = await fresh.post(`${base}/attempts/${historical.id}/answers`)
        .send({ questionId: question.id, optionId: question.correctOptionId, requestId: question.id, expectedRevision: continued.revision })
        .expect(200);
      expect(body.reward).toEqual({ xp: 0, gems: 0, firstCompletion: false });
      expect(body.progress).toEqual(expectedProgress);
      continued = body.attempt;
    }
    expect(continued).toMatchObject({ status: 'PASSED', catalogVersion: catalog._id });
    expect(await childProgress.findOne({ _id: profileId })).toEqual(savedProgress);
  }, 60000);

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

  test('consulta el progreso confirmado de cada perfil con sesión plena', async () => {
    const progressUrl = '/api/child/me/progress';
    const emptyProgress = { progress: { xp: 0, gems: 0, completedLevelIds: [] } };
    const guardian = await registerGuardian('guardian-child-progress@example.com');
    const firstProfile = await createChildProfile(guardian);
    const second = await guardian.post('/api/guardian/profiles')
      .send({
        nickname: 'Luna',
        avatarId: 'gato',
        temporaryPin: '123456',
        confirmationPin: '123456'
      })
      .expect(201);

    await request(app).get(progressUrl)
      .expect(401, { error: 'CHILD_AUTHENTICATION_REQUIRED' });
    await guardian.get(progressUrl)
      .expect(401, { error: 'CHILD_AUTHENTICATION_REQUIRED' });

    const firstChild = request.agent(app);
    await loginChild(firstChild, firstProfile.id, '123456');
    await firstChild.get(progressUrl).expect(403, { error: 'PIN_CHANGE_REQUIRED' });
    await firstChild.post('/api/child/pin/change')
      .send({ newPin: '654321', confirmationPin: '654321' })
      .expect(200);
    await firstChild.get(progressUrl).expect('Cache-Control', 'no-store')
      .expect(200, emptyProgress);
    const collection = mongoose.connection.db.collection('child_progress');
    const id = new mongoose.Types.ObjectId(firstProfile.id);
    expect(await collection.findOne({ _id: id })).toBeNull();

    await collection.insertOne({
      _id: id,
      xp: 50,
      gems: 20,
      completedLevelIds: ['desconocidos'],
      ownedAccessoryIds: ['hoja'],
      revision: 1
    });
    await firstChild.get(progressUrl).expect(200, {
      progress: { xp: 50, gems: 20, completedLevelIds: ['desconocidos'] }
    });

    const secondChild = request.agent(app);
    await loginChild(secondChild, second.body.profile.id, '123456');
    await secondChild.post('/api/child/pin/change')
      .send({ newPin: '654321', confirmationPin: '654321' })
      .expect(200);
    await secondChild.get(progressUrl)
      .query({ profileId: firstProfile.id })
      .expect(200, emptyProgress);
  });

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
      .expect(200, {
        profile: {
          ...ownProfile,
          scale: 1,
          equippedAccessoryId: null,
          equippedAccessoryPosition: { x: 50, y: 25 }
        }
      });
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
    const selection = await childAgent.post('/api/child/family/lookup')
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

    const login = await childAgent.post('/api/child/pin/verify')
      .send({ profileId: createdProfile.id, pin: '123456' })
      .expect(200);

    expect(login.status).toBe(200);
    expect(login.body.profile).toEqual({
      id: createdProfile.id,
      nickname: 'Pipo',
      avatarId: 'zorro',
      mustChangePin: true,
      scale: 1,
      equippedAccessoryId: null,
      equippedAccessoryPosition: { x: 50, y: 25 }
    });

    expect(login.body.profile).not.toHaveProperty('pinHash');

    await childAgent.get('/api/lecciones').expect(403, { error: 'PIN_CHANGE_REQUIRED' });
    for (const route of ['/family/select', '/family/lookup']) {
      await childAgent.post('/api/child' + route)
        .send({ familyCode: family.body.familyCode })
        .expect(403, { error: 'INVALID_SESSION_STATE' });
    }

    // La sesión infantil no hereda permisos del Guardián.
    await childAgent
      .get('/api/guardian/family')
      .expect(401);

    const childSession = await childAgent.get('/api/child/session').expect(200);
    expect(childSession.headers['cache-control']).toBe('no-store');
    expect(childSession.body.profile).toMatchObject({
      ...login.body.profile,
      scale: 1,
      equippedAccessoryId: null,
      equippedAccessoryPosition: { x: 50, y: 25 }
    });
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
      .post('/api/child/pin/change')
      .send({
        newPin: '654321',
        confirmationPin: '654321'
      });

    expect(changePin.status).toBe(200);
    expect(changePin.body.profile.mustChangePin).toBe(false);
    await childAgent.get('/api/lecciones').expect(200);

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

  test('permite al Guardián editar un perfil con accesorio equipado', async () => {
    const guardianAgent = await registerGuardian('guardian-equipped-profile-edit@example.com');
    const profile = await createChildProfile(guardianAgent);
    const db = mongoose.connection.db;
    await db.collection('accessory_catalog').insertOne({
      _id: 'hoja',
      name: 'Hoja',
      compatibleAvatarIds: ['zorro', 'gato']
    });
    await db.collection('child_progress').insertOne({
      _id: new mongoose.Types.ObjectId(profile.id),
      ownedAccessoryIds: ['hoja']
    });
    await ChildProfile.findByIdAndUpdate(profile.id, {
      $set: { equippedAccessoryId: 'hoja' }
    });

    await guardianAgent.patch(`/api/guardian/profiles/${profile.id}`)
      .send({ nickname: 'Pipo renovado', avatarId: 'gato' })
      .expect(200, {
        profile: {
          id: profile.id,
          nickname: 'Pipo renovado',
          avatarId: 'gato',
          mustChangePin: true
        }
      });

    await expect(ChildProfile.findById(profile.id).lean())
      .resolves.toMatchObject({
        nickname: 'Pipo renovado',
        avatarId: 'gato',
        equippedAccessoryId: 'hoja'
      });
  });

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
      .post('/api/child/family/lookup')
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

  test('comparte la cuota por perfil entre las dos rutas de cambio de PIN', async () => {
    const guardian = await registerGuardian('shared-pin-change@example.com');
    const profile = await createChildProfile(guardian);
    const child = request.agent(app);
    await loginChild(child, profile.id, '123456');

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const route = attempt % 2 === 0 ? '/change-pin' : '/pin/change';
      await child.post('/api/child' + route).send({}).expect(400);
    }

    for (const route of ['/pin/change', '/change-pin']) {
      const response = await child.post('/api/child' + route).expect(429);
      expect(response.body.error).toBe('TOO_MANY_REQUESTS');
      expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
    }
    await child.get('/api/lecciones').expect(403, { error: 'PIN_CHANGE_REQUIRED' });
  }, 30000);

  test('mantiene la sesión restringida si falla el almacén de la cuota por perfil', async () => {
    const guardian = await registerGuardian('pin-change-store@example.com');
    const profile = await createChildProfile(guardian);
    const child = request.agent(app);
    await loginChild(child, profile.id, '123456');

    const consume = jest.spyOn(childPinChangeRateLimiter, 'consume')
      .mockRejectedValue(new Error('private store error'));
    try {
      for (const route of ['/change-pin', '/pin/change']) {
        await child.post('/api/child' + route)
          .send({ newPin: '654321', confirmationPin: '654321' })
          .expect(503, { error: 'AUTH_SERVICE_UNAVAILABLE' });
      }
    } finally {
      consume.mockRestore();
    }
    await child.get('/api/lecciones').expect(403, { error: 'PIN_CHANGE_REQUIRED' });
    const stored = await ChildProfile.findById(profile.id).select('+pinHash');
    expect(await verifyPassword('123456', stored.pinHash)).toBe(true);
  }, 30000);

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

  test('integra inventario adquirido, compatibilidad y persistencia de accesorios', async () => {
    const guardianAgent = await registerGuardian('guardian-accessories@example.com');
    const profile = await createChildProfile(guardianAgent);
    const childAgent = request.agent(app);
    await loginChild(childAgent, profile.id, '123456');
    await childAgent.post('/api/child/change-pin')
      .send({ newPin: '654321', confirmationPin: '654321' }).expect(200);

    await childAgent.get('/api/child/me/accessories')
      .expect(503, { error: 'ACCESSORY_CATALOG_UNAVAILABLE' });

    const db = mongoose.connection.db;
    await db.collection('accessory_catalog').insertMany([
      { _id: 'hoja', name: 'Hoja', compatibleAvatarIds: ['zorro'] },
      { _id: 'estrellas', name: 'Estrellas', compatibleAvatarIds: ['gato'] }
    ]);
    await db.collection('child_progress').insertOne({
      _id: new mongoose.Types.ObjectId(profile.id),
      ownedAccessoryIds: ['hoja']
    });

    await childAgent.get('/api/child/me/accessories')
      .expect(200, {
        accessories: [{
          id: 'hoja',
          name: 'Hoja',
          compatibleAvatarIds: ['zorro']
        }]
      });

    await childAgent.patch('/api/child/me/profile')
      .send({ equippedAccessoryId: 'estrellas' })
      .expect(409, { error: 'ACCESSORY_NOT_OWNED' });
    await childAgent.patch('/api/child/me/profile')
      .send({ equippedAccessoryId: 'no-existe' })
      .expect(400, { error: 'INVALID_INPUT' });
    await childAgent.patch('/api/child/me/profile')
      .send({ equippedAccessoryId: 'hoja' })
      .expect(200, {
        profile: {
          id: profile.id,
          nickname: profile.nickname,
          avatarId: 'zorro',
          scale: 1,
          equippedAccessoryId: 'hoja',
          equippedAccessoryPosition: { x: 50, y: 25 }
        }
      });

    await childAgent.patch('/api/child/me/profile')
      .send({ avatarId: 'gato' })
      .expect(409, { error: 'INCOMPATIBLE_ACCESSORY' });
    await childAgent.patch('/api/child/me/profile')
      .send({ scale: 1.2 })
      .expect(200, {
        profile: {
          id: profile.id,
          nickname: profile.nickname,
          avatarId: 'zorro',
          scale: 1.2,
          equippedAccessoryId: 'hoja',
          equippedAccessoryPosition: { x: 50, y: 25 }
        }
      });

    await childAgent.patch('/api/child/me/profile')
      .send({ equippedAccessoryPosition: { x: 67, y: 42 } })
      .expect(200, {
        profile: {
          id: profile.id,
          nickname: profile.nickname,
          avatarId: 'zorro',
          scale: 1.2,
          equippedAccessoryId: 'hoja',
          equippedAccessoryPosition: { x: 67, y: 42 }
        }
      });

    await childAgent.patch('/api/child/me/profile')
      .send({ equippedAccessoryId: null })
      .expect(200, {
        profile: {
          id: profile.id,
          nickname: profile.nickname,
          avatarId: 'zorro',
          scale: 1.2,
          equippedAccessoryId: null,
          equippedAccessoryPosition: { x: 50, y: 25 }
        }
      });
    await childAgent.get('/api/child/me/profile')
      .expect(200, {
        profile: {
          id: profile.id,
          nickname: profile.nickname,
          avatarId: 'zorro',
          scale: 1.2,
          equippedAccessoryId: null,
          equippedAccessoryPosition: { x: 50, y: 25 }
        }
      });
    await childAgent.get('/api/child/session')
      .expect(200, {
        profile: {
          id: profile.id,
          nickname: profile.nickname,
          avatarId: 'zorro',
          mustChangePin: false,
          scale: 1.2,
          equippedAccessoryId: null,
          equippedAccessoryPosition: { x: 50, y: 25 }
        }
      });

    await childAgent.post('/api/child/logout').expect(200);
    const freshChildAgent = request.agent(app);
    const reLogin = await loginChild(freshChildAgent, profile.id, '654321');
    expect(reLogin.body).toEqual({
      status: 'VERIFIED',
      profile: {
        id: profile.id,
        nickname: profile.nickname,
        avatarId: 'zorro',
        mustChangePin: false,
        scale: 1.2,
        equippedAccessoryId: null,
        equippedAccessoryPosition: { x: 50, y: 25 }
      }
    });
  });

  test('canjea desde el saldo real, valida el contrato y reproduce el comprobante', async () => {
    const guardianAgent = await registerGuardian('guardian-shop-contract@example.com');
    const profile = await createChildProfile(guardianAgent);
    const childAgent = request.agent(app);
    await loginChild(childAgent, profile.id, '123456');
    await childAgent.post('/api/child/change-pin')
      .send({ newPin: '654321', confirmationPin: '654321' }).expect(200);

    const db = mongoose.connection.db;
    await db.collection('accessory_catalog').insertMany([
      { _id: 'hoja', name: 'Hoja', priceGems: 15, available: true, compatibleAvatarIds: ['zorro'] },
      { _id: 'estrella', name: 'Estrella', priceGems: 30, available: true, compatibleAvatarIds: ['zorro'] },
      { _id: 'escudo', name: 'Escudo', priceGems: 55, available: true, compatibleAvatarIds: ['zorro'] }
    ]);
    const profileId = new mongoose.Types.ObjectId(profile.id);
    await db.collection('child_progress').insertOne({
      _id: profileId,
      xp: 50,
      gems: 20,
      completedLevelIds: [],
      ownedAccessoryIds: [],
      revision: 1
    });

    await childAgent.get('/api/child/me/shop').expect(200, {
      gems: 20,
      accessories: [
        { id: 'hoja', name: 'Hoja', priceGems: 15, available: true, owned: false },
        { id: 'estrella', name: 'Estrella', priceGems: 30, available: true, owned: false },
        { id: 'escudo', name: 'Escudo', priceGems: 55, available: true, owned: false }
      ]
    });

    const requestBody = {
      accessoryId: 'hoja',
      requestId: 'canje-001',
      expectedPriceGems: 15
    };
    const purchase = {
      accessoryId: 'hoja',
      chargedGems: 15,
      gems: 5,
      ownedAccessoryIds: ['hoja']
    };
    await childAgent.post('/api/child/me/shop/redemptions')
      .send(requestBody)
      .expect(201, purchase);
    await db.collection('accessory_catalog').updateOne(
      { _id: 'hoja' },
      { $set: { priceGems: 55 } }
    );
    await childAgent.get('/api/child/me/shop/redemptions/canje-001')
      .expect(200, purchase);
    await childAgent.post('/api/child/me/shop/redemptions')
      .send(requestBody)
      .expect(201, purchase);
    await childAgent.post('/api/child/me/shop/redemptions')
      .send({ accessoryId: 'estrella', requestId: 'canje-001', expectedPriceGems: 30 })
      .expect(409, { error: 'REQUEST_ID_CONFLICT' });
    await childAgent.post('/api/child/me/shop/redemptions')
      .send({ accessoryId: 'hoja', requestId: 'canje-otra-clave', expectedPriceGems: 55 })
      .expect(409, { error: 'ACCESSORY_ALREADY_OWNED' });

    for (const extraField of [
      { price: 1 },
      { gems: 100 },
      { profileId: new mongoose.Types.ObjectId().toString() }
    ]) {
      await childAgent.post('/api/child/me/shop/redemptions')
        .send({
          accessoryId: 'estrella',
          requestId: 'entrada-invalida',
          expectedPriceGems: 30,
          ...extraField
        })
        .expect(400, { error: 'INVALID_INPUT' });
    }
    await childAgent.post('/api/child/me/shop/redemptions')
      .send({ accessoryId: 'estrella', requestId: 'precio-no-enviado' })
      .expect(400, { error: 'INVALID_INPUT' });
    await childAgent.post('/api/child/me/shop/redemptions')
      .send({ accessoryId: 'no-existe', requestId: 'no-existe', expectedPriceGems: 0 })
      .expect(404, { error: 'ACCESSORY_NOT_FOUND' });
    await childAgent.post('/api/child/me/shop/redemptions')
      .send({ accessoryId: 'estrella', requestId: 'saldo-insuficiente', expectedPriceGems: 30 })
      .expect(409, { error: 'INSUFFICIENT_GEMS' });
    await db.collection('accessory_catalog').updateOne(
      { _id: 'escudo' },
      { $set: { available: false } }
    );
    await childAgent.post('/api/child/me/shop/redemptions')
      .send({ accessoryId: 'escudo', requestId: 'no-disponible', expectedPriceGems: 55 })
      .expect(409, { error: 'ACCESSORY_UNAVAILABLE' });

    for (const requestId of ['no-existe', 'no-disponible', 'saldo-insuficiente']) {
      await childAgent.get(`/api/child/me/shop/redemptions/${requestId}`)
        .expect(404, { error: 'REDEMPTION_NOT_FOUND' });
    }
    expect(await db.collection('child_progress').findOne({ _id: profileId }))
      .toMatchObject({ gems: 5, ownedAccessoryIds: ['hoja'], revision: 2 });
    expect(await db.collection('shop_redemptions').countDocuments({ profileId }))
      .toBe(1);
    await childAgent.get('/api/child/me/shop').expect(200, {
      gems: 5,
      accessories: [
        { id: 'hoja', name: 'Hoja', priceGems: 55, available: true, owned: true },
        { id: 'estrella', name: 'Estrella', priceGems: 30, available: true, owned: false },
        { id: 'escudo', name: 'Escudo', priceGems: 55, available: false, owned: false }
      ]
    });
  }, 30000);

  test('no descuenta gemas si el precio cambió después de la confirmación', async () => {
    const guardianAgent = await registerGuardian('guardian-shop-price-change@example.com');
    const profile = await createChildProfile(guardianAgent);
    const childAgent = request.agent(app);
    await loginChild(childAgent, profile.id, '123456');
    await childAgent.post('/api/child/change-pin')
      .send({ newPin: '654321', confirmationPin: '654321' }).expect(200);

    const db = mongoose.connection.db;
    await db.collection('accessory_catalog').insertOne({
      _id: 'hoja',
      name: 'Hoja',
      priceGems: 15,
      available: true,
      compatibleAvatarIds: ['zorro']
    });
    const profileId = new mongoose.Types.ObjectId(profile.id);
    await db.collection('child_progress').insertOne({
      _id: profileId,
      xp: 0,
      gems: 60,
      completedLevelIds: [],
      ownedAccessoryIds: [],
      revision: 1
    });

    await childAgent.get('/api/child/me/shop')
      .expect(200)
      .then(({ body }) => expect(body.accessories[0].priceGems).toBe(15));
    await db.collection('accessory_catalog').updateOne(
      { _id: 'hoja' },
      { $set: { priceGems: 55 } }
    );

    await childAgent.post('/api/child/me/shop/redemptions')
      .send({
        accessoryId: 'hoja',
        requestId: 'precio-confirmado-antiguo',
        expectedPriceGems: 15
      })
      .expect(409, { error: 'PRICE_CHANGED' });
    expect(await db.collection('child_progress').findOne({ _id: profileId }))
      .toMatchObject({ gems: 60, ownedAccessoryIds: [], revision: 1 });
    expect(await db.collection('shop_redemptions').countDocuments({ profileId }))
      .toBe(0);

    await childAgent.post('/api/child/me/shop/redemptions')
      .send({
        accessoryId: 'hoja',
        requestId: 'precio-confirmado-nuevo',
        expectedPriceGems: 55
      })
      .expect(201, {
        accessoryId: 'hoja',
        chargedGems: 55,
        gems: 5,
        ownedAccessoryIds: ['hoja']
      });
  }, 30000);

  test('revierte un canje completo si MongoDB aborta la escritura del comprobante', async () => {
    const guardianAgent = await registerGuardian('guardian-shop-rollback@example.com');
    const profile = await createChildProfile(guardianAgent);
    const childAgent = request.agent(app);
    await loginChild(childAgent, profile.id, '123456');
    await childAgent.post('/api/child/change-pin')
      .send({ newPin: '654321', confirmationPin: '654321' }).expect(200);

    const db = mongoose.connection.db;
    await db.collection('accessory_catalog').insertOne({
      _id: 'hoja',
      name: 'Hoja',
      priceGems: 15,
      available: true,
      compatibleAvatarIds: ['zorro']
    });
    const profileId = new mongoose.Types.ObjectId(profile.id);
    await db.collection('child_progress').insertOne({
      _id: profileId,
      xp: 0,
      gems: 20,
      completedLevelIds: [],
      ownedAccessoryIds: [],
      revision: 1
    });

    await db.command({
      collMod: 'shop_redemptions',
      validator: {
        $jsonSchema: {
          bsonType: 'object',
          required: ['injectedReceiptFailure']
        }
      }
    });
    try {
      await childAgent.post('/api/child/me/shop/redemptions')
        .send({ accessoryId: 'hoja', requestId: 'aborto-canje', expectedPriceGems: 15 })
        .expect(500, { error: 'INTERNAL_SERVER_ERROR' });
    } finally {
      await db.command({ collMod: 'shop_redemptions', validator: {} });
    }

    expect(await db.collection('child_progress').findOne({ _id: profileId }))
      .toMatchObject({ gems: 20, ownedAccessoryIds: [], revision: 1 });
    expect(await db.collection('shop_redemptions').countDocuments({ profileId }))
      .toBe(0);

    await childAgent.post('/api/child/me/shop/redemptions')
      .send({ accessoryId: 'hoja', requestId: 'aborto-canje', expectedPriceGems: 15 })
      .expect(201, {
        accessoryId: 'hoja',
        chargedGems: 15,
        gems: 5,
        ownedAccessoryIds: ['hoja']
      });
    expect(await db.collection('child_progress').findOne({ _id: profileId }))
      .toMatchObject({ gems: 5, ownedAccessoryIds: ['hoja'], revision: 2 });
  }, 30000);

  test('muestra y canjea Escudo a 55 gemas en MongoDB', async () => {
    const guardianAgent = await registerGuardian('guardian-shop-shield@example.com');
    const profile = await createChildProfile(guardianAgent);
    const childAgent = request.agent(app);
    await loginChild(childAgent, profile.id, '123456');
    await childAgent.post('/api/child/change-pin')
      .send({ newPin: '654321', confirmationPin: '654321' }).expect(200);

    const db = mongoose.connection.db;
    await db.collection('accessory_catalog').insertOne({
      _id: 'escudo',
      name: 'Escudo',
      priceGems: 55,
      available: true,
      shopVisible: true,
      compatibleAvatarIds: ['zorro']
    });
    const profileId = new mongoose.Types.ObjectId(profile.id);
    await db.collection('child_progress').insertOne({
      _id: profileId,
      xp: 0,
      gems: 60,
      completedLevelIds: [],
      ownedAccessoryIds: [],
      revision: 1
    });

    await childAgent.get('/api/child/me/shop')
      .expect(200, {
        gems: 60,
        accessories: [{
          id: 'escudo',
          name: 'Escudo',
          priceGems: 55,
          available: true,
          owned: false
        }]
      });
    await childAgent.post('/api/child/me/shop/redemptions')
      .send({ accessoryId: 'escudo', requestId: 'escudo-55', expectedPriceGems: 55 })
      .expect(201, {
        accessoryId: 'escudo',
        chargedGems: 55,
        gems: 5,
        ownedAccessoryIds: ['escudo']
      });
  }, 30000);

  test('serializa canjes simultáneos con clave común y accesorios distintos', async () => {
    const guardianAgent = await registerGuardian('guardian-shop-race@example.com');
    const profile = await createChildProfile(guardianAgent);
    const childAgent = request.agent(app);
    await loginChild(childAgent, profile.id, '123456');
    await childAgent.post('/api/child/change-pin')
      .send({ newPin: '654321', confirmationPin: '654321' }).expect(200);

    const db = mongoose.connection.db;
    await db.collection('accessory_catalog').insertMany([
      { _id: 'hoja', name: 'Hoja', priceGems: 15, available: true, compatibleAvatarIds: ['zorro'] },
      { _id: 'estrella', name: 'Estrella', priceGems: 30, available: true, compatibleAvatarIds: ['zorro'] },
      { _id: 'escudo', name: 'Escudo', priceGems: 55, available: true, compatibleAvatarIds: ['zorro'] }
    ]);
    const profileId = new mongoose.Types.ObjectId(profile.id);
    await db.collection('child_progress').insertOne({
      _id: profileId,
      xp: 0,
      gems: 100,
      completedLevelIds: [],
      ownedAccessoryIds: [],
      revision: 1
    });

    const sameRequest = () => childAgent.post('/api/child/me/shop/redemptions')
      .send({ accessoryId: 'hoja', requestId: 'misma-clave', expectedPriceGems: 15 });
    const duplicateResponses = await Promise.all([sameRequest(), sameRequest()]);
    expect(duplicateResponses.map(response => response.status)).toEqual([201, 201]);
    expect(duplicateResponses[0].body).toEqual(duplicateResponses[1].body);
    expect(duplicateResponses[0].body).toMatchObject({
      accessoryId: 'hoja',
      chargedGems: 15,
      gems: 85,
      ownedAccessoryIds: ['hoja']
    });

    const differentPurchases = await Promise.all([
      childAgent.post('/api/child/me/shop/redemptions')
        .send({ accessoryId: 'estrella', requestId: 'estrella-clave', expectedPriceGems: 30 }),
      childAgent.post('/api/child/me/shop/redemptions')
        .send({ accessoryId: 'escudo', requestId: 'escudo-clave', expectedPriceGems: 55 })
    ]);
    expect(differentPurchases.map(response => response.status).sort())
      .toEqual([201, 201]);

    const progress = await db.collection('child_progress').findOne({ _id: profileId });
    expect(progress.gems).toBe(0);
    expect(progress.ownedAccessoryIds.sort()).toEqual(['escudo', 'estrella', 'hoja']);
    expect(await db.collection('shop_redemptions').countDocuments({ profileId }))
      .toBe(3);

    await db.collection('child_progress').updateOne(
      { _id: profileId },
      { $set: { gems: 20, ownedAccessoryIds: [] }, $inc: { revision: 1 } }
    );
    await db.collection('shop_redemptions').deleteMany({ profileId });
    const sameAccessoryDifferentKeys = await Promise.all([
      childAgent.post('/api/child/me/shop/redemptions')
        .send({ accessoryId: 'hoja', requestId: 'hoja-clave-a', expectedPriceGems: 15 }),
      childAgent.post('/api/child/me/shop/redemptions')
        .send({ accessoryId: 'hoja', requestId: 'hoja-clave-b', expectedPriceGems: 15 })
    ]);
    expect(sameAccessoryDifferentKeys.map(response => response.status).sort())
      .toEqual([201, 409]);
    expect(await db.collection('child_progress').findOne({ _id: profileId }))
      .toMatchObject({ gems: 5, ownedAccessoryIds: ['hoja'] });
    expect(await db.collection('shop_redemptions').countDocuments({ profileId }))
      .toBe(1);
  }, 30000);

  test('conserva un premio concurrente con el débito en el mismo progreso', async () => {
    const fixture = structuredClone(catalog);
    const level = fixture.modules[0].levels[0];
    const [question] = level.questions;
    level.questions = [question];
    const db = mongoose.connection.db;
    await publishLearningCatalog(db, fixture);

    const guardianAgent = await registerGuardian('guardian-shop-reward-race@example.com');
    const profile = await createChildProfile(guardianAgent);
    const childAgent = request.agent(app);
    await loginChild(childAgent, profile.id, '123456');
    await childAgent.post('/api/child/change-pin')
      .send({ newPin: '654321', confirmationPin: '654321' }).expect(200);

    await db.collection('accessory_catalog').insertOne({
      _id: 'hoja',
      name: 'Hoja',
      priceGems: 15,
      available: true,
      compatibleAvatarIds: ['zorro']
    });
    const profileId = new mongoose.Types.ObjectId(profile.id);
    await db.collection('child_progress').insertOne({
      _id: profileId,
      xp: 0,
      gems: 15,
      completedLevelIds: [],
      ownedAccessoryIds: [],
      revision: 1
    });

    const base = '/api/child/learning';
    const { body: { attempt } } = await childAgent.post(`${base}/attempts`)
      .send({ levelId: level.id })
      .expect(201);
    const [answer, redemption] = await Promise.all([
      childAgent.post(`${base}/attempts/${attempt.id}/answers`)
        .send({
          questionId: question.id,
          optionId: question.correctOptionId,
          requestId: 'premio-servicio-real',
          expectedRevision: attempt.revision
        }),
      childAgent.post('/api/child/me/shop/redemptions')
        .send({ accessoryId: 'hoja', requestId: 'premio-concurrente', expectedPriceGems: 15 })
    ]);

    expect(answer.status).toBe(200);
    expect(answer.body.reward).toEqual({ ...level.reward, firstCompletion: true });
    expect(redemption.status).toBe(201);
    expect(await db.collection('child_progress').findOne({ _id: profileId }))
      .toMatchObject({
        xp: level.reward.xp,
        gems: 20,
        completedLevelIds: [level.id],
        ownedAccessoryIds: ['hoja'],
        revision: 3
      });
  }, 30000);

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
