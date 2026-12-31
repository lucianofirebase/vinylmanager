const { test, describe } = require('node:test');
const assert = require('node:assert');
const CartTrim = require('../discogs-match-extension/js/domain/cart-trim.js');
const DiscogsCart = require('../discogs-match-extension/js/infrastructure/discogs-cart.js');

const order = (seller, prices, shipping) => {
  const items = prices.map((price, i) => ({ listingId: seller + i, releaseId: seller + i, price }));
  const subtotal = prices.reduce((a, b) => a + b, 0);
  return { seller, currency: 'EUR', items, subtotal, shipping, tax: 0, total: subtotal + shipping };
};
// Envío gratis desde 100; si no, 20.
const opts = { rateOf: () => 1, shippingOf: (o, items) => (items.reduce((s, it) => s + it.price, 0) >= 100 ? 0 : 20) };

describe('CartTrim', () => {
  test('si ya entra no saca nada; hoy es el total de Discogs', () => {
    const o = [order('a', [30, 40], 13)];
    assert.deepStrictEqual(CartTrim.suggest(o, 83, opts), []);
    assert.deepStrictEqual(CartTrim.quote(o, new Set(), opts), { totalUSD: 83, count: 2, exact: true, lostFree: [] });
  });
  test('saca uno solo y el más justo que alcance', () => {
    assert.deepStrictEqual(CartTrim.suggest([order('a', [10, 25, 60], 20)], 100, opts), ['a1']); // 115: sin el de 10 = 105, sin el de 25 = 90
  });
  test('cuenta el envío que aparece al perder el envío gratis, y lo avisa', () => {
    const o = [order('a', [10, 20, 80], 0)]; // 110 gratis; sin el de 10 sigue gratis (100); sin el de 20 = 90 + 20
    assert.deepStrictEqual(CartTrim.suggest(o, 105, opts), ['a0']);
    assert.deepStrictEqual(CartTrim.quote(o, new Set(['a1']), opts), { totalUSD: 110, count: 2, exact: false, lostFree: [{ seller: 'a', currency: 'EUR', shipping: 20 }] });
  });
  test('si lo que queda sigue con envío gratis y sin impuestos, el total es exacto', () => {
    const o = order('a', [10, 20, 80], 0);
    assert.strictEqual(CartTrim.quote([o], new Set(['a0']), opts).exact, true);
    assert.strictEqual(CartTrim.quote([{ ...o, tax: 11, total: 121 }], new Set(['a0']), opts).exact, false, 'el impuesto que queda es un cálculo');
  });
  test('un disco protegido sale solo si no alcanza con los otros', () => {
    const keep = (it) => it.listingId === 'a1';
    assert.deepStrictEqual(CartTrim.suggest([order('a', [10, 25, 60], 20)], 100, { ...opts, keep }), ['a2']);
    assert.deepStrictEqual(CartTrim.suggest([order('a', [10], 20)], 5, { ...opts, keep: () => true }), ['a0']);
  });
  test('lo descartado sale primero, aunque otro alcance; si el carrito entra, no se saca nada', () => {
    const drop = (it) => it.listingId === 'a0';
    assert.deepStrictEqual(CartTrim.suggest([order('a', [10, 25, 60], 20)], 105, { ...opts, drop }), ['a0']);
    assert.deepStrictEqual(CartTrim.suggest([order('a', [10, 25, 60], 20)], 100, { ...opts, drop }).sort(), ['a0', 'a1']);
    assert.deepStrictEqual(CartTrim.suggest([order('a', [10, 25, 60], 20)], 115, { ...opts, drop }), []);
  });
  test('no deja sacado nada que igual entraba', () => {
    const o = [order('a', [50, 5], 20), order('b', [40], 20)];
    const removed = CartTrim.suggest(o, 62, opts);
    assert.ok(CartTrim.quote(o, new Set(removed), opts).totalUSD <= 62);
    removed.forEach(id => assert.ok(CartTrim.quote(o, new Set(removed.filter(x => x !== id)), opts).totalUSD > 62));
  });
});

describe('DiscogsCart.removeListings', () => {
  const page = (ids) => ' '.repeat(2500) + ids.map(id => `<a href="/sell/cart/?remove=${id}">x</a>`).join('');
  const run = (ids, fetchText) => DiscogsCart.removeListings(ids, { fetchText, pause: 0 });
  test('cuenta como sacada solo si el carrito vuelve sin ella (12 no se confunde con 123)', async () => {
    const urls = [];
    const r = await run(['12', '5'], async (u) => { urls.push(u); return page(['123', '5']); });
    assert.deepStrictEqual(r, { status: 'ok', removed: ['12'], failed: ['5'] });
    assert.deepStrictEqual(urls, ['https://www.discogs.com/sell/cart/?remove=12', 'https://www.discogs.com/sell/cart/?remove=5']);
  });
  test('una página vacía, un error o la pantalla de ingreso no cuentan', async () => {
    assert.deepStrictEqual(await run(['1'], async () => ''), { status: 'error', removed: [], failed: ['1'] });
    assert.deepStrictEqual(await run(['1'], async () => { throw new Error('x'); }), { status: 'error', removed: [], failed: ['1'] });
    assert.deepStrictEqual(await run(['1', '2'], async () => '<input name="password">'), { status: 'login', removed: [], failed: ['1', '2'] });
  });
});
