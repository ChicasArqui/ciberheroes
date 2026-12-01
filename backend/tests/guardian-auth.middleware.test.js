jest.mock('../src/modules/auth/guardian.model', () => ({
  findById: jest.fn()
}));

const Guardian = require('../src/modules/auth/guardian.model');
const { requireGuardianSession } = require('../src/modules/auth/guardian-auth.middleware');

function createResponse() {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis()
  };
}

beforeEach(() => jest.clearAllMocks());

test('requiere una sesión de Guardián', () => {
  const res = createResponse();
  const next = jest.fn();

  requireGuardianSession({ session: {} }, res, next);

  expect(res.status).toHaveBeenCalledWith(401);
  expect(next).not.toHaveBeenCalled();
  expect(Guardian.findById).not.toHaveBeenCalled();
});

test('rechaza una cookie con un rol infantil además del Guardián', () => {
  const res = createResponse();
  const next = jest.fn();

  requireGuardianSession({
    session: {
      guardianId: 'guardian-1',
      sessionRole: 'child',
      childProfileId: 'child-1'
    }
  }, res, next);

  expect(res.status).toHaveBeenCalledWith(401);
  expect(next).not.toHaveBeenCalled();
  expect(Guardian.findById).not.toHaveBeenCalled();
});

test('rechaza sesiones cuya versión quedó obsoleta al restablecer la contraseña', async () => {
  const select = jest.fn().mockResolvedValue({ authVersion: 2 });
  Guardian.findById.mockReturnValue({ select });
  const res = createResponse();
  const next = jest.fn();

  await requireGuardianSession({
    session: { guardianId: 'guardian-1', authVersion: 1 }
  }, res, next);

  expect(select).toHaveBeenCalledWith('+authVersion');
  expect(res.status).toHaveBeenCalledWith(401);
  expect(next).not.toHaveBeenCalled();
});

test('rechaza sesiones con una cuenta eliminada y acepta sesiones antiguas de versión inicial', async () => {
  Guardian.findById.mockReturnValue({
    select: jest.fn().mockResolvedValue(null)
  });
  const res = createResponse();
  const next = jest.fn();
  await requireGuardianSession({
    session: { guardianId: 'guardian-1' }
  }, res, next);
  expect(res.status).toHaveBeenCalledWith(401);

  Guardian.findById.mockReturnValue({
    select: jest.fn().mockResolvedValue({ authVersion: 0 })
  });
  await requireGuardianSession({
    session: { guardianId: 'guardian-1' }
  }, createResponse(), next);
  expect(next).toHaveBeenCalledWith();
});

test('permite una sesión vigente y pasa errores de base de datos a Express', async () => {
  const next = jest.fn();
  Guardian.findById.mockReturnValue({
    select: jest.fn().mockResolvedValue({ authVersion: 1 })
  });
  await requireGuardianSession({
    session: { guardianId: 'guardian-1', authVersion: 1 }
  }, createResponse(), next);
  expect(next).toHaveBeenCalledWith();

  const failure = new Error('database unavailable');
  Guardian.findById.mockReturnValue({
    select: jest.fn().mockRejectedValue(failure)
  });
  await requireGuardianSession({
    session: { guardianId: 'guardian-1', authVersion: 1 }
  }, createResponse(), next);
  expect(next).toHaveBeenLastCalledWith(failure);
});
