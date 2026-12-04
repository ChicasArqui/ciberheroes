const mongoose = require('mongoose');

function createServiceError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function getProfileObjectId(profileId) {
  if (!mongoose.isValidObjectId(profileId)) {
    throw createServiceError('INVALID_PROFILE_ID');
  }
  return new mongoose.Types.ObjectId(String(profileId));
}

function getCollections() {
  const db = mongoose.connection.db;
  if (!db) throw createServiceError('ACCESSORY_CATALOG_UNAVAILABLE');

  return {
    catalog: db.collection('accessory_catalog'),
    progress: db.collection('child_progress')
  };
}

function validateCatalogItem(item) {
  if (
    !item ||
    !Array.isArray(item.compatibleAvatarIds) ||
    !item.compatibleAvatarIds.every(id => typeof id === 'string')
  ) {
    throw createServiceError('ACCESSORY_CATALOG_UNAVAILABLE');
  }

  const id = String(item._id);
  return {
    id,
    name: typeof item.name === 'string' && item.name.trim()
      ? item.name.trim()
      : id,
    compatibleAvatarIds: item.compatibleAvatarIds
  };
}

async function ensureCatalogAvailable(catalog) {
  const item = await catalog.findOne({}, { projection: { _id: 1 } });
  if (!item) throw createServiceError('ACCESSORY_CATALOG_UNAVAILABLE');
}

async function getOwnedAccessoryIds(progress, profileObjectId) {
  const childProgress = await progress.findOne(
    { _id: profileObjectId },
    { projection: { ownedAccessoryIds: 1 } }
  );
  const accessoryIds = childProgress?.ownedAccessoryIds;
  if (accessoryIds === undefined) return [];
  if (!Array.isArray(accessoryIds) || !accessoryIds.every(id => typeof id === 'string')) {
    throw createServiceError('ACCESSORY_CATALOG_UNAVAILABLE');
  }
  return accessoryIds;
}

async function getOwnedChildAccessories(profileId) {
  const profileObjectId = getProfileObjectId(profileId);
  const { catalog, progress } = getCollections();
  await ensureCatalogAvailable(catalog);

  const ownedAccessoryIds = await getOwnedAccessoryIds(progress, profileObjectId);
  if (ownedAccessoryIds.length === 0) return [];

  const items = await catalog.find(
    { _id: { $in: ownedAccessoryIds } },
    { projection: { _id: 1, name: 1, compatibleAvatarIds: 1 } }
  ).toArray();

  return items.map(validateCatalogItem);
}

async function validateAccessoryForAvatar(profileId, accessoryId, avatarId) {
  const profileObjectId = getProfileObjectId(profileId);
  const { catalog, progress } = getCollections();
  await ensureCatalogAvailable(catalog);

  const item = await catalog.findOne(
    { _id: accessoryId },
    { projection: { _id: 1, name: 1, compatibleAvatarIds: 1 } }
  );
  if (!item || typeof item._id !== 'string') {
    throw createServiceError('INVALID_INPUT');
  }

  const ownedAccessoryIds = await getOwnedAccessoryIds(progress, profileObjectId);
  if (!ownedAccessoryIds.includes(accessoryId)) {
    throw createServiceError('ACCESSORY_NOT_OWNED');
  }

  const accessory = validateCatalogItem(item);
  if (!accessory.compatibleAvatarIds.includes(avatarId)) {
    throw createServiceError('INCOMPATIBLE_ACCESSORY');
  }
}

module.exports = {
  getOwnedChildAccessories,
  validateAccessoryForAvatar
};
