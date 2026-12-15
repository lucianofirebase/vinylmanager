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
