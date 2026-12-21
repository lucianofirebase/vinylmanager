/**
 * Las tablas de envío de las tiendas con secciones por región ("South America", "Mercosur", "North America"):
 * antes solo se reconocían para un comprador de Uruguay; Argentina o Chile caían en "Rest of World".
 */
const { test } = require('node:test');
const assert = require('node:assert');
const ShippingEngine = require('../discogs-match-extension/js/domain/shipping-engine.js');

const TEXT = '[b]South America[/b]\nFree shipping on orders over €150\n[b]Rest of World[/b]\nFree shipping on orders over €300\n';
const threshold = (buyer) => {
  const r = ShippingEngine.parseFreeShippingThresholds(TEXT, 'EUR', (t, fb) => fb || 'EUR', buyer);
  return r && r.aspBannerThreshold ? r.aspBannerThreshold.amount : null;
};

test('Sudamérica vale para cualquier país sudamericano, no solo Uruguay', () => {
  assert.strictEqual(threshold('Uruguay'), 150);
  assert.strictEqual(threshold('Argentina'), 150);
  assert.strictEqual(threshold('Chile'), 150);
  assert.strictEqual(threshold('Germany'), 300);
});

test('Norteamérica vale para EE. UU., Canadá y México', () => {
  const t = '[b]North America[/b]\nFree shipping on orders over €90\n[b]Rest of World[/b]\nFree shipping on orders over €300\n';
  const r = (b) => ShippingEngine.parseFreeShippingThresholds(t, 'EUR', (x, fb) => fb || 'EUR', b).aspBannerThreshold.amount;
  assert.deepStrictEqual(['Canada', 'Mexico', 'United States', 'Uruguay'].map(r), [90, 90, 90, 300]);
});

test('sin país no supone ninguno', () => {
  assert.strictEqual(ShippingEngine.parseShippingPoliciesJson({ policies: [] }, undefined), null);
});
