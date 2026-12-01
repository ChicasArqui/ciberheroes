const ChildProfile = require('./child-profile.model');

function normalizeNickname(nickname) {
  return String(nickname || '').trim().toLowerCase();
}

async function getIndexes(collection) {
  try {
    return await collection.indexes();
  } catch (error) {
    if (error.code === 26 || error.codeName === 'NamespaceNotFound') {
      return [];
    }
    throw error;
  }
}

async function ensureChildProfileIndexes() {
  const collection = ChildProfile.collection;
  const existingIndexes = await getIndexes(collection);

  if (existingIndexes.some(index => index.name === 'uniq_family_active_temporary_pin')) {
    await collection.dropIndex('uniq_family_active_temporary_pin');
  }

  const updates = [];
  const cursor = collection.find({}, {
    projection: {
      _id: 1,
      nickname: 1,
      nicknameNormalized: 1,
      active: 1,
      pinVersion: 1,
      authVersion: 1,
      temporaryPinFingerprint: 1
    }
  });

  for await (const profile of cursor) {
    const set = {};
    const unset = {};
    const nicknameNormalized = normalizeNickname(profile.nickname);

    if (profile.nicknameNormalized !== nicknameNormalized) {
      set.nicknameNormalized = nicknameNormalized;
    }
    if (profile.active === undefined) set.active = true;
    if (profile.pinVersion === undefined) {
      set.pinVersion = (profile.authVersion || 0) + 1;
    }
    if (profile.temporaryPinFingerprint !== undefined) {
      unset.temporaryPinFingerprint = '';
    }
    if (Object.keys(set).length || Object.keys(unset).length) {
      updates.push({
        updateOne: {
          filter: { _id: profile._id },
          update: {
            ...(Object.keys(set).length ? { $set: set } : {}),
            ...(Object.keys(unset).length ? { $unset: unset } : {})
          }
        }
      });
    }

    if (updates.length === 500) {
      await collection.bulkWrite(updates);
      updates.length = 0;
    }
  }

  if (updates.length) await collection.bulkWrite(updates);

  const duplicateNicknames = await collection.aggregate([
    { $match: { active: true } },
    {
      $group: {
        _id: {
          familyId: '$familyId',
          nicknameNormalized: '$nicknameNormalized'
        },
        count: { $sum: 1 }
      }
    },
    { $match: { count: { $gt: 1 } } },
    { $limit: 1 }
  ]).toArray();

  if (duplicateNicknames.length > 0) {
    throw new Error('CHILD_PROFILE_ACTIVE_NICKNAME_COLLISION');
  }

  await ChildProfile.createIndexes();
}

module.exports = { ensureChildProfileIndexes };
