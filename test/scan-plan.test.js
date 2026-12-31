const { test, describe } = require('node:test');
const assert = require('node:assert');
require('./helpers/i18n.js');
const ScanPlan = require('../discogs-match-extension/js/domain/scan-plan.js');

describe('ScanPlan.nextBatchSize', () => {
  test('sin límite de tasa: lotes de 3', () => {
    assert.deepStrictEqual(ScanPlan.nextBatchSize(false, 0), { batchSize: 3, cooldownItemsLeft: 0, throttleStarted: false });
  });
  test('límite de tasa: 1 por lote y 4 lotes más de enfriamiento', () => {
    let s = ScanPlan.nextBatchSize(true, 0);
    assert.deepStrictEqual(s, { batchSize: 1, cooldownItemsLeft: 4, throttleStarted: true });
    const sizes = [];
    for (let i = 0; i < 5; i++) { s = ScanPlan.nextBatchSize(false, s.cooldownItemsLeft); sizes.push(s.batchSize); }
    assert.deepStrictEqual(sizes, [1, 1, 1, 1, 3]);
  });
});

describe('ScanPlan.estimateRemainingText', () => {
  test('sin escaneos en vivo usa 0,4 s por disco', () => {
    assert.strictEqual(ScanPlan.estimateRemainingText(8, 99, 0), ' • Restan ~3 seg');
  });
  test('mínimo 1 seg, minutos con y sin segundos, nada si no queda', () => {
    assert.strictEqual(ScanPlan.estimateRemainingText(1, 0, 5), ' • Restan ~1 seg');
    assert.strictEqual(ScanPlan.estimateRemainingText(10, 65, 10), ' • Restan ~1 min 5 seg');
    assert.strictEqual(ScanPlan.estimateRemainingText(10, 60, 10), ' • Restan ~1 min ');
    assert.strictEqual(ScanPlan.estimateRemainingText(0, 10, 1), '');
  });
});

describe('ScanPlan.applyScanResult', () => {
  test('sin ofertas enviables pero con stock mundial: bloqueado por envío', () => {
    const item = ScanPlan.applyScanResult({ forSaleCount: 3 }, { listings: [], totalWorldListings: 1 });
    assert.deepStrictEqual(item, { forSaleCount: 3, totalWorldListings: 3, unshippableCount: 3, unshippableLocations: [],
      hasShippingBlockNotice: false, isBlockedByShipping: true, scanFailed: false });
  });
  test('escaneo fallido: marca scanFailed; un escaneo correcto lo limpia', () => {
    const item = ScanPlan.applyScanResult({ forSaleCount: 0 }, { listings: [], totalWorldListings: 0, scanFailed: true });
    assert.strictEqual(item.scanFailed, true);
    ScanPlan.applyScanResult(item, { listings: [{}], totalWorldListings: 10 });
    assert.strictEqual(item.scanFailed, false);
    assert.strictEqual(item.totalWorldListings, 10);
  });
  test('estadísticas de comunidad: 0 se copia, null y vacío no pisan', () => {
    const item = ScanPlan.applyScanResult({ haveCount: 5, lowPrice: '$9' },
      { listings: [{}], communityStats: { wantCount: 0, haveCount: null, lowPrice: '', recordLabel: 'X' } });
    assert.strictEqual(item.wantCount, 0);
    assert.strictEqual(item.haveCount, 5);
    assert.strictEqual(item.lowPrice, '$9');
    assert.strictEqual(item.recordLabel, 'X');
    assert.strictEqual(item.isBlockedByShipping, false);
  });

  test('listingsAfterRescan: reemplaza solo las de ese disco; si no se leyó entero, deja las que había', () => {
    const all = [{ releaseId: 1, p: 1 }, { releaseId: '2', p: 2 }];
    const fresh = [{ releaseId: 1, p: 9 }];
    assert.deepStrictEqual(ScanPlan.listingsAfterRescan(all, '1', { listings: fresh }), [all[1], fresh[0]]);
    assert.deepStrictEqual(ScanPlan.listingsAfterRescan(all, 1, { listings: [] }), [all[1]]); // ya no está en venta
    assert.strictEqual(ScanPlan.listingsAfterRescan(all, 1, { listings: [], scanFailed: true }), null);
    assert.strictEqual(ScanPlan.listingsAfterRescan(all, 1, { listings: fresh, pageFailed: true }), null);
    assert.deepStrictEqual(ScanPlan.listingsAfterRescan(all, 3, { listings: fresh, pageFailed: true }).length, 3);
  });
});
