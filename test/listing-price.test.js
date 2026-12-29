/** Precio utilizable (js/domain/listing-price.js): el único criterio para que una oferta entre en las cuentas. */
const { test } = require('node:test');
const assert = require('node:assert');
const ListingPrice = require('../discogs-match-extension/js/domain/listing-price.js');

test('un precio leído sirve; sin leer, cero o inventado, no', () => {
  for (const priceVal of [15, '12.5', 90, 0.5]) assert.strictEqual(ListingPrice.isUsable({ priceVal }), true, String(priceVal));
  for (const priceVal of [0, '0.00', null, undefined, '', NaN, -5, Infinity, 'abc']) assert.strictEqual(ListingPrice.isUsable({ priceVal }), false, String(priceVal));
  assert.strictEqual(ListingPrice.isUsable(null), false);
});
