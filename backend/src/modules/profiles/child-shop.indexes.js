const mongoose = require('mongoose');

async function ensureChildShopIndexes() {
  const db = mongoose.connection.db;
  if (!db) throw new Error('SHOP_DATABASE_UNAVAILABLE');

  await db.collection('shop_redemptions').createIndex(
    { profileId: 1, requestId: 1 },
    {
      unique: true,
      name: 'shop_redemptions_profile_request_unique'
    }
  );
}

module.exports = { ensureChildShopIndexes };
