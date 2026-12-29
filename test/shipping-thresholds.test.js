/**
 * Compra mínima para el envío gratis. "$1,000" se leía como $1 (el patrón cortaba el número en "1,00"), así que la app daba
 * el envío gratis con casi cualquier compra. Un mínimo no tiene milésimos: tres cifras después del punto o la coma son miles.
 */
const { test } = require('node:test');
const assert = require('node:assert');
require('../discogs-match-extension/js/domain/currency-service.js');
require('../discogs-match-extension/js/domain/discogs-parser.js');
const ShippingEngine = require('../discogs-match-extension/js/domain/shipping-engine.js');

const banner = (amount) => {
  const b = ShippingEngine.extractPageAspBanners(`<p>tienda offers free shipping on orders over ${amount}</p>`).tienda;
  return b ? [b.amount, b.currency] : null;
};

test('el aviso de la página: miles, decimales y punto final', () => {
  const cases = { '$1,000': [1000, 'USD'], '$1,000.00': [1000, 'USD'], '€1.000': [1000, 'EUR'], '€1.250,50': [1250.5, 'EUR'], '$1,250.50': [1250.5, 'USD'], '€12,50': [12.5, 'EUR'], '$12.50': [12.5, 'USD'],
    '€80.': [80, 'EUR'], '€80.00': [80, 'EUR'], '€80, worldwide': [80, 'EUR'], '¥10,000': [10000, 'JPY'], '$1000': [1000, 'USD'], '$1,000,000.': [1000000, 'USD'], '€1\u00A0000,00': [1000, 'EUR'], '€1&nbsp;000': [1000, 'EUR'], '€80 100% safe': [80, 'EUR'], '€80 2-3 weeks': [80, 'EUR'], "€1'000": [1000, 'EUR'] };
  assert.deepStrictEqual(Object.fromEntries(Object.keys(cases).map(k => [k, banner(k)])), cases);
});

test('un número que no se entiende no se lee a medias', () => {
  for (const amount of ['€1.2345', '$1,0000', '€80.00.2', '€1 000', '€1 000,00']) {
    assert.strictEqual(banner(amount), null, amount);
    assert.strictEqual(ShippingEngine.parseFreeShippingThresholds(`Free shipping: order subtotal must be at least ${amount}`, 'EUR', null, 'Uruguay'), null, amount);
  }
});

test('los otros textos con un mínimo: política, texto general y por región', () => {
  const read = (text, buyer = 'Uruguay') => { const r = ShippingEngine.parseFreeShippingThresholds(text, 'EUR', null, buyer); return r && [r.aspBannerThreshold.amount, r.aspBannerThreshold.currency]; };
  assert.deepStrictEqual(read('Free shipping: order subtotal must be at least $1,000'), [1000, 'USD']);
  assert.deepStrictEqual(read('tienda offers free shipping on orders over $1,000'), [1000, 'USD']);
  assert.deepStrictEqual(read('Free worldwide shipping on orders over $1,000'), [1000, 'USD']);
  assert.deepStrictEqual(read('[b]South America[/b]\nFree shipping on orders over €1.000\n'), [1000, 'EUR']);
});

test('con US$20 no se llega a un mínimo de US$1,000: se cobra el envío', () => {
  const b = ShippingEngine.extractPageAspBanners('tienda offers free shipping on orders over $1,000').tienda;
  const seller = { name: 'tienda', currency: 'USD', aspBannerThreshold: b };
  assert.ok(ShippingEngine.calculateSellerShipping(seller, [{ priceVal: 20 }]) > 0);
  assert.strictEqual(ShippingEngine.calculateSellerShipping(seller, [{ priceVal: 1000 }]), 0);
});
