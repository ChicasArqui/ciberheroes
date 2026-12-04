jest.mock('node:crypto', () => {
  const crypto = jest.requireActual('node:crypto');
  return { ...crypto, randomBytes: jest.fn(crypto.randomBytes) };
});

jest.mock('mongoose', () => ({
  startSession: jest.fn()
}));

jest.mock('../src/modules/auth/guardian.model', () => ({
  findOne: jest.fn(),
  updateOne: jest.fn()
}));

jest.mock('../src/modules/auth/password-reset-token.model', () => ({
  create: jest.fn(),
  deleteMany: jest.fn(),
  deleteOne: jest.fn(),
  findOneAndUpdate: jest.fn(),
  updateMany: jest.fn()
}));

jest.mock('../src/modules/auth/password.service', () => ({
  hashPassword: jest.fn()
}));

jest.mock('../src/modules/auth/password-reset-mail.service', () => ({
  getPasswordResetMailConfig: jest.fn(),
  sendPasswordResetEmail: jest.fn()
}));

const { randomBytes } = require('node:crypto');
const mongoose = require('mongoose');
const Guardian = require('../src/modules/auth/guardian.model');
const PasswordResetToken = require('../src/modules/auth/password-reset-token.model');
const { hashPassword } = require('../src/modules/auth/password.service');
const {
  getPasswordResetMailConfig,
  sendPasswordResetEmail
} = require('../src/modules/auth/password-reset-mail.service');
const {
  requestGuardianPasswordReset,
  resetGuardianPassword
} = require('../src/modules/auth/password-reset.service');

const validEmail = 'guardian@example.com';
const validPassword = 'ClaveSegura123!abc';

function flushBackgroundEmail() {
  return new Promise(resolve => setImmediate(resolve));
}

beforeEach(() => {
  jest.clearAllMocks();
  getPasswordResetMailConfig.mockReturnValue({ configured: true });
  PasswordResetToken.deleteMany.mockResolvedValue({});
  PasswordResetToken.create.mockResolvedValue({});
  PasswordResetToken.deleteOne.mockResolvedValue({});
  PasswordResetToken.updateMany.mockResolvedValue({});
  Guardian.updateOne.mockResolvedValue({ matchedCount: 1 });
  hashPassword.mockResolvedValue('hash-de-prueba');
});

describe('requestGuardianPasswordReset', () => {
  test('responde igual para una cuenta inexistente sin generar token', async () => {
    Guardian.findOne.mockReturnValue({
      select: jest.fn().mockResolvedValue(null)
    });

    await expect(requestGuardianPasswordReset({ email: validEmail })).resolves.toBeUndefined();
    expect(PasswordResetToken.create).not.toHaveBeenCalled();
    expect(sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  test('guarda solamente el hash del token y envía el token original por correo', async () => {
    Guardian.findOne.mockReturnValue({
      select: jest.fn().mockResolvedValue({ _id: 'guardian-1' })
    });

    // Independent vector: bytes 00–1f encoded as base64url, then hashed as UTF-8.
    const seed = Buffer.from('000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f', 'hex');
    const expectedToken = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
    const expectedDigest = 'ea866a757e4c38babfa8127cbe9a409d3e1f93a00ff1488ff735fcf917afffd0';
    randomBytes.mockReturnValueOnce(seed);

    await requestGuardianPasswordReset({ email: ' Guardian@Example.com ' });
    await flushBackgroundEmail();

    expect(randomBytes).toHaveBeenCalledWith(32);
    expect(sendPasswordResetEmail).toHaveBeenCalledTimes(1);
    expect(sendPasswordResetEmail).toHaveBeenCalledWith(validEmail, expectedToken);
    const [{ tokenHash, guardianId, expiresAt }] = PasswordResetToken.create.mock.calls[0];
    expect(guardianId).toBe('guardian-1');
    expect(tokenHash).toBe(expectedDigest);
    expect(tokenHash).not.toBe(expectedToken);
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(PasswordResetToken.deleteMany).toHaveBeenCalledWith({
      guardianId: 'guardian-1',
      usedAt: null
    });
  });

  test.each([
    ['existente', true],
    ['inexistente', false]
  ])('responde sin esperar al envío cuando el correo es %s', async (_label, accountExists) => {
    Guardian.findOne.mockReturnValue({
      select: jest.fn().mockResolvedValue(
        accountExists ? { _id: 'guardian-1' } : null
      )
    });
    let finishEmail;
    sendPasswordResetEmail.mockReturnValue(new Promise(resolve => {
      finishEmail = resolve;
    }));

    let requestResolved = false;
    await requestGuardianPasswordReset({ email: validEmail }).then(() => {
      requestResolved = true;
    });
    await flushBackgroundEmail();

    expect(requestResolved).toBe(true);
    expect(sendPasswordResetEmail).toHaveBeenCalledTimes(accountExists ? 1 : 0);
    if (finishEmail) finishEmail();
  });

  test('no consulta la cuenta si el servicio de correo no está configurado', async () => {
    getPasswordResetMailConfig.mockReturnValue(null);

    await expect(requestGuardianPasswordReset({ email: validEmail }))
      .rejects.toMatchObject({ code: 'EMAIL_SERVICE_NOT_CONFIGURED' });
    expect(Guardian.findOne).not.toHaveBeenCalled();
  });

  test('ignora correos inválidos sin consultar la base de datos', async () => {
    await expect(requestGuardianPasswordReset({ email: 'invalid' })).resolves.toBeUndefined();
    expect(Guardian.findOne).not.toHaveBeenCalled();
  });

  test('elimina el token si el correo falla y mantiene una respuesta anti-enumeración', async () => {
    const logError = jest.spyOn(console, 'error').mockImplementation(() => {});
    Guardian.findOne.mockReturnValue({
      select: jest.fn().mockResolvedValue({ _id: 'guardian-1' })
    });
    sendPasswordResetEmail.mockRejectedValue(Object.assign(new Error('Gmail send failed'), {
      code: 'ECONNECTION'
    }));

    await expect(requestGuardianPasswordReset({ email: validEmail })).resolves.toBeUndefined();
    await flushBackgroundEmail();
    expect(PasswordResetToken.deleteOne).toHaveBeenCalledWith(expect.objectContaining({
      tokenHash: expect.any(String),
      usedAt: null
    }));
    expect(logError).toHaveBeenCalledWith('PASSWORD_RESET_EMAIL_DELIVERY_FAILED', {
      code: 'ECONNECTION'
    });
    logError.mockRestore();
  });
});

describe('resetGuardianPassword', () => {
  test('actualiza la contraseña, aumenta la versión de sesión e invalida otros tokens', async () => {
    const session = {
      withTransaction: jest.fn(async callback => callback()),
      endSession: jest.fn().mockResolvedValue(undefined)
    };
    mongoose.startSession.mockResolvedValue(session);
    PasswordResetToken.findOneAndUpdate.mockResolvedValue({
      guardianId: 'guardian-1'
    });

    await resetGuardianPassword({
      token: 't'.repeat(43),
      password: validPassword,
      confirmationPassword: validPassword
    });

    expect(PasswordResetToken.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        tokenHash: expect.any(String),
        usedAt: null,
        expiresAt: { $gt: expect.any(Date) }
      }),
      expect.objectContaining({ $set: { usedAt: expect.any(Date) } }),
      expect.objectContaining({ new: true, session })
    );
    expect(Guardian.updateOne).toHaveBeenCalledWith(
      { _id: 'guardian-1' },
      { $set: { passwordHash: 'hash-de-prueba' }, $inc: { authVersion: 1 } },
      { session }
    );
    expect(PasswordResetToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        guardianId: 'guardian-1',
        usedAt: null
      }),
      expect.objectContaining({ $set: { usedAt: expect.any(Date) } }),
      { session }
    );
    expect(session.endSession).toHaveBeenCalledTimes(1);
  });

  test('rechaza un token vencido o usado sin cambiar la contraseña', async () => {
    const session = {
      withTransaction: jest.fn(async callback => callback()),
      endSession: jest.fn().mockResolvedValue(undefined)
    };
    mongoose.startSession.mockResolvedValue(session);
    PasswordResetToken.findOneAndUpdate.mockResolvedValue(null);

    await expect(resetGuardianPassword({
      token: 't'.repeat(43),
      password: validPassword,
      confirmationPassword: validPassword
    })).rejects.toMatchObject({ code: 'INVALID_OR_EXPIRED_RESET_TOKEN' });

    expect(Guardian.updateOne).not.toHaveBeenCalled();
    expect(session.endSession).toHaveBeenCalledTimes(1);
  });

  test('rechaza un registro huérfano sin reemplazar contraseña alguna', async () => {
    const session = {
      withTransaction: jest.fn(async callback => callback()),
      endSession: jest.fn().mockResolvedValue(undefined)
    };
    mongoose.startSession.mockResolvedValue(session);
    PasswordResetToken.findOneAndUpdate.mockResolvedValue({
      guardianId: 'guardian-deleted'
    });
    Guardian.updateOne.mockResolvedValue({ matchedCount: 0 });

    await expect(resetGuardianPassword({
      token: 't'.repeat(43),
      password: validPassword,
      confirmationPassword: validPassword
    })).rejects.toMatchObject({ code: 'INVALID_OR_EXPIRED_RESET_TOKEN' });
    expect(PasswordResetToken.updateMany).not.toHaveBeenCalled();
    expect(session.endSession).toHaveBeenCalledTimes(1);
  });

  test('rechaza una contraseña inválida antes de iniciar la transacción', async () => {
    await expect(resetGuardianPassword({
      token: 'token-corto',
      password: 'débil',
      confirmationPassword: 'otra'
    })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(mongoose.startSession).not.toHaveBeenCalled();
    expect(hashPassword).not.toHaveBeenCalled();
  });
});
