const mongoose = require('mongoose');
const {
  accessories,
  resolveSeedTarget,
  seed
} = require('../scripts/seed-accessory-catalog.cjs');

describe('destino seguro del seed de accesorios', () => {
  test('publica escudo a 55 gemas en la tienda', () => {
    const shield = accessories.find(item => item._id === 'escudo');
    expect(shield.priceGems).toBe(55);
    expect(shield.shopVisible).toBe(true);
    expect(accessories.filter(item => item._id.endsWith('-badge'))
      .every(item => item.shopVisible === false)).toBe(true);
  });

  test('permite el seed local fuera de producción', () => {
    expect(resolveSeedTarget({
      uri: 'mongodb://127.0.0.1:27017/ciberheroes',
      nodeEnv: 'development'
    })).toMatchObject({
      databaseName: 'ciberheroes',
      remote: false
    });
  });

  test('bloquea el seed local en producción y URI remotas sin modo explícito', () => {
    expect(() => resolveSeedTarget({
      uri: 'mongodb://127.0.0.1:27017/ciberheroes',
      nodeEnv: 'production'
    })).toThrow(/solo permite MongoDB en localhost/);
    expect(() => resolveSeedTarget({
      uri: 'mongodb+srv://publisher:secret@cluster.example/ciberheroes',
      nodeEnv: 'production'
    })).toThrow(/solo permite MongoDB en localhost/);
  });

  test('exige credenciales, TLS y confirmación exacta para publicar remotamente', () => {
    const uri = 'mongodb://publisher:secret@db.example:27017/ciberheroes_dev?tls=true';
    const confirmation = 'db.example:27017/ciberheroes_dev';

    expect(() => resolveSeedTarget({
      uri,
      remote: true,
      confirmation: 'db.example:27017/otra-base'
    })).toThrow(/Confirma el destino/);
    expect(() => resolveSeedTarget({
      uri: 'mongodb://db.example:27017/ciberheroes_dev',
      remote: true,
      confirmation
    })).toThrow(/credenciales/);
    expect(() => resolveSeedTarget({
      uri: 'mongodb://publisher:secret@db.example:27017/ciberheroes_dev?tls=false',
      remote: true,
      confirmation
    })).toThrow(/TLS habilitado/);
    expect(resolveSeedTarget({
      uri,
      remote: true,
      confirmation
    })).toMatchObject({
      databaseName: 'ciberheroes_dev',
      remote: true
    });
  });

  test('acepta TLS implícito para URI SRV autenticada', () => {
    expect(resolveSeedTarget({
      uri: 'mongodb+srv://publisher:secret@cluster.example/ciberheroes_dev',
      remote: true,
      confirmation: 'cluster.example/ciberheroes_dev'
    })).toMatchObject({
      databaseName: 'ciberheroes_dev',
      remote: true
    });
  });

  test('rechaza cualquier base remota distinta de Dev incluso con confirmación exacta', () => {
    expect(() => resolveSeedTarget({
      uri: 'mongodb+srv://publisher:secret@cluster.example/ciberheroes_prod',
      remote: true,
      confirmation: 'cluster.example/ciberheroes_prod'
    })).toThrow(/solo permite la base ciberheroes_dev/);
  });

  test('comprueba la base conectada y solo inserta los IDs ausentes', async () => {
    const collection = {
      bulkWrite: jest.fn().mockResolvedValue({ upsertedCount: 0 }),
      countDocuments: jest.fn().mockResolvedValue(13)
    };
    const db = { databaseName: 'test', collection: jest.fn().mockReturnValue(collection) };
    const previousDb = mongoose.connection.db;
    const connect = jest.spyOn(mongoose, 'connect').mockResolvedValue(mongoose);
    const disconnect = jest.spyOn(mongoose, 'disconnect').mockResolvedValue();
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    const options = {
      uri: 'mongodb+srv://publisher:secret@cluster.example/ciberheroes_dev',
      remote: true,
      confirmation: 'cluster.example/ciberheroes_dev'
    };
    mongoose.connection.db = db;
    try {
      await expect(seed(options)).rejects.toThrow(/base conectada/);
      expect(db.collection).not.toHaveBeenCalled();
      db.databaseName = 'ciberheroes_dev';
      await seed(options);
      expect(db.collection).toHaveBeenCalledWith('accessory_catalog');
      const [operations] = collection.bulkWrite.mock.calls[0];
      expect(operations).toHaveLength(13);
      for (const { updateOne } of operations) {
        expect(updateOne.upsert).toBe(true);
        expect(Object.keys(updateOne.update)).toEqual(['$setOnInsert']);
      }
    } finally {
      mongoose.connection.db = previousDb;
      connect.mockRestore();
      disconnect.mockRestore();
      log.mockRestore();
    }
  });
});
