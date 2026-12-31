const { test, describe } = require('node:test');
const assert = require('node:assert');
const { pick } = require('../discogs-match-extension/js/domain/free-shipping-fill.js');

const L = (releaseId, priceVal) => ({ releaseId, priceVal });
const ids = (r) => r && r.map(l => l.releaseId);

describe('FreeShippingFill.pick', () => {
  test('el disco que llega gastando menos, no el más caro ni uno que no alcanza', () => {
    assert.deepStrictEqual(ids(pick([L(1, 5), L(2, 30), L(3, 22)], [], 20)), [3]);
  });
  test('combina varios si sale menos, y con el mismo gasto prefiere menos discos', () => {
    assert.deepStrictEqual(ids(pick([L(1, 9), L(2, 12), L(3, 40)], [], 20)), [1, 2]);
    assert.deepStrictEqual(ids(pick([L(1, 10), L(2, 11), L(3, 21)], [], 20)), [3]);
  });
  test('la copia más barata de cada disco y nunca uno que ya está en la compra', () => {
    assert.deepStrictEqual(pick([L(1, 50), L(1, 25), L('2', 21)], [2], 20), [L(1, 25)]);
  });
  test('null si no se llega; llegar justo alcanza', () => {
    assert.strictEqual(pick([L(1, 5), L(2, 5)], [], 20), null);
    assert.deepStrictEqual(ids(pick([L(1, 20)], [], 20.0000001)), [1]);
  });
});
