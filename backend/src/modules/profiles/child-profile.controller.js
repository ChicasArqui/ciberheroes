
const {
  listChildProfiles,
  createChildProfile,
  updateChildProfile,
  getChildPersonalization,
  updateChildPersonalization,
  resetChildProfilePin,
  deleteChildProfile
} = require('./child-profile.service');
const {
  getOwnedChildAccessories
} = require('./child-accessory.service');
const {
  getChildShop,
  redeemChildAccessory,
  getChildRedemptionReceipt
} = require('./child-shop.service');

function getRateLimiter(req) {
  const rateLimiter = req.rateLimiter;
  if (!rateLimiter) {
    const error = new Error('PROFILE_RATE_LIMIT_UNAVAILABLE');
    error.code = 'PROFILE_RATE_LIMIT_UNAVAILABLE';
    throw error;
  }
  return rateLimiter;
}

async function listChildProfilesController(req, res) {
  try {
    const profiles = await listChildProfiles(req.session.guardianId);

    return res.status(200).json({ profiles });
  } catch {
    return res.status(500).json({
      error: 'INTERNAL_SERVER_ERROR'
    });
  }
}

async function createChildProfileController(req, res) {
  try {
    const profile = await createChildProfile(
      req.session.guardianId,
      req.body,
      getRateLimiter(req)
    );

    return res.status(201).json({ profile });
  } catch (error) {
    const statusByCode = {
      FAMILY_NOT_FOUND: 404,
      INVALID_NICKNAME: 400,
      INVALID_AVATAR: 400,
      INVALID_TEMPORARY_PIN: 400,
      TEMPORARY_PIN_MISMATCH: 400,
      NICKNAME_ALREADY_EXISTS: 409,
      PROFILE_NOT_FOUND: 404,
      TOO_MANY_REQUESTS: 429,
      PROFILE_RATE_LIMIT_UNAVAILABLE: 503,
      PROFILE_STORAGE_UNAVAILABLE: 503
    };

    if (error.code === 'TOO_MANY_REQUESTS') {
      res.set('Retry-After', String(error.retryAfter));
    }

    return res.status(statusByCode[error.code] || 500).json({
      error: statusByCode[error.code]
        ? error.code
        : 'INTERNAL_SERVER_ERROR'
    });
  }
}

async function updateChildProfileController(req, res) {
  try {
    const profile = await updateChildProfile(
      req.session.guardianId,
      req.params.profileId,
      req.body
    );

    return res.status(200).json({ profile });
  } catch (error) {
    const statusByCode = {
      FAMILY_NOT_FOUND: 404,
      PROFILE_NOT_FOUND: 404,
      INVALID_PROFILE_ID: 400,
      INVALID_INPUT: 400,
      INVALID_NICKNAME: 400,
      INVALID_AVATAR: 400,
      NO_PROFILE_CHANGES: 400,
      NICKNAME_ALREADY_EXISTS: 409,
      ACCESSORY_NOT_OWNED: 409,
      INCOMPATIBLE_ACCESSORY: 409,
      ACCESSORY_CATALOG_UNAVAILABLE: 503,
      PROFILE_UPDATE_CONFLICT: 409,
    };

    return res.status(statusByCode[error.code] || 500).json({
      error: statusByCode[error.code]
        ? error.code
        : 'INTERNAL_SERVER_ERROR'
    });
  }
}

async function getChildPersonalizationController(req, res) {
  try {
    const profile = await getChildPersonalization(req.session.childProfileId);
    return res.status(200).json({ profile });
  } catch (error) {
    const statusByCode = {
      INVALID_PROFILE_ID: 401,
      PROFILE_NOT_FOUND: 401
    };
    if (statusByCode[error.code]) {
      return res.status(statusByCode[error.code]).json({
        error: 'CHILD_AUTHENTICATION_REQUIRED'
      });
    }
    return res.status(500).json({ error: 'INTERNAL_SERVER_ERROR' });
  }
}

async function getChildAccessoriesController(req, res) {
  try {
    const accessories = await getOwnedChildAccessories(req.session.childProfileId);
    return res.status(200).json({ accessories });
  } catch (error) {
    const statusByCode = {
      INVALID_PROFILE_ID: 401,
      ACCESSORY_CATALOG_UNAVAILABLE: 503
    };
    if (statusByCode[error.code]) {
      return res.status(statusByCode[error.code]).json({
        error: error.code === 'INVALID_PROFILE_ID'
          ? 'CHILD_AUTHENTICATION_REQUIRED'
          : error.code
      });
    }
    return res.status(500).json({ error: 'INTERNAL_SERVER_ERROR' });
  }
}

async function getChildShopController(req, res) {
  try {
    const shop = await getChildShop(req.session.childProfileId);
    return res.status(200).json(shop);
  } catch (error) {
    const statusByCode = {
      INVALID_PROFILE_ID: 401,
      ACCESSORY_CATALOG_UNAVAILABLE: 503,
      SHOP_SERVICE_UNAVAILABLE: 503
    };
    return res.status(statusByCode[error.code] || 500).json({
      error: statusByCode[error.code]
        ? error.code === 'INVALID_PROFILE_ID'
          ? 'CHILD_AUTHENTICATION_REQUIRED'
          : error.code
        : 'INTERNAL_SERVER_ERROR'
    });
  }
}

async function redeemChildAccessoryController(req, res) {
  try {
    const result = await redeemChildAccessory(
      req.session.childProfileId,
      req.body
    );
    return res.status(201).json(result);
  } catch (error) {
    const statusByCode = {
      INVALID_INPUT: 400,
      INVALID_PROFILE_ID: 401,
      ACCESSORY_NOT_FOUND: 404,
      ACCESSORY_UNAVAILABLE: 409,
      PRICE_CHANGED: 409,
      INSUFFICIENT_GEMS: 409,
      ACCESSORY_ALREADY_OWNED: 409,
      REQUEST_ID_CONFLICT: 409,
      ACCESSORY_CATALOG_UNAVAILABLE: 503,
      SHOP_SERVICE_UNAVAILABLE: 503
    };
    return res.status(statusByCode[error.code] || 500).json({
      error: statusByCode[error.code]
        ? error.code === 'INVALID_PROFILE_ID'
          ? 'CHILD_AUTHENTICATION_REQUIRED'
          : error.code
        : 'INTERNAL_SERVER_ERROR'
    });
  }
}

async function getChildRedemptionReceiptController(req, res) {
  try {
    const receipt = await getChildRedemptionReceipt(
      req.session.childProfileId,
      req.params.requestId
    );
    if (!receipt) {
      return res.status(404).json({ error: 'REDEMPTION_NOT_FOUND' });
    }
    return res.status(200).json(receipt);
  } catch (error) {
    const statusByCode = {
      INVALID_INPUT: 400,
      INVALID_PROFILE_ID: 401,
      REQUEST_ID_CONFLICT: 409,
      SHOP_SERVICE_UNAVAILABLE: 503
    };
    return res.status(statusByCode[error.code] || 500).json({
      error: statusByCode[error.code]
        ? error.code === 'INVALID_PROFILE_ID'
          ? 'CHILD_AUTHENTICATION_REQUIRED'
          : error.code
        : 'INTERNAL_SERVER_ERROR'
    });
  }
}

async function updateChildPersonalizationController(req, res) {
  try {
    const profile = await updateChildPersonalization(
      req.session.childProfileId,
      req.body
    );
    return res.status(200).json({ profile });
  } catch (error) {
    const statusByCode = {
      INVALID_INPUT: 400,
      NICKNAME_ALREADY_EXISTS: 409,
      ACCESSORY_NOT_OWNED: 409,
      INCOMPATIBLE_ACCESSORY: 409,
      PROFILE_UPDATE_CONFLICT: 409,
      ACCESSORY_CATALOG_UNAVAILABLE: 503,
      INVALID_PROFILE_ID: 401,
      PROFILE_NOT_FOUND: 401
    };
    if (statusByCode[error.code]) {
      return res.status(statusByCode[error.code]).json({
        error: error.code === 'INVALID_PROFILE_ID' || error.code === 'PROFILE_NOT_FOUND'
          ? 'CHILD_AUTHENTICATION_REQUIRED'
          : error.code
      });
    }
    return res.status(500).json({ error: 'INTERNAL_SERVER_ERROR' });
  }
}

async function resetChildProfilePinController(req, res) {
  try {
    const profile = await resetChildProfilePin(
      req.session.guardianId,
      req.params.profileId,
      req.body,
      getRateLimiter(req)
    );

    return res.status(200).json({ profile });
  } catch (error) {
    const statusByCode = {
      FAMILY_NOT_FOUND: 404,
      PROFILE_NOT_FOUND: 404,
      INVALID_PROFILE_ID: 400,
      INVALID_TEMPORARY_PIN: 400,
      TEMPORARY_PIN_MISMATCH: 400,
      PROFILE_UPDATE_CONFLICT: 409,
      TOO_MANY_REQUESTS: 429,
      PROFILE_RATE_LIMIT_UNAVAILABLE: 503,
      PROFILE_STORAGE_UNAVAILABLE: 503
    };

    if (error.code === 'TOO_MANY_REQUESTS') {
      res.set('Retry-After', String(error.retryAfter));
    }

    return res.status(statusByCode[error.code] || 500).json({
      error: statusByCode[error.code] ? error.code : 'INTERNAL_SERVER_ERROR'
    });
  }
}

async function deleteChildProfileController(req, res) {
  try {
    await deleteChildProfile(req.session.guardianId, req.params.profileId);
    return res.status(200).json({ message: 'PROFILE_DEACTIVATED' });
  } catch (error) {
    const statusByCode = { FAMILY_NOT_FOUND: 404, PROFILE_NOT_FOUND: 404, INVALID_PROFILE_ID: 400 };
    return res.status(statusByCode[error.code] || 500).json({
      error: statusByCode[error.code] ? error.code : 'INTERNAL_SERVER_ERROR'
    });
  }
}

module.exports = {
  listChildProfilesController,
  createChildProfileController,
  updateChildProfileController,
  getChildPersonalizationController,
  getChildAccessoriesController,
  getChildShopController,
  redeemChildAccessoryController,
  getChildRedemptionReceiptController,
  updateChildPersonalizationController,
  resetChildProfilePinController,
  deleteChildProfileController
};
