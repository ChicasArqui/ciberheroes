jest.mock('../src/modules/auth/guardian.model', () => ({
  create: jest.fn(),
  exists: jest.fn()
}));

jest.mock('../src/modules/auth/guardian-identity.model', () => ({
  create: jest.fn(),
  findOne: jest.fn()
}));

jest.mock('../src/modules/profiles/family.model', () => ({
  create: jest.fn()
}));

jest.mock('../src/modules/profiles/family-code.service', () => ({
  generateFamilyCode: jest.fn(() => 'AB12CD34')
}));

jest.mock('mongoose', () => ({
  startSession: jest.fn()
}));

jest.mock('../src/modules/auth/social-auth.service', () => ({
  authenticateSocialGuardian: jest.fn()
}));

const mongoose = require('mongoose');
const Guardian = require('../src/modules/auth/guardian.model');
const GuardianIdentity = require('../src/modules/auth/guardian-identity.model');
const Family = require('../src/modules/profiles/family.model');
const {
  authenticateSocialGuardian: authenticateSocialGuardianMock
} = require('../src/modules/auth/social-auth.service');
const { authenticateSocialGuardian } = jest.requireActual('../src/modules/auth/social-auth.service');
const {
  createSocialAuth,
  getFrontendUrl,
  getSocialProviderConfigs
} = require('../src/modules/auth/social-auth');

beforeEach(() => {
  jest.clearAllMocks();
  Guardian.create.mockReset();
  Guardian.exists.mockReset();
  GuardianIdentity.create.mockReset();
  GuardianIdentity.findOne.mockReset();
  Family.create.mockReset();
  mongoose.startSession.mockReset();
  Guardian.exists.mockResolvedValue(false);
  GuardianIdentity.findOne.mockReturnValue({
    populate: jest.fn().mockResolvedValue(null)
  });
  authenticateSocialGuardianMock.mockResolvedValue({
    authVersion: 0,
    guardian: { id: 'guardian-1', email: 'guardian@example.com' }
  });
});

test('requiere correo verificado de Google', async () => {
  await expect(authenticateSocialGuardian({
    provider: 'google',
    providerId: 'google-1',
    email: 'guardian@example.com',
    emailVerified: false
  })).rejects.toMatchObject({ code: 'SOCIAL_IDENTITY_UNAVAILABLE' });
  expect(Guardian.exists).not.toHaveBeenCalled();
  expect(mongoose.startSession).not.toHaveBeenCalled();
});

test('no vincula automáticamente una cuenta social con un correo registrado', async () => {
  Guardian.exists.mockResolvedValue(true);

  await expect(authenticateSocialGuardian({
    provider: 'facebook',
    providerId: 'facebook-1',
    email: 'guardian@example.com'
  })).rejects.toMatchObject({ code: 'SOCIAL_ACCOUNT_LINK_REQUIRED' });
  expect(mongoose.startSession).not.toHaveBeenCalled();
});

test('crea una familia y vincula una identidad social nueva', async () => {
  const session = {
    withTransaction: jest.fn(async callback => callback()),
    endSession: jest.fn().mockResolvedValue(undefined)
  };
  mongoose.startSession.mockResolvedValue(session);
  Guardian.exists.mockResolvedValue(false);
  Family.create.mockResolvedValue([{ _id: 'family-1' }]);
  Guardian.create.mockResolvedValue([{
    _id: { toString: () => 'guardian-1' },
    email: 'guardian@example.com',
    authVersion: 0
  }]);

  const result = await authenticateSocialGuardian({
    provider: 'google',
    providerId: 'google-1',
    email: 'Guardian@Example.com',
    emailVerified: true
  });

  expect(result).toEqual({
    authVersion: 0,
    guardian: { id: 'guardian-1', email: 'guardian@example.com' }
  });
  expect(GuardianIdentity.create).toHaveBeenCalledWith([{
    provider: 'google',
    providerId: 'google-1',
    guardianId: expect.anything()
  }], { session });
  expect(session.endSession).toHaveBeenCalledTimes(1);
});

test('mantiene OAuth apagado hasta disponer de claves y callback HTTPS en producción', () => {
  expect(getSocialProviderConfigs({ NODE_ENV: 'production' })).toEqual({});
  expect(getSocialProviderConfigs({
    NODE_ENV: 'production',
    GOOGLE_CLIENT_ID: 'client',
    GOOGLE_CLIENT_SECRET: 'secret',
    GOOGLE_CALLBACK_URL: 'http://api.example.com/api/auth/google/callback'
  })).toEqual({});
});

test('carga configuraciones locales válidas y deriva el callback desde la API pública', () => {
  expect(getSocialProviderConfigs({
    GOOGLE_CLIENT_ID: 'google-client',
    GOOGLE_CLIENT_SECRET: 'google-secret'
  })).toEqual({
    google: {
      clientID: 'google-client',
      clientSecret: 'google-secret',
      callbackURL: 'http://localhost:3000/api/auth/google/callback'
    }
  });
  expect(getSocialProviderConfigs({
    NODE_ENV: 'production',
    PUBLIC_API_URL: 'https://api.example.test',
    FACEBOOK_CLIENT_ID: 'facebook-client',
    FACEBOOK_CLIENT_SECRET: 'facebook-secret'
  })).toEqual({
    facebook: {
      clientID: 'facebook-client',
      clientSecret: 'facebook-secret',
      callbackURL: 'https://api.example.test/api/auth/facebook/callback'
    }
  });
});

test.each([
  ['ruta incorrecta', 'https://api.example.test/wrong'],
  ['query string', 'https://api.example.test/api/auth/google/callback?next=/'],
  ['origen inseguro', 'http://api.example.test/api/auth/google/callback']
])('deshabilita Google con callback OAuth inválido: %s', (_case, callbackURL) => {
  expect(getSocialProviderConfigs({
    NODE_ENV: 'production',
    GOOGLE_CLIENT_ID: 'client',
    GOOGLE_CLIENT_SECRET: 'secret',
    GOOGLE_CALLBACK_URL: callbackURL
  })).toEqual({});
});

test('valida la URL frontal y solo construye estrategias con configuración completa', async () => {
  expect(getFrontendUrl({ NODE_ENV: 'production' })).toBeNull();
  expect(getFrontendUrl({ FRONTEND_URL: 'javascript:alert(1)' })).toBeNull();

  const { passport, providers } = createSocialAuth({
    GOOGLE_CLIENT_ID: 'google-client',
    GOOGLE_CLIENT_SECRET: 'google-secret',
    GOOGLE_CALLBACK_URL: 'http://localhost:3000/api/auth/google/callback',
    FACEBOOK_CLIENT_ID: 'facebook-client',
    FACEBOOK_CLIENT_SECRET: 'facebook-secret',
    FACEBOOK_CALLBACK_URL: 'http://localhost:3000/api/auth/facebook/callback',
    FRONTEND_URL: 'http://localhost:5173'
  });
  expect(providers.google).toBeDefined();
  expect(providers.facebook).toBeDefined();

  const result = { guardian: { id: 'guardian-1' } };
  authenticateSocialGuardianMock.mockResolvedValue(result);
  const googleDone = jest.fn();
  await passport._strategy('google')._verify(
    'access-token',
    'refresh-token',
    { id: 'google-id', emails: [{ value: 'guardian@example.com' }], _json: { email_verified: true } },
    googleDone
  );
  expect(authenticateSocialGuardianMock).toHaveBeenCalledWith({
    provider: 'google',
    providerId: 'google-id',
    email: 'guardian@example.com',
    emailVerified: true
  });
  expect(googleDone).toHaveBeenCalledWith(null, result);

  const facebookDone = jest.fn();
  await passport._strategy('facebook')._verify(
    'access-token',
    'refresh-token',
    { id: 'facebook-id', emails: [{ value: 'guardian@example.com' }] },
    facebookDone
  );
  expect(authenticateSocialGuardianMock).toHaveBeenLastCalledWith({
    provider: 'facebook',
    providerId: 'facebook-id',
    email: 'guardian@example.com'
  });
  expect(facebookDone).toHaveBeenCalledWith(null, result);
});

test('pasa errores de identidad al manejador OAuth y desactiva proveedores sin URL frontal segura', async () => {
  const failure = new Error('social identity failed');
  authenticateSocialGuardianMock.mockRejectedValue(failure);
  const { passport } = createSocialAuth({
    GOOGLE_CLIENT_ID: 'google-client',
    GOOGLE_CLIENT_SECRET: 'google-secret',
    GOOGLE_CALLBACK_URL: 'http://localhost:3000/api/auth/google/callback',
    FRONTEND_URL: 'not-a-url'
  });
  expect(passport._strategy('google')).toBeUndefined();

  const valid = createSocialAuth({
    GOOGLE_CLIENT_ID: 'google-client',
    GOOGLE_CLIENT_SECRET: 'google-secret',
    GOOGLE_CALLBACK_URL: 'http://localhost:3000/api/auth/google/callback',
    FRONTEND_URL: 'http://localhost:5173'
  });
  const done = jest.fn();
  await valid.passport._strategy('google')._verify(
    'access-token',
    'refresh-token',
    { id: 'google-id', emails: [{ value: 'guardian@example.com' }], _json: { email_verified: false } },
    done
  );
  expect(done).toHaveBeenCalledWith(failure);
});

describe('authenticateSocialGuardian edge cases', () => {
  test.each([
    [{ provider: 'unknown', providerId: 'id', email: 'guardian@example.com' }],
    [{ provider: 'google', providerId: '', email: 'guardian@example.com', emailVerified: true }],
    [{ provider: 'google', providerId: 'id', email: 'invalid', emailVerified: true }]
  ])('rechaza una identidad social inválida', async input => {
    await expect(authenticateSocialGuardian(input))
      .rejects.toMatchObject({ code: 'SOCIAL_IDENTITY_UNAVAILABLE' });
  });

  test('inicia sesión con una identidad previamente vinculada', async () => {
    GuardianIdentity.findOne.mockReturnValue({
      populate: jest.fn().mockResolvedValue({
        guardianId: {
          _id: { toString: () => 'guardian-existing' },
          email: 'guardian@example.com',
          authVersion: 2
        }
      })
    });

    await expect(authenticateSocialGuardian({
      provider: 'facebook',
      providerId: 'facebook-id',
      email: 'guardian@example.com'
    })).resolves.toEqual({
      authVersion: 2,
      guardian: { id: 'guardian-existing', email: 'guardian@example.com' }
    });
    expect(Guardian.exists).not.toHaveBeenCalled();
  });

  test('reintenta códigos familiares duplicados y devuelve error al agotar intentos', async () => {
    const duplicate = Object.assign(new Error('duplicate family'), {
      code: 11000,
      keyPattern: { familyCode: 1 }
    });
    const session = {
      withTransaction: jest.fn(async callback => callback()),
      endSession: jest.fn().mockResolvedValue(undefined)
    };
    mongoose.startSession.mockResolvedValue(session);
    Guardian.exists.mockResolvedValue(false);
    Family.create.mockRejectedValueOnce(duplicate)
      .mockResolvedValueOnce([{ _id: 'family-1' }]);
    Guardian.create.mockResolvedValue([{
      _id: { toString: () => 'guardian-1' },
      email: 'guardian@example.com'
    }]);

    await authenticateSocialGuardian({
      provider: 'facebook',
      providerId: 'facebook-id',
      email: 'guardian@example.com'
    });
    expect(mongoose.startSession).toHaveBeenCalledTimes(2);
    expect(session.endSession).toHaveBeenCalledTimes(2);

    mongoose.startSession.mockResolvedValue(session);
    Family.create.mockRejectedValue(duplicate);
    await expect(authenticateSocialGuardian({
      provider: 'facebook',
      providerId: 'facebook-id-2',
      email: 'another@example.com'
    })).rejects.toMatchObject({ code: 'FAMILY_CODE_GENERATION_FAILED' });
  });

  test('maneja colisiones concurrentes de correo e identidad social', async () => {
    const session = {
      withTransaction: jest.fn(async callback => callback()),
      endSession: jest.fn().mockResolvedValue(undefined)
    };
    mongoose.startSession.mockResolvedValue(session);
    Guardian.exists.mockResolvedValue(false);
    const emailDuplicate = Object.assign(new Error('email duplicate'), {
      code: 11000,
      keyPattern: { email: 1 }
    });
    Family.create.mockResolvedValue([{ _id: 'family-1' }]);
    Guardian.create.mockRejectedValueOnce(emailDuplicate);
    await expect(authenticateSocialGuardian({
      provider: 'facebook',
      providerId: 'facebook-email-collision',
      email: 'guardian@example.com'
    })).rejects.toMatchObject({ code: 'SOCIAL_ACCOUNT_LINK_REQUIRED' });

    const providerDuplicate = Object.assign(new Error('identity duplicate'), {
      code: 11000,
      keyPattern: { provider: 1, providerId: 1 }
    });
    Guardian.create.mockResolvedValue([{
      _id: { toString: () => 'guardian-race' },
      email: 'guardian@example.com'
    }]);
    GuardianIdentity.create.mockRejectedValue(providerDuplicate);
    GuardianIdentity.findOne
      .mockReturnValueOnce({ populate: jest.fn().mockResolvedValue(null) })
      .mockReturnValueOnce({
        populate: jest.fn().mockResolvedValue({
          guardianId: {
            _id: { toString: () => 'guardian-winner' },
            email: 'guardian@example.com'
          }
        })
      });

    await expect(authenticateSocialGuardian({
      provider: 'facebook',
      providerId: 'facebook-race',
      email: 'guardian@example.com'
    })).resolves.toEqual({
      authVersion: 0,
      guardian: { id: 'guardian-winner', email: 'guardian@example.com' }
    });
  });
});
