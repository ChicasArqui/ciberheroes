const {
  accessories,
  resolveSeedTarget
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
    const uri = 'mongodb://publisher:secret@db.example:27017/ciberheroes?tls=true';
    const confirmation = 'db.example:27017/ciberheroes';

    expect(() => resolveSeedTarget({
      uri,
      remote: true,
      confirmation: 'db.example:27017/otra-base'
    })).toThrow(/Confirma el destino/);
    expect(() => resolveSeedTarget({
      uri: 'mongodb://db.example:27017/ciberheroes',
      remote: true,
      confirmation
    })).toThrow(/credenciales/);
    expect(() => resolveSeedTarget({
      uri: 'mongodb://publisher:secret@db.example:27017/ciberheroes?tls=false',
      remote: true,
      confirmation
    })).toThrow(/TLS habilitado/);
    expect(resolveSeedTarget({
      uri,
      remote: true,
      confirmation
    })).toMatchObject({
      databaseName: 'ciberheroes',
      remote: true
    });
  });

  test('acepta TLS implícito para URI SRV autenticada', () => {
    expect(resolveSeedTarget({
      uri: 'mongodb+srv://publisher:secret@cluster.example/ciberheroes',
      remote: true,
      confirmation: 'cluster.example/ciberheroes'
    })).toMatchObject({
      databaseName: 'ciberheroes',
      remote: true
    });
  });
});
