/**
 * Regresión (Guaita EP): la página decía "0 – 0 de 0" pero el disco figuraba con "1 en venta"
 * porque el escáner se quedaba con el máximo entre la página y el contador previo del disco.
 * Si la página informa su total, ese total manda; si no, se mantiene el comportamiento anterior.
 */
const { test, describe } = require('node:test');
const assert = require('node:assert');
const DiscogsParser = require('../discogs-match-extension/js/domain/discogs-parser.js');
const ScanPlan = require('../discogs-match-extension/js/domain/scan-plan.js');

const fakeDoc = text => ({ querySelector: sel => (sel === '.pagination_total' && text !== null ? { textContent: text } : null) });

describe('total de copias informado por la página', () => {
  test('parsePaginationTotal lee "X – Y de N" en español e inglés', () => {
    assert.strictEqual(DiscogsParser.parsePaginationTotal(fakeDoc('1 – 10 de 10')), 10);
    assert.strictEqual(DiscogsParser.parsePaginationTotal(fakeDoc('\n 0 – 0 de 0 \n')), 0);
    assert.strictEqual(DiscogsParser.parsePaginationTotal(fakeDoc('1 – 100 of 1,250')), 1250);
    assert.strictEqual(DiscogsParser.parsePaginationTotal(fakeDoc(null)), null);
    assert.strictEqual(DiscogsParser.parsePaginationTotal(fakeDoc('Página 1')), null);
  });

  test('con total exacto de la página, un contador viejo no lo pisa (y puede bajar)', () => {
    const item = { forSaleCount: 1 };
    ScanPlan.applyScanResult(item, { listings: [], totalWorldListings: 0, worldCountExact: true });
    assert.strictEqual(item.totalWorldListings, 0);
    assert.strictEqual(item.forSaleCount, 0);
    assert.strictEqual(item.isBlockedByShipping, false);
    assert.strictEqual(item.unshippableCount, 0);
  });

  test('sin total exacto se mantiene el máximo con el contador previo', () => {
    assert.strictEqual(ScanPlan.effectiveWorldCount({ forSaleCount: 4 }, { listings: [], totalWorldListings: 1 }), 4);
    assert.strictEqual(ScanPlan.effectiveWorldCount({ forSaleCount: 4 }, { listings: [{}, {}], totalWorldListings: 2, worldCountExact: true }), 2);
  });
});
