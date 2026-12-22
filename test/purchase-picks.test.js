/** "Tu compra": un disco que venden dos tiendas elegidas se cuenta (y se paga) una sola vez. */
const { test } = require('node:test');
const assert = require('node:assert');
const PurchasePicks = require('../discogs-match-extension/js/domain/purchase-picks.js');

const L = (releaseId, priceVal, currency = 'USD') => ({ releaseId, priceVal, currency });
const rateOf = (c) => ({ USD: 1, EUR: 2 })[c];
const shippingOf = (seller, listings) => seller.base + listings.length;

test('la segunda tienda aporta solo los discos que faltan, con su envío', () => {
  const buy = PurchasePicks.build({ rateOf, shippingOf, sellers: [
    { name: 'a', currency: 'USD', base: 10, listings: [L(1, 5), L(2, 7)] },
    { name: 'b', currency: 'EUR', base: 4, listings: [L(2, 1, 'EUR'), L('3', 6, 'EUR')] }
  ] });
  assert.deepStrictEqual(buy.lines.map(l => l.listings.map(x => String(x.releaseId))), [['1', '2'], ['3']]);
  assert.deepStrictEqual(buy.lines.map(l => [l.subtotalUSD, l.shippingUSD, l.totalUSD]), [[12, 12, 24], [12, 10, 22]]);
  assert.strictEqual(buy.totalUSD, 46);
  assert.strictEqual(buy.releases.size, 3);
});

test('dos copias del mismo disco: la más barata, comparadas en la misma moneda', () => {
  const buy = PurchasePicks.build({ rateOf, shippingOf: () => 0, sellers: [{ name: 'a', currency: 'USD', listings: [L(1, 6, 'EUR'), L(1, 10, 'USD')] }] });
  assert.strictEqual(buy.totalUSD, 10);
});

test('una tienda sin discos nuevos no suma ni discos ni envío; sin tiendas, cero', () => {
  const s = (name) => ({ name, currency: 'USD', base: 10, listings: [L(1, 5)] });
  const buy = PurchasePicks.build({ rateOf, shippingOf, sellers: [s('a'), s('b')] });
  assert.deepStrictEqual([buy.lines[1].listings.length, buy.lines[1].totalUSD, buy.totalUSD], [0, 0, 16]);
  assert.strictEqual(PurchasePicks.build({ rateOf, shippingOf, sellers: [] }).totalUSD, 0);
});
