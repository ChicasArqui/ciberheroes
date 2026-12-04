jest.mock('mongoose', () => ({
  isValidObjectId: jest.fn(() => true),
  Types: {
    ObjectId: class TestObjectId {
      constructor(value) {
        this.value = String(value);
      }

      toString() {
        return this.value;
      }
    }
  },
  connection: {
    db: null,
    transaction: jest.fn(async callback => callback({}))
  }
}));

const mongoose = require('mongoose');
const {
  getChildShop,
  redeemChildAccessory,
  getChildRedemptionReceipt
} = require('../src/modules/profiles/child-shop.service');
const {
  ensureChildShopIndexes
} = require('../src/modules/profiles/child-shop.indexes');

const PROFILE_ID = '507f1f77bcf86cd799439011';
const CATALOG = [
  {
    _id: 'escudo',
    name: 'Escudo',
    priceGems: 55,
    available: true,
    compatibleAvatarIds: ['zorro']
  },
  {
    _id: 'estrella',
    name: 'Estrella',
    priceGems: 30,
    available: true,
    compatibleAvatarIds: ['zorro']
  },
  {
    _id: 'hoja',
    name: 'Hoja',
    priceGems: 15,
    available: true,
    compatibleAvatarIds: ['zorro']
  }
];

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function setupDatabase({ catalogItems = CATALOG, childProgress = null } = {}) {
  let progressState = clone(childProgress);
  const receipts = [];
  const catalog = {
    find: jest.fn(filter => ({
      toArray: jest.fn().mockResolvedValue(clone(catalogItems.filter(item => (
        filter.shopVisible?.$ne !== false || item.shopVisible !== false
      ))))
    })),
    findOne: jest.fn(async ({ _id }) => (
      clone(catalogItems.find(item => item._id === _id) ?? null)
    ))
  };
  const progress = {
    findOne: jest.fn(async () => clone(progressState)),
    updateOne: jest.fn(async (filter, update) => {
      if (update.$setOnInsert) {
        if (!progressState) {
          progressState = {
            ...clone(update.$setOnInsert),
            _id: filter._id.toString()
          };
        }
        return { matchedCount: 1 };
      }

      if (update.$set?.gems === 0) {
        if (progressState && progressState.gems === undefined) {
          progressState.gems = 0;
        }
        return { matchedCount: progressState ? 1 : 0 };
      }

      if (update.$inc) {
        const owned = progressState?.ownedAccessoryIds ?? [];
        const itemId = filter.ownedAccessoryIds.$ne;
        if (
          !progressState ||
          progressState.gems < filter.gems.$gte ||
          owned.includes(itemId)
        ) {
          return { matchedCount: 0 };
        }
        progressState.gems += update.$inc.gems;
        progressState.revision = (progressState.revision ?? 0) + update.$inc.revision;
        progressState.ownedAccessoryIds = [...owned, update.$addToSet.ownedAccessoryIds];
        progressState.updatedAt = update.$set.updatedAt;
        return { matchedCount: 1 };
      }

      return { matchedCount: 0 };
    })
  };
  const redemptions = {
    findOne: jest.fn(async filter => receipts.find(receipt => (
      receipt.requestId === filter.requestId &&
      receipt.profileId.toString() === filter.profileId.toString()
    )) ?? null),
    insertOne: jest.fn(async receipt => {
      receipts.push(receipt);
      return { acknowledged: true };
    })
  };
  const collections = new Map([
    ['accessory_catalog', catalog],
    ['child_progress', progress],
    ['shop_redemptions', redemptions]
  ]);
  const db = {
    collection: jest.fn(name => collections.get(name))
  };
  mongoose.connection.db = db;

  return {
    catalog,
    progress,
    redemptions,
    getProgress: () => clone(progressState),
    receipts
  };
}

describe('servicio de tienda infantil', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mongoose.connection.db = null;
    mongoose.isValidObjectId.mockReturnValue(true);
    mongoose.connection.transaction.mockImplementation(async callback => callback({}));
  });

  test('requiere Mongo y crea el índice único de idempotencia', async () => {
    await expect(ensureChildShopIndexes())
      .rejects.toThrow('SHOP_DATABASE_UNAVAILABLE');

    const createIndex = jest.fn().mockResolvedValue('index-name');
    mongoose.connection.db = {
      collection: jest.fn(() => ({ createIndex }))
    };
    await ensureChildShopIndexes();

    expect(createIndex).toHaveBeenCalledWith(
      { profileId: 1, requestId: 1 },
      { unique: true, name: 'shop_redemptions_profile_request_unique' }
    );
  });

  test('devuelve catálogo y saldo en el orden oficial sin modificar el progreso', async () => {
    const { progress, getProgress } = setupDatabase({
      childProgress: { gems: 20, ownedAccessoryIds: ['hoja'] }
    });

    await expect(getChildShop(PROFILE_ID)).resolves.toEqual({
      gems: 20,
      accessories: [
        { id: 'hoja', name: 'Hoja', priceGems: 15, available: true, owned: true },
        { id: 'estrella', name: 'Estrella', priceGems: 30, available: true, owned: false },
        { id: 'escudo', name: 'Escudo', priceGems: 55, available: true, owned: false }
      ]
    });
    expect(progress.updateOne).not.toHaveBeenCalled();
    expect(getProgress()).toMatchObject({ gems: 20, ownedAccessoryIds: ['hoja'] });
  });

  test('oculta del catálogo de tienda los artículos reservados para trofeos', async () => {
    const trophyEmblem = {
      ...CATALOG[0],
      _id: 'globe-laurel-badge',
      name: 'Globo laureado',
      shopVisible: false
    };
    const { catalog } = setupDatabase({
      catalogItems: [CATALOG[2], trophyEmblem],
      childProgress: { gems: 20, ownedAccessoryIds: [] }
    });

    await expect(getChildShop(PROFILE_ID)).resolves.toMatchObject({
      accessories: [{ id: 'hoja' }]
    });
    expect(catalog.find).toHaveBeenCalledWith(
      { shopVisible: { $ne: false } },
      expect.any(Object)
    );

    await expect(redeemChildAccessory(PROFILE_ID, {
      accessoryId: 'globe-laurel-badge',
      requestId: 'canje-emblema',
      expectedPriceGems: 55
    })).rejects.toMatchObject({ code: 'ACCESSORY_UNAVAILABLE' });
  });

  test('informa catálogo no disponible si no hay productos publicados', async () => {
    setupDatabase({ catalogItems: [] });

    await expect(getChildShop(PROFILE_ID))
      .rejects.toMatchObject({ code: 'ACCESSORY_CATALOG_UNAVAILABLE' });
  });

  test('valida la identidad y no crea saldo al consultar un perfil sin progreso', async () => {
    mongoose.connection.db = null;
    await expect(getChildShop(PROFILE_ID))
      .rejects.toMatchObject({ code: 'SHOP_SERVICE_UNAVAILABLE' });

    const { progress } = setupDatabase();
    await expect(getChildShop(PROFILE_ID)).resolves.toMatchObject({ gems: 0 });
    expect(progress.updateOne).not.toHaveBeenCalled();

    mongoose.isValidObjectId.mockReturnValue(false);
    await expect(getChildShop(PROFILE_ID))
      .rejects.toMatchObject({ code: 'INVALID_PROFILE_ID' });
  });

  test('rechaza documentos de catálogo con precio o compatibilidad inválidos', async () => {
    setupDatabase({
      catalogItems: [{
        ...CATALOG[0],
        priceGems: -1,
        compatibleAvatarIds: ['avatar-desconocido']
      }]
    });

    await expect(getChildShop(PROFILE_ID))
      .rejects.toMatchObject({ code: 'ACCESSORY_CATALOG_UNAVAILABLE' });
  });

  test.each([
    null,
    [],
    { accessoryId: 'hoja', requestId: 'canje-1' },
    { accessoryId: 'hoja', requestId: 'canje-1', gems: 20 },
    { accessoryId: 'hoja', requestId: 'canje-1', priceGems: 1 },
    { accessoryId: 'hoja', requestId: 'canje-1', expectedPriceGems: -1 },
    { accessoryId: '', requestId: 'canje-1' },
    { accessoryId: 'hoja', requestId: '' }
  ])('rechaza una entrada de canje fuera del contrato: %j', async input => {
    setupDatabase({ childProgress: { gems: 20, ownedAccessoryIds: [] } });

    await expect(redeemChildAccessory(PROFILE_ID, input))
      .rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  test('debita el precio del catálogo, añade inventario y reproduce el recibo', async () => {
    const { progress, redemptions, getProgress, receipts } = setupDatabase({
      childProgress: { gems: 20, ownedAccessoryIds: [], revision: 1 }
    });
    const request = {
      accessoryId: 'hoja',
      requestId: 'canje-001',
      expectedPriceGems: 15
    };

    const first = await redeemChildAccessory(PROFILE_ID, request);
    const replay = await redeemChildAccessory(PROFILE_ID, request);

    expect(first).toEqual({
      accessoryId: 'hoja',
      chargedGems: 15,
      gems: 5,
      ownedAccessoryIds: ['hoja']
    });
    expect(replay).toEqual(first);
    expect(getProgress()).toMatchObject({
      gems: 5,
      ownedAccessoryIds: ['hoja'],
      revision: 2
    });
    expect(progress.updateOne).toHaveBeenCalledTimes(1);
    expect(receipts).toHaveLength(1);
    expect(receipts[0]).toMatchObject({
      requestId: 'canje-001',
      accessoryId: 'hoja',
      chargedGems: 15,
      httpStatus: 201,
      result: first
    });
    expect(redemptions.findOne).toHaveBeenCalled();
  });

  test('no debita gemas si el precio actual difiere del confirmado', async () => {
    const catalogItems = CATALOG.map(item => (
      item._id === 'hoja' ? { ...item, priceGems: 55 } : item
    ));
    const { progress, getProgress, receipts } = setupDatabase({
      catalogItems,
      childProgress: { gems: 60, ownedAccessoryIds: [], revision: 1 }
    });

    await expect(redeemChildAccessory(PROFILE_ID, {
      accessoryId: 'hoja',
      requestId: 'precio-desactualizado',
      expectedPriceGems: 15
    })).rejects.toMatchObject({ code: 'PRICE_CHANGED' });

    expect(progress.updateOne).not.toHaveBeenCalled();
    expect(getProgress()).toMatchObject({
      gems: 60,
      ownedAccessoryIds: [],
      revision: 1
    });
    expect(receipts).toHaveLength(0);
  });

  test('recupera un comprobante por perfil y requestId sin volver a consultar el catálogo', async () => {
    const { catalog, redemptions } = setupDatabase({
      childProgress: { gems: 20, ownedAccessoryIds: [], revision: 1 }
    });
    const expected = await redeemChildAccessory(PROFILE_ID, {
      accessoryId: 'hoja',
      requestId: 'canje-recuperable',
      expectedPriceGems: 15
    });
    catalog.findOne.mockClear();

    await expect(getChildRedemptionReceipt(PROFILE_ID, 'canje-recuperable'))
      .resolves.toEqual(expected);
    await expect(getChildRedemptionReceipt(PROFILE_ID, 'no-encontrado'))
      .resolves.toBeNull();
    expect(catalog.findOne).not.toHaveBeenCalled();
    expect(redemptions.findOne).toHaveBeenCalledWith(expect.objectContaining({
      requestId: 'no-encontrado'
    }));
    await expect(getChildRedemptionReceipt(PROFILE_ID, 'id invalido'))
      .rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  test('permite un artículo gratuito con saldo cero y crea progreso solo al canjearlo', async () => {
    const freeCatalog = [{
      ...CATALOG[0],
      _id: 'hoja-gratis',
      priceGems: 0
    }];
    const { progress, getProgress } = setupDatabase({
      catalogItems: freeCatalog
    });

    await expect(redeemChildAccessory(PROFILE_ID, {
      accessoryId: 'hoja-gratis',
      requestId: 'canje-gratis',
      expectedPriceGems: 0
    })).resolves.toEqual({
      accessoryId: 'hoja-gratis',
      chargedGems: 0,
      gems: 0,
      ownedAccessoryIds: ['hoja-gratis']
    });
    expect(progress.updateOne).toHaveBeenCalledTimes(2);
    expect(getProgress()).toMatchObject({
      xp: 0,
      gems: 0,
      ownedAccessoryIds: ['hoja-gratis']
    });
  });

  test('recupera un commit incierto desde el recibo sin volver a debitar', async () => {
    const { progress, getProgress } = setupDatabase({
      childProgress: { gems: 20, ownedAccessoryIds: [], revision: 1 }
    });
    const unknownCommit = new Error('commit result unknown');
    unknownCommit.hasErrorLabel = label => label === 'UnknownTransactionCommitResult';
    mongoose.connection.transaction.mockImplementationOnce(async callback => {
      await callback({});
      throw unknownCommit;
    });

    await expect(redeemChildAccessory(PROFILE_ID, {
      accessoryId: 'hoja',
      requestId: 'canje-incierto',
      expectedPriceGems: 15
    })).resolves.toMatchObject({
      accessoryId: 'hoja',
      chargedGems: 15,
      gems: 5
    });
    expect(progress.updateOne).toHaveBeenCalledTimes(1);
    expect(getProgress()).toMatchObject({ gems: 5, ownedAccessoryIds: ['hoja'] });
  });

  test('reintenta una colisión de índice y falla explícitamente si el débito condicional no coincide', async () => {
    const duplicateKey = Object.assign(new Error('duplicate key'), { code: 11000 });
    const first = setupDatabase({
      childProgress: { gems: 20, ownedAccessoryIds: [], revision: 1 }
    });
    mongoose.connection.transaction.mockRejectedValueOnce(duplicateKey);

    await expect(redeemChildAccessory(PROFILE_ID, {
      accessoryId: 'hoja',
      requestId: 'canje-colision',
      expectedPriceGems: 15
    })).resolves.toMatchObject({ gems: 5 });

    const second = setupDatabase({
      childProgress: { gems: 20, ownedAccessoryIds: [], revision: 1 }
    });
    second.progress.updateOne.mockImplementationOnce(async () => ({ matchedCount: 0 }));
    await expect(redeemChildAccessory(PROFILE_ID, {
      accessoryId: 'hoja',
      requestId: 'canje-no-coincide',
      expectedPriceGems: 15
    })).rejects.toMatchObject({ code: 'SHOP_SERVICE_UNAVAILABLE' });
    expect(first.getProgress()).toMatchObject({ gems: 5, ownedAccessoryIds: ['hoja'] });
    expect(second.getProgress()).toMatchObject({ gems: 20, ownedAccessoryIds: [] });
  });

  test('rechaza otra compra del accesorio y el reuso de clave con otro cuerpo', async () => {
    const { progress, getProgress, receipts } = setupDatabase({
      childProgress: { gems: 50, ownedAccessoryIds: [], revision: 1 }
    });
    const confirmed = {
      accessoryId: 'hoja',
      requestId: 'canje-repetido',
      expectedPriceGems: 15
    };

    const receipt = await redeemChildAccessory(PROFILE_ID, confirmed);
    await expect(redeemChildAccessory(PROFILE_ID, confirmed)).resolves.toEqual(receipt);
    await expect(redeemChildAccessory(PROFILE_ID, {
      ...confirmed,
      expectedPriceGems: 30
    })).rejects.toMatchObject({ code: 'REQUEST_ID_CONFLICT' });
    await expect(redeemChildAccessory(PROFILE_ID, {
      accessoryId: 'estrella',
      requestId: 'canje-repetido',
      expectedPriceGems: 30
    })).rejects.toMatchObject({ code: 'REQUEST_ID_CONFLICT' });
    await expect(redeemChildAccessory(PROFILE_ID, {
      accessoryId: 'hoja',
      requestId: 'canje-otra-clave',
      expectedPriceGems: 15
    })).rejects.toMatchObject({ code: 'ACCESSORY_ALREADY_OWNED' });

    expect(progress.updateOne).toHaveBeenCalledTimes(1);
    expect(getProgress()).toMatchObject({ gems: 35, ownedAccessoryIds: ['hoja'] });
    expect(receipts).toHaveLength(1);
    expect(receipts[0].request).toEqual({ accessoryId: 'hoja', expectedPriceGems: 15 });
  });

  test('no altera el progreso si no hay saldo, el producto no existe o no está disponible', async () => {
    const catalogItems = CATALOG.map(item => (
      item._id === 'escudo' ? { ...item, available: false } : item
    ));
    const { progress, getProgress } = setupDatabase({
      catalogItems,
      childProgress: { gems: 5, ownedAccessoryIds: [], revision: 3 }
    });

    await expect(redeemChildAccessory(PROFILE_ID, {
      accessoryId: 'estrella',
      requestId: 'canje-004',
      expectedPriceGems: 30
    })).rejects.toMatchObject({ code: 'INSUFFICIENT_GEMS' });
    await expect(redeemChildAccessory(PROFILE_ID, {
      accessoryId: 'desconocido',
      requestId: 'canje-005',
      expectedPriceGems: 15
    })).rejects.toMatchObject({ code: 'ACCESSORY_NOT_FOUND' });
    await expect(redeemChildAccessory(PROFILE_ID, {
      accessoryId: 'escudo',
      requestId: 'canje-006',
      expectedPriceGems: 55
    })).rejects.toMatchObject({ code: 'ACCESSORY_UNAVAILABLE' });

    expect(progress.updateOne).not.toHaveBeenCalled();
    expect(getProgress()).toMatchObject({ gems: 5, ownedAccessoryIds: [], revision: 3 });
  });
});
