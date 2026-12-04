const mongoose = require('mongoose');
const ChildProfile = require('../src/modules/profiles/child-profile.model');
const {
  CHILD_AVATAR_IDS
} = require('../src/modules/profiles/child-profile.constants');

describe('ChildProfile model - avatar validation', () => {
  const createProfile = (avatarId) => new ChildProfile({
    familyId: new mongoose.Types.ObjectId(),
    nickname: 'Pipo',
    nicknameNormalized: 'pipo',
    avatarId,
    pinHash: 'test-hash'
  });

  test('inicializa estado activo y versiones de perfil y PIN', () => {
    const profile = createProfile('zorro');

    expect(profile.temporaryPinExpiresAt).toBeNull();
    expect(profile.scale).toBe(1);
    expect(profile.equippedAccessoryId).toBeNull();
    expect(profile.active).toBe(true);
    expect(profile.pinVersion).toBe(1);
    expect(profile.authVersion).toBe(0);
    expect(profile.profileVersion).toBe(0);
  });

  test('valida exclusivamente las escalas admitidas para el héroe', async () => {
    for (const scale of [0.8, 1, 1.2]) {
      const profile = createProfile('zorro');
      profile.scale = scale;
      await expect(profile.validate()).resolves.toBeUndefined();
    }

    const invalidProfile = createProfile('zorro');
    invalidProfile.scale = 1.1;
    await expect(invalidProfile.validate()).rejects.toMatchObject({
      errors: {
        scale: expect.objectContaining({ kind: 'enum' })
      }
    });
  });

  test('define índice único parcial para apodos normalizados de perfiles activos', () => {
    const index = ChildProfile.schema.indexes().find(([, options]) => (
      options.name === 'uniq_active_family_nickname_normalized'
    ));

    expect(index).toEqual([
      { familyId: 1, nicknameNormalized: 1 },
      expect.objectContaining({
        unique: true,
        partialFilterExpression: { active: true }
      })
    ]);
    expect(ChildProfile.schema.path('nicknameNormalized').options.select).toBe(false);
    expect(ChildProfile.schema.path('temporaryPinFingerprint')).toBeUndefined();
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
