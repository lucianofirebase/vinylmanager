const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert');

// localStorage mínimo en memoria para Node
const store = new Map();
global.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k)
};

const { CacheRepository } = require('../discogs-match-extension/js/infrastructure/cache-repository.js');

describe('CacheRepository: favoritos (★)', () => {
  let repo;
  beforeEach(() => { store.clear(); repo = new CacheRepository(); });

  test('sin datos guardados devuelve null', () => {
    assert.strictEqual(repo.getPriorityIds('Ana'), null);
  });

  test('guarda IDs únicos como string, clave sin distinguir mayúsculas', () => {
    repo.savePriorityIds('Ana', [1, '1', 2]);
    assert.deepStrictEqual(repo.getPriorityIds('ana '), ['1', '2']);
  });

  test('restorePriorityFlags aplica lo guardado y desmarca lo que no está', () => {
    repo.savePriorityIds('ana', [2]);
    const wants = [{ id: 1, isPriority: true }, { id: 2 }, { id: 3 }];
    repo.restorePriorityFlags('ana', wants);
    assert.deepStrictEqual(wants.map(w => !!w.isPriority), [false, true, false]);
  });

  test('datos previos sin clave: conserva y siembra los favoritos que ya traía la lista', () => {
    const wants = [{ id: 1, isPriority: true }, { id: 2, isPriority: false }];
    repo.restorePriorityFlags('ana', wants);
    assert.deepStrictEqual(wants.map(w => w.isPriority), [true, false]);
    assert.deepStrictEqual(repo.getPriorityIds('ana'), ['1']);
  });

  test('datos previos sin clave y sin favoritos: no crea la clave', () => {
    repo.restorePriorityFlags('ana', [{ id: 1 }]);
    assert.strictEqual(repo.getPriorityIds('ana'), null);
  });

  test('una lista guardada vacía es válida: desmarca todo', () => {
    repo.savePriorityIds('ana', []);
    const wants = [{ id: 1, isPriority: true }];
    repo.restorePriorityFlags('ana', wants);
    assert.strictEqual(wants[0].isPriority, false);
  });
});
