const { createHash } = require('node:crypto');
const mongoose = require('mongoose');
const { CHILD_AVATAR_IDS } = require('./child-profile.constants');

const ACCESSORY_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
const ACCESSORY_ORDER = new Map([
  ['hoja', 0],
  ['estrella', 1],
  ['escudo', 2]
]);
const CHILD_AVATAR_ID_SET = new Set(CHILD_AVATAR_IDS);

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
  if (!db) throw createServiceError('SHOP_SERVICE_UNAVAILABLE');

  return {
    catalog: db.collection('accessory_catalog'),
    progress: db.collection('child_progress'),
    redemptions: db.collection('shop_redemptions')
  };
}

function normalizeRequest(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw createServiceError('INVALID_INPUT');
  }
  const fields = Object.keys(input);
  if (
    fields.length !== 3 ||
    !Object.hasOwn(input, 'accessoryId') ||
    !Object.hasOwn(input, 'requestId') ||
    !Object.hasOwn(input, 'expectedPriceGems') ||
    typeof input.accessoryId !== 'string' ||
    !ACCESSORY_ID_PATTERN.test(input.accessoryId) ||
    typeof input.requestId !== 'string' ||
    !REQUEST_ID_PATTERN.test(input.requestId) ||
    !Number.isSafeInteger(input.expectedPriceGems) ||
    input.expectedPriceGems < 0
  ) {
    throw createServiceError('INVALID_INPUT');
  }

  const request = {
    accessoryId: input.accessoryId,
    requestId: input.requestId,
    expectedPriceGems: input.expectedPriceGems
  };
  const requestFingerprint = createHash('sha256')
    .update(JSON.stringify({
      accessoryId: request.accessoryId,
      expectedPriceGems: request.expectedPriceGems
    }))
    .digest('hex');
  return { ...request, requestFingerprint };
}

function normalizeRequestId(requestId) {
  if (typeof requestId !== 'string' || !REQUEST_ID_PATTERN.test(requestId)) {
    throw createServiceError('INVALID_INPUT');
  }
  return requestId;
}

function validateCatalogItem(item) {
  if (
    !item ||
    typeof item._id !== 'string' ||
    !ACCESSORY_ID_PATTERN.test(item._id) ||
    typeof item.name !== 'string' ||
    !item.name.trim() ||
    !Number.isSafeInteger(item.priceGems) ||
    item.priceGems < 0 ||
    typeof item.available !== 'boolean' ||
    !Array.isArray(item.compatibleAvatarIds) ||
    !item.compatibleAvatarIds.every(
      id => typeof id === 'string' && CHILD_AVATAR_ID_SET.has(id)
    )
  ) {
    throw createServiceError('ACCESSORY_CATALOG_UNAVAILABLE');
  }

  return {
    id: item._id,
    name: item.name.trim(),
    priceGems: item.priceGems,
    available: item.available
  };
}

function getProgressState(childProgress) {
  const gems = childProgress?.gems ?? 0;
  const ownedAccessoryIds = childProgress?.ownedAccessoryIds ?? [];
  if (
    !Number.isSafeInteger(gems) ||
    gems < 0 ||
    !Array.isArray(ownedAccessoryIds) ||
    !ownedAccessoryIds.every(id => typeof id === 'string')
  ) {
    throw createServiceError('SHOP_SERVICE_UNAVAILABLE');
  }

  return { gems, ownedAccessoryIds };
}

function replayReceipt(receipt, requestFingerprint) {
  if (
    receipt.requestFingerprint !== requestFingerprint ||
    receipt.request?.accessoryId !== receipt.accessoryId
  ) {
    throw createServiceError('REQUEST_ID_CONFLICT');
  }
  if (receipt.httpStatus !== 201 || !receipt.result) {
    throw createServiceError('SHOP_SERVICE_UNAVAILABLE');
  }
  return receipt.result;
}

function sortCatalogItems(items) {
  return items.sort((left, right) => (
    (ACCESSORY_ORDER.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
      (ACCESSORY_ORDER.get(right.id) ?? Number.MAX_SAFE_INTEGER) ||
    left.id.localeCompare(right.id)
  ));
}

async function getChildShop(profileId) {
  const profileObjectId = getProfileObjectId(profileId);
  const { catalog, progress } = getCollections();
  const catalogItems = await catalog.find({ shopVisible: { $ne: false } }, {
    projection: { _id: 1, name: 1, priceGems: 1, available: 1, compatibleAvatarIds: 1 }
  }).toArray();
  if (!catalogItems.length) {
    throw createServiceError('ACCESSORY_CATALOG_UNAVAILABLE');
  }

  const childProgress = await progress.findOne(
    { _id: profileObjectId },
    { projection: { gems: 1, ownedAccessoryIds: 1 } }
  );
  const { gems, ownedAccessoryIds } = getProgressState(childProgress);
  const owned = new Set(ownedAccessoryIds);
  const accessories = sortCatalogItems(catalogItems.map(validateCatalogItem))
    .map(item => ({
      ...item,
      owned: owned.has(item.id)
    }));

  return { gems, accessories };
}

async function getReceipt(redemptions, key, requestFingerprint) {
  const receipt = await redemptions.findOne(key);
  return receipt ? replayReceipt(receipt, requestFingerprint) : null;
}

async function getChildRedemptionReceipt(profileId, requestId) {
  const profileObjectId = getProfileObjectId(profileId);
  const normalizedRequestId = normalizeRequestId(requestId);
  const { redemptions } = getCollections();
  const receipt = await redemptions.findOne({
    profileId: profileObjectId,
    requestId: normalizedRequestId
  });
  if (!receipt) return null;
  if (!/^[a-f0-9]{64}$/.test(receipt.requestFingerprint ?? '')) {
    throw createServiceError('SHOP_SERVICE_UNAVAILABLE');
  }
  return replayReceipt(receipt, receipt.requestFingerprint);
}

async function runRedemptionTransaction(
  profileObjectId,
  redemptions,
  catalog,
  progress,
  key,
  accessoryId,
  expectedPriceGems,
  requestFingerprint
) {
  return mongoose.connection.transaction(async session => {
    const previous = await redemptions.findOne(key, { session });
    if (previous) return replayReceipt(previous, requestFingerprint);

    const catalogDocument = await catalog.findOne(
      { _id: accessoryId },
      { session }
    );
    if (!catalogDocument) throw createServiceError('ACCESSORY_NOT_FOUND');
    const accessory = validateCatalogItem(catalogDocument);
    if (!accessory.available || catalogDocument.shopVisible === false) {
      throw createServiceError('ACCESSORY_UNAVAILABLE');
    }
    if (accessory.priceGems !== expectedPriceGems) {
      throw createServiceError('PRICE_CHANGED');
    }

    let childProgress = await progress.findOne(
      { _id: profileObjectId },
      { session }
    );
    if (!childProgress && accessory.priceGems > 0) {
      throw createServiceError('INSUFFICIENT_GEMS');
    }
    if (!childProgress) {
      const now = new Date();
      await progress.updateOne(
        { _id: profileObjectId },
        {
          $setOnInsert: {
            xp: 0,
            gems: 0,
            completedLevelIds: [],
            ownedAccessoryIds: [],
            revision: 0,
            createdAt: now,
            updatedAt: now
          }
        },
        { upsert: true, session }
      );
      childProgress = await progress.findOne(
        { _id: profileObjectId },
        { session }
      );
    }

    let state = getProgressState(childProgress);
    if (state.ownedAccessoryIds.includes(accessory.id)) {
      throw createServiceError('ACCESSORY_ALREADY_OWNED');
    }
    if (state.gems < accessory.priceGems) {
      throw createServiceError('INSUFFICIENT_GEMS');
    }
    if (childProgress.gems === undefined || childProgress.gems === null) {
      await progress.updateOne(
        {
          _id: profileObjectId,
          $or: [{ gems: { $exists: false } }, { gems: null }]
        },
        { $set: { gems: 0 } },
        { session }
      );
    }

    const now = new Date();
    const debit = await progress.updateOne(
      {
        _id: profileObjectId,
        gems: { $gte: accessory.priceGems },
        ownedAccessoryIds: { $ne: accessory.id }
      },
      {
        $inc: { gems: -accessory.priceGems, revision: 1 },
        $addToSet: { ownedAccessoryIds: accessory.id },
        $set: { updatedAt: now }
      },
      { session }
    );
    if (debit.matchedCount !== 1) {
      childProgress = await progress.findOne(
        { _id: profileObjectId },
        { session }
      );
      state = getProgressState(childProgress);
      if (state.ownedAccessoryIds.includes(accessory.id)) {
        throw createServiceError('ACCESSORY_ALREADY_OWNED');
      }
      if (state.gems < accessory.priceGems) {
        throw createServiceError('INSUFFICIENT_GEMS');
      }
      throw createServiceError('SHOP_SERVICE_UNAVAILABLE');
    }

    childProgress = await progress.findOne(
      { _id: profileObjectId },
      { session }
    );
    state = getProgressState(childProgress);
    const result = {
      accessoryId: accessory.id,
      chargedGems: accessory.priceGems,
      gems: state.gems,
      ownedAccessoryIds: state.ownedAccessoryIds
    };
    await redemptions.insertOne({
      ...key,
      accessoryId: accessory.id,
      request: { accessoryId: accessory.id, expectedPriceGems },
      requestFingerprint,
      chargedGems: accessory.priceGems,
      httpStatus: 201,
      result,
      createdAt: now,
      updatedAt: now
    }, { session });
    return result;
  });
}

function hasErrorLabel(error, label) {
  return typeof error?.hasErrorLabel === 'function' && error.hasErrorLabel(label);
}

async function redeemChildAccessory(profileId, input) {
  const profileObjectId = getProfileObjectId(profileId);
  const request = normalizeRequest(input);
  const { catalog, progress, redemptions } = getCollections();
  const key = {
    profileId: profileObjectId,
    requestId: request.requestId
  };
  const previous = await getReceipt(
    redemptions,
    key,
    request.requestFingerprint
  );
  if (previous) return previous;

  try {
    try {
      return await runRedemptionTransaction(
        profileObjectId,
        redemptions,
        catalog,
        progress,
        key,
        request.accessoryId,
        request.expectedPriceGems,
        request.requestFingerprint
      );
    } catch (error) {
      if (error.code !== 11000) throw error;
      return await runRedemptionTransaction(
        profileObjectId,
        redemptions,
        catalog,
        progress,
        key,
        request.accessoryId,
        request.expectedPriceGems,
        request.requestFingerprint
      );
    }
  } catch (error) {
    if (
      error.code === 11000 ||
      hasErrorLabel(error, 'UnknownTransactionCommitResult')
    ) {
      const committed = await getReceipt(
        redemptions,
        key,
        request.requestFingerprint
      );
      if (committed) return committed;
    }
    throw error;
  }
}

module.exports = {
  getChildShop,
  redeemChildAccessory,
  getChildRedemptionReceipt
};
