const supertest = require('supertest');

if (!process.env.APP_ORIGIN) {
  process.env.APP_ORIGIN = 'http://localhost:3000';
}

const MUTATING_METHODS = new Set(['post', 'patch', 'put', 'delete']);

function withBrowserOrigin(client) {
  return new Proxy(client, {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver);
      if (typeof value !== 'function') return value;

      if (MUTATING_METHODS.has(property)) {
        return (...args) => {
          const test = value.apply(target, args);
          test.set('Origin', process.env.APP_ORIGIN);
          return test;
        };
      }

      return value.bind(target);
    }
  });
}

function request(...args) {
  return withBrowserOrigin(supertest(...args));
}

request.agent = (...args) => withBrowserOrigin(supertest.agent(...args));

module.exports = request;
