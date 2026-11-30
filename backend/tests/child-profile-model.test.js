const mongoose = require('mongoose');
const ChildProfile = require('../src/modules/profiles/child-profile.model');
const {
  CHILD_AVATAR_IDS
} = require('../src/modules/profiles/child-profile.constants');

describe('ChildProfile model - avatar validation', () => {
  const createProfile = (avatarId) => new ChildProfile({
    familyId: new mongoose.Types.ObjectId(),
    nickname: 'Pipo',
    avatarId,
    pinHash: 'test-hash'
  });

  test('inicializa metadatos de caducidad y versión de autenticación', () => {
    const profile = createProfile('zorro');

    expect(profile.temporaryPinExpiresAt).toBeNull();
    expect(profile.authVersion).toBe(0);
    expect(profile.profileVersion).toBe(0);
  });

  test('define índice único parcial por familia para huellas de PIN temporales', () => {
    const index = ChildProfile.schema.indexes().find(([, options]) => (
      options.name === 'uniq_family_active_temporary_pin'
    ));

    expect(index).toEqual([
      { familyId: 1, temporaryPinFingerprint: 1 },
      expect.objectContaining({
        unique: true,
        partialFilterExpression: {
          mustChangePin: true,
          temporaryPinFingerprint: { $type: 'string' }
        }
      })
    ]);
    expect(ChildProfile.schema.path('temporaryPinFingerprint').options.select).toBe(false);
  });

  test.each(CHILD_AVATAR_IDS)(
    'acepta el avatar oficial: %s',
    async (avatarId) => {
      const profile = createProfile(avatarId);

      await expect(profile.validate()).resolves.toBeUndefined();
    }
  );

  test.each(['dragon', 'pipo', 'avatar123'])(
    'rechaza un avatar no permitido: %s',
    async (avatarId) => {
      const profile = createProfile(avatarId);

      await expect(profile.validate()).rejects.toMatchObject({
        errors: {
          avatarId: expect.objectContaining({
            kind: 'enum'
          })
        }
      });
    }
  );
});
