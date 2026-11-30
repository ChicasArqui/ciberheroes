
const os = require('node:os');
const mongoose = require('mongoose');
const { MongoStore } = require('connect-mongo');
const request = require('supertest');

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
  'child_pin_ip'
];

describeWithMongo('integración real: perfiles y autenticación infantil', () => {
  let app;
  let sessionStore;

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

    const childPinRateLimiter = createChildPinRateLimiter({
      storeClient,
      dbName,
      secret
    });

    await Promise.all([
      authRateLimiters.ready,
      childPinRateLimiter.ready
    ]);

    app = baseApp.createApp({
      sessionMiddleware,
      authRateLimiters,
      childPinRateLimiter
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

  async function registerGuardian(email) {
    const guardianAgent = request.agent(app);

    const response = await guardianAgent
      .post('/api/auth/register')
      .send({
        email,
        password: 'ClaveSegura123!abc'
      });

    expect(response.status).toBe(201);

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

    const login = await childAgent
      .post('/api/child/login')
      .send({
        profileId: createdProfile.id,
        pin: '123456'
      });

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

    await oldPinAgent
      .post('/api/child/login')
      .send({
        profileId: createdProfile.id,
        pin: '123456'
      })
      .expect(401);

    // El PIN definitivo sí permite iniciar sesión.
    const newPinAgent = request.agent(app);

    const definitiveLogin = await newPinAgent
      .post('/api/child/login')
      .send({
        profileId: createdProfile.id,
        pin: '654321'
      });

    expect(definitiveLogin.status).toBe(200);
    expect(definitiveLogin.body.profile.mustChangePin).toBe(false);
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

  test('ignora PIN definitivos al detectar duplicados temporales', async () => {
    const guardianAgent = await registerGuardian('guardian-pin-privacy@example.com');
    const firstProfile = await createChildProfile(guardianAgent);
    const childAgent = request.agent(app);
    await childAgent.post('/api/child/login')
      .send({ profileId: firstProfile.id, pin: '123456' }).expect(200);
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
    expect(duplicatePending.status).toBe(409);
    expect(duplicatePending.body.error).toBe('DUPLICATE_TEMPORARY_PIN');
  });

  test('rechaza PIN vencido, permite restablecerlo y revoca la sesión anterior', async () => {
    const guardianAgent = await registerGuardian('guardian-pin-expiry@example.com');
    const profile = await createChildProfile(guardianAgent);
    const oldChildAgent = request.agent(app);
    await oldChildAgent.post('/api/child/login')
      .send({ profileId: profile.id, pin: '123456' }).expect(200);

    await ChildProfile.updateOne(
      { _id: profile.id },
      { $set: { temporaryPinExpiresAt: new Date(Date.now() - 1) } }
    );
    await oldChildAgent.post('/api/child/change-pin')
      .send({ newPin: '654321', confirmationPin: '654321' })
      .expect(403, { error: 'TEMPORARY_PIN_EXPIRED' });
    await request(app).post('/api/child/login')
      .send({ profileId: profile.id, pin: '123456' })
      .expect(401, { error: 'INVALID_CREDENTIALS' });

    const reset = await guardianAgent.patch(`/api/guardian/profiles/${profile.id}`)
      .send({ temporaryPin: '654321', confirmationPin: '654321' });
    expect(reset.status).toBe(200);
    expect(reset.body.profile.mustChangePin).toBe(true);
    expect(JSON.stringify(reset.body)).not.toContain('654321');

    // La versión de autenticación revoca cualquier sesión previa al reset.
    await oldChildAgent.get('/api/lecciones')
      .expect(401, { error: 'CHILD_AUTHENTICATION_REQUIRED' });

    const refreshedChildAgent = request.agent(app);
    await refreshedChildAgent.post('/api/child/login')
      .send({ profileId: profile.id, pin: '654321' }).expect(200);
    await refreshedChildAgent.post('/api/child/change-pin')
      .send({ newPin: '777777', confirmationPin: '777777' }).expect(200);
  });

  test('restablecer el PIN invalida inmediatamente las sesiones infantiles anteriores', async () => {
    const guardianAgent = await registerGuardian('guardian-session-revoke@example.com');
    const profile = await createChildProfile(guardianAgent);
    const oldChildAgent = request.agent(app);

    await oldChildAgent.post('/api/child/login')
      .send({ profileId: profile.id, pin: '123456' })
      .expect(200);

    await guardianAgent.patch(`/api/guardian/profiles/${profile.id}`)
      .send({ temporaryPin: '654321', confirmationPin: '654321' })
      .expect(200);

    await oldChildAgent.get('/api/lecciones')
      .expect(401, { error: 'CHILD_AUTHENTICATION_REQUIRED' });

    const newChildAgent = request.agent(app);
    const newPinLogin = await newChildAgent.post('/api/child/login')
      .send({ profileId: profile.id, pin: '654321' });
    expect(newPinLogin.status).toBe(200);
    expect(newPinLogin.body.profile).toMatchObject({
      id: profile.id,
      mustChangePin: true
    });
  });

  test('logout destruye la sesión infantil y un perfil eliminado pierde acceso', async () => {
    const guardianAgent = await registerGuardian('guardian-logout@example.com');
    const profile = await createChildProfile(guardianAgent);
    const childAgent = request.agent(app);
    await childAgent.post('/api/child/login')
      .send({ profileId: profile.id, pin: '123456' }).expect(200);

    const logout = await childAgent.post('/api/child/logout');
    expect(logout.status).toBe(200);
    expect(logout.headers['set-cookie']?.join(';')).toMatch(
      /ciberheroes\.sid=;.*Expires=Thu, 01 Jan 1970 00:00:00 GMT/i
    );
    await childAgent.get('/api/lecciones')
      .expect(401, { error: 'CHILD_AUTHENTICATION_REQUIRED' });

    await guardianAgent.post('/api/child/logout')
      .expect(401, { error: 'CHILD_AUTHENTICATION_REQUIRED' });
    await guardianAgent.get('/api/guardian/family').expect(200);

    const activeChildAgent = request.agent(app);
    await activeChildAgent.post('/api/child/login')
      .send({ profileId: profile.id, pin: '123456' }).expect(200);
    await guardianAgent.delete(`/api/guardian/profiles/${profile.id}`).expect(200);
    await activeChildAgent.get('/api/lecciones')
      .expect(401, { error: 'CHILD_AUTHENTICATION_REQUIRED' });
  });

  test('solo una de dos asignaciones simultáneas del mismo PIN familiar se guarda', async () => {
    const guardianAgent = await registerGuardian('guardian-race-create@example.com');
    const submit = (nickname) => guardianAgent.post('/api/guardian/profiles').send({
      nickname, avatarId: 'zorro',
      temporaryPin: '314159', confirmationPin: '314159'
    });

    const responses = await Promise.all([submit('Luna'), submit('Sol')]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    const repeated = await submit('Tercero');
    expect(repeated.status).toBe(409);
    expect(repeated.body.error).toBe('DUPLICATE_TEMPORARY_PIN');
    const profiles = await guardianAgent.get('/api/guardian/profiles').expect(200);
    expect(profiles.body.profiles).toHaveLength(1);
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
      .patch(`/api/guardian/profiles/${profile.id}`)
      .send({ temporaryPin: pin, confirmationPin: pin });

    const responses = await Promise.all([reset('111111'), reset('222222')]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const stored = await ChildProfile.findById(profile.id).select('+pinHash');
    const winningPin = responses[0].status === 200 ? '111111' : '222222';
    expect(await verifyPassword(winningPin, stored.pinHash)).toBe(true);
    expect(stored.authVersion).toBe(1);
    expect(stored.profileVersion).toBe(1);
  });

  test('un PIN se puede reutilizar al vencer su reserva', async () => {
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
      .select('+temporaryPinFingerprint');
    expect(expiredStored.temporaryPinFingerprint).toBeUndefined();
  });

  test('se libera la reserva al convertir el PIN en definitivo o eliminar el perfil', async () => {
    const guardianAgent = await registerGuardian('guardian-pin-release@example.com');
    const firstProfile = await createChildProfile(guardianAgent);
    const childAgent = request.agent(app);
    await childAgent.post('/api/child/login')
      .send({ profileId: firstProfile.id, pin: '123456' }).expect(200);
    await childAgent.post('/api/child/change-pin')
      .send({ newPin: '654321', confirmationPin: '654321' }).expect(200);

    const definitive = await ChildProfile.findById(firstProfile.id)
      .select('+temporaryPinFingerprint');
    expect(definitive.temporaryPinFingerprint).toBeUndefined();
    const afterDefinitive = await guardianAgent.post('/api/guardian/profiles').send({
      nickname: 'Luna', avatarId: 'gato',
      temporaryPin: '123456', confirmationPin: '123456'
    });
    expect(afterDefinitive.status).toBe(201);

    const profileToDelete = afterDefinitive.body.profile;
    await guardianAgent.delete(`/api/guardian/profiles/${profileToDelete.id}`).expect(200);
    const afterDelete = await guardianAgent.post('/api/guardian/profiles').send({
      nickname: 'Sol', avatarId: 'zorro',
      temporaryPin: '123456', confirmationPin: '123456'
    });
    expect(afterDelete.status).toBe(201);
  });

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

      for (const ip of [firstIp, equivalentIp]) {
        await request(app)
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
