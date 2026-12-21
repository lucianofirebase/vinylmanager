/**
 * ShippingEngine.isCountryEU compara palabras enteras: antes "united states" contaba como europeo
 * porque contiene "es" (y "ukraine" por "uk", "indonesia" por "es").
 */
const { test } = require('node:test');
const assert = require('node:assert');
const ShippingEngine = require('../discogs-match-extension/js/domain/shipping-engine.js');

test('países europeos', () => {
  for (const c of ['Germany', 'Spain', 'France', 'United Kingdom', 'UK', 'Netherlands', 'Deutschland', 'Spain (ES)', 'Sweden']) {
    assert.strictEqual(ShippingEngine.isCountryEU(c), true, c);
  }
});

test('países fuera de Europa no matchean por una sílaba', () => {
  for (const c of ['United States', 'Ukraine', 'Indonesia', 'Uruguay', 'Japan', 'Bangladesh', 'Canada', '']) {
    assert.strictEqual(ShippingEngine.isCountryEU(c), false, c);
  }
});

// El umbral de envío gratis en otra moneda se convierte bien (rate = USD por unidad: EUR 1,10, GBP 1,25).
test('envío gratis desde €200 con precios en libras: £177 desbloquea, £170 no', () => {
  const currencyService = { getCurrencyRate: (c) => ({ EUR: 1.1, GBP: 1.25, USD: 1 })[c] || 1 };
  const seller = { currency: 'GBP', freeShippingThreshold: { amount: 200, currency: 'EUR' } };
  // €200 = US$220 = £176.
  assert.strictEqual(ShippingEngine.calculateSellerShipping(seller, [{ priceVal: 177 }], currencyService), 0);
  assert.ok(ShippingEngine.calculateSellerShipping(seller, [{ priceVal: 170 }], currencyService) > 0);
});
