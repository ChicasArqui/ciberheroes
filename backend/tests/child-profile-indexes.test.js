jest.mock('../src/modules/profiles/child-profile.model', () => ({
  collection: {
    indexes: jest.fn(),
    dropIndex: jest.fn(),
    find: jest.fn(),
    bulkWrite: jest.fn(),
    aggregate: jest.fn()
  },
  createIndexes: jest.fn()
}));

const ChildProfile = require('../src/modules/profiles/child-profile.model');
const {
  ensureChildProfileIndexes
} = require('../src/modules/profiles/child-profile-indexes');

function mockCollectionProfiles(profiles) {
  ChildProfile.collection.find.mockReturnValue({
    async *[Symbol.asyncIterator]() {
      for (const profile of profiles) yield profile;
    }
  });
}

function mockDuplicateQuery(duplicates = []) {
  ChildProfile.collection.aggregate.mockReturnValue({
    toArray: jest.fn().mockResolvedValue(duplicates)
  });
}

describe('índices y migración de perfiles infantiles', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    ChildProfile.collection.indexes.mockResolvedValue([
      { name: '_id_' },
      { name: 'uniq_family_active_temporary_pin' }
    ]);
    ChildProfile.collection.dropIndex.mockResolvedValue({});
    ChildProfile.collection.bulkWrite.mockResolvedValue({});
    ChildProfile.createIndexes.mockResolvedValue([]);
    mockCollectionProfiles([]);
    mockDuplicateQuery();
  });

  test('migra datos heredados y reemplaza el índice de huella por unicidad de apodo', async () => {
    mockCollectionProfiles([{
      _id: 'profile-id',
      nickname: '  LÚNA ',
      authVersion: 4,
      temporaryPinFingerprint: 'legacy-fingerprint'
    }, {
      _id: 'already-migrated',
      nickname: 'Luna',
      nicknameNormalized: 'luna',
      active: true,
      pinVersion: 1,
      authVersion: 0
    }, {
      _id: 'inactive-profile',
      nickname: 'Sol',
      nicknameNormalized: 'sol',
      active: false,
      pinVersion: 3,
      authVersion: 2
    }]);

    await ensureChildProfileIndexes();

    expect(ChildProfile.collection.dropIndex).toHaveBeenCalledWith(
      'uniq_family_active_temporary_pin'
    );
    expect(ChildProfile.collection.bulkWrite).toHaveBeenCalledWith([{
      updateOne: {
        filter: { _id: 'profile-id' },
        update: {
          $set: {
            nicknameNormalized: 'lúna',
            active: true,
            pinVersion: 5
          },
          $unset: { temporaryPinFingerprint: '' }
        }
      }
    }]);
    expect(ChildProfile.createIndexes).toHaveBeenCalledTimes(1);
  });

  test('detiene la inicialización sin renombrar colisiones existentes', async () => {
    mockDuplicateQuery([{ _id: { familyId: 'family-1', nicknameNormalized: 'luna' } }]);

    await expect(ensureChildProfileIndexes()).rejects.toThrow(
      'CHILD_PROFILE_ACTIVE_NICKNAME_COLLISION'
    );

    expect(ChildProfile.createIndexes).not.toHaveBeenCalled();
  });

  test('no falla si la colección todavía no existe', async () => {
    ChildProfile.collection.indexes.mockRejectedValue(
      Object.assign(new Error('namespace missing'), {
        code: 26,
        codeName: 'NamespaceNotFound'
      })
    );

    await expect(ensureChildProfileIndexes()).resolves.toBeUndefined();
    expect(ChildProfile.createIndexes).toHaveBeenCalledTimes(1);
  });
});
