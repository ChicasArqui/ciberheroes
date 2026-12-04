jest.mock('mongoose', () => ({
  isValidObjectId: jest.fn(() => true),
  Types: {
    ObjectId: class TestObjectId {
      constructor(value) {
        this.value = value;
      }

      toString() {
        return this.value;
      }
    }
  },
  connection: { db: null }
}));

const mongoose = require('mongoose');
const {
  getOwnedChildAccessories,
  validateAccessoryForAvatar
} = require('../src/modules/profiles/child-accessory.service');

const PROFILE_ID = '507f1f77bcf86cd799439011';

function setupDatabase() {
  const catalog = {
    findOne: jest.fn(),
    find: jest.fn()
  };
  const progress = { findOne: jest.fn() };
  mongoose.connection.db = {
    collection: jest.fn(name => (
      name === 'accessory_catalog' ? catalog : progress
    ))
  };
  return { catalog, progress };
}

describe('servicio de accesorios infantiles', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mongoose.connection.db = null;
  });

  test('informa que el catálogo no está disponible sin crear datos ficticios', async () => {
    const { catalog } = setupDatabase();
    catalog.findOne.mockResolvedValue(null);

    await expect(getOwnedChildAccessories(PROFILE_ID))
      .rejects.toMatchObject({ code: 'ACCESSORY_CATALOG_UNAVAILABLE' });
  });

  test('devuelve una lista vacía si el perfil todavía no adquirió accesorios', async () => {
    const { catalog, progress } = setupDatabase();
    catalog.findOne.mockResolvedValue({ _id: 'hoja' });
    progress.findOne.mockResolvedValue(null);

    await expect(getOwnedChildAccessories(PROFILE_ID)).resolves.toEqual([]);
    expect(progress.findOne.mock.calls[0][0]._id.toString()).toBe(PROFILE_ID);
    expect(catalog.find).not.toHaveBeenCalled();
  });

  test('expone únicamente elementos del catálogo presentes en el inventario del perfil', async () => {
    const { catalog, progress } = setupDatabase();
    catalog.findOne.mockResolvedValue({ _id: 'hoja' });
    progress.findOne.mockResolvedValue({
      ownedAccessoryIds: ['hoja']
    });
    catalog.find.mockReturnValue({
      toArray: jest.fn().mockResolvedValue([{
        _id: 'hoja',
        name: 'Hoja',
        compatibleAvatarIds: ['buho']
      }])
    });

    await expect(getOwnedChildAccessories(PROFILE_ID)).resolves.toEqual([{
      id: 'hoja',
      name: 'Hoja',
      compatibleAvatarIds: ['buho']
    }]);
    expect(catalog.find).toHaveBeenCalledWith(
      { _id: { $in: ['hoja'] } },
      { projection: { _id: 1, name: 1, compatibleAvatarIds: 1 } }
    );
  });

  test('rechaza equipar un accesorio que no pertenece al perfil', async () => {
    const { catalog, progress } = setupDatabase();
    catalog.findOne.mockResolvedValue({ _id: 'hoja' });
    progress.findOne.mockResolvedValue({ ownedAccessoryIds: [] });

    await expect(validateAccessoryForAvatar(PROFILE_ID, 'hoja', 'buho'))
      .rejects.toMatchObject({ code: 'ACCESSORY_NOT_OWNED' });
    expect(catalog.findOne).toHaveBeenCalledTimes(2);
  });

  test('devuelve INVALID_INPUT si el accesorio indicado no existe', async () => {
    const { catalog, progress } = setupDatabase();
    catalog.findOne
      .mockResolvedValueOnce({ _id: 'hoja' })
      .mockResolvedValueOnce(null);
    progress.findOne.mockResolvedValue({
      ownedAccessoryIds: ['desconocido']
    });

    await expect(validateAccessoryForAvatar(PROFILE_ID, 'desconocido', 'buho'))
      .rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  test('rechaza un accesorio adquirido que no es compatible con el avatar', async () => {
    const { catalog, progress } = setupDatabase();
    catalog.findOne
      .mockResolvedValueOnce({ _id: 'hoja' })
      .mockResolvedValueOnce({
        _id: 'hoja',
        compatibleAvatarIds: ['zorro']
      });
    progress.findOne.mockResolvedValue({
      ownedAccessoryIds: ['hoja']
    });

    await expect(validateAccessoryForAvatar(PROFILE_ID, 'hoja', 'buho'))
      .rejects.toMatchObject({ code: 'INCOMPATIBLE_ACCESSORY' });
  });

  test('acepta un accesorio adquirido y compatible', async () => {
    const { catalog, progress } = setupDatabase();
    catalog.findOne
      .mockResolvedValueOnce({ _id: 'hoja' })
      .mockResolvedValueOnce({
        _id: 'hoja',
        compatibleAvatarIds: ['buho']
      });
    progress.findOne.mockResolvedValue({
      ownedAccessoryIds: ['hoja']
    });

    await expect(validateAccessoryForAvatar(PROFILE_ID, 'hoja', 'buho'))
      .resolves.toBeUndefined();
  });
});
