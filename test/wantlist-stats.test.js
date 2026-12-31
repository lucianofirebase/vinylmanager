require('./helpers/i18n.js');
/**
 * WantlistStats.compute: números de la pestaña "Estadísticas" (precio por disco, total de la lista,
 * países, estados Goldmine, favoritos, copia única y tienda con más discos).
 */
const { test, describe } = require('node:test');
const assert = require('node:assert');
require('../discogs-match-extension/js/domain/discogs-parser.js');
require('../discogs-match-extension/js/domain/listing-price.js');
const WantlistStats = require('../discogs-match-extension/js/domain/wantlist-stats.js');

const toUSD = (l) => l.priceVal * ({ USD: 1, EUR: 2 }[l.currency] || 1);
const L = (releaseId, priceVal, extra = {}) => ({ releaseId, priceVal, currency: 'USD', sellerName: 's1', shipsFrom: 'Germany', mediaCondition: 'NM', ...extra });

describe('WantlistStats.compute', () => {
  const wants = [
    { id: 1, title: 'A', isPriority: true },
    { id: 2, title: 'B' },
    { id: 3, title: 'C', isPriority: true },
    { id: 4, title: 'D' }
  ];
  const listings = [
    L(1, 30, { sellerName: 's1' }),
    L(1, 10, { currency: 'EUR', sellerName: 's2', shipsFrom: 'Spain', mediaCondition: 'Very Good Plus (VG+)' }), // 20 USD
    L(2, 8, { sellerName: 's1', mediaCondition: 'VG' }),
    L(4, 70, { sellerName: 'S1', mediaCondition: 'raro' }),
    L(99, 5), // no está en la lista
    L(2, 0) // sin precio
  ];
  const sellers = [
    { name: 's2', shipsFrom: 'Spain', listings: [listings[1]], totalPrice: 15 },
    { name: 's1', shipsFrom: 'Germany', currency: 'USD', listings: [listings[0], listings[2], listings[3]], subtotal: 108, estimatedShipping: 12, totalPrice: 120 }
  ];
  const s = WantlistStats.compute({ wants, listings, sellers, toUSD });

  test('copia más barata por disco, total y mediana', () => {
    assert.strictEqual(s.copies, 4);
    assert.deepStrictEqual(s.releases.map(r => [r.want.id, r.priceUSD, r.copies]), [[2, 8, 2], [1, 20, 2], [4, 70, 1]], 'del 2 hay dos copias, aunque una no tenga precio');
    assert.deepStrictEqual(s.price, { releases: 3, totalUSD: 98, minUSD: 8, medianUSD: 20, maxUSD: 70 });
  });

  test('histograma de precios por tramos', () => {
    assert.deepStrictEqual(s.priceBuckets.map(b => b.count), [1, 0, 1, 0, 1]);
    assert.strictEqual(s.priceBuckets[4].toUSD, Infinity);
  });

  test('países: discos distintos y tiendas (sin distinguir mayúsculas)', () => {
    assert.deepStrictEqual(s.countries, [
      { country: 'Germany', releases: 3, sellers: 1 },
      { country: 'Spain', releases: 1, sellers: 1 }
    ]);
  });

  test('estados Goldmine (texto largo o código) y copias VG+ o mejor', () => {
    assert.deepStrictEqual(s.conditions, [{ grade: 'NM', count: 1 }, { grade: 'VG+', count: 1 }, { grade: 'VG', count: 1 }]);
    assert.strictEqual(s.goodCopies, 2);
    assert.strictEqual(s.ungraded, 1);
  });

  test('favoritos disponibles, copia única y tienda con más discos', () => {
    assert.strictEqual(s.favorites.total, 2);
    assert.deepStrictEqual(s.favorites.available.map(r => r.want.id), [1]);
    assert.deepStrictEqual(s.singleCopy.map(r => r.want.id), [4]);
    const { listings, ...top } = s.topSeller;
    assert.deepStrictEqual(top, { name: 's1', shipsFrom: 'Germany', count: 3, currency: 'USD', subtotal: 108, shipping: 12 });
    assert.deepStrictEqual(listings.map(l => l.releaseId), [1, 2, 4]);
  });

  test('sin datos: todo en cero, sin errores', () => {
    const e = WantlistStats.compute({});
    assert.deepStrictEqual(e.price, { releases: 0, totalUSD: 0, minUSD: 0, medianUSD: 0, maxUSD: 0 });
    assert.strictEqual(e.topSeller, null);
    assert.deepStrictEqual(e.countries, []);
  });

  test('mediana con cantidad par de discos', () => {
    const r = WantlistStats.compute({ wants: [{ id: 1 }, { id: 2 }], listings: [L(1, 10), L(2, 30)], toUSD });
    assert.strictEqual(r.price.medianUSD, 20);
  });
});

test('precios con el filtro de estado: una copia Poor a 0,50 no es el precio del disco; los conteos usan todas', () => {
  const wants = [{ id: 1, title: 'A' }, { id: 2, title: 'B', isPriority: true }];
  const listings = [
    L(1, 0.5, { mediaCondition: 'P', sellerName: 'dustoff' }),
    L(1, 12, { mediaCondition: 'VG+' }),
    L(1, 20, { mediaCondition: 'M', sellerName: 's2' }),
    L(2, 3, { mediaCondition: 'F' })
  ];
  const good = new Set(['M', 'NM', 'VG+']);
  const st = WantlistStats.compute({ wants, listings, toUSD, acceptsCopy: l => good.has(l.mediaCondition) });
  assert.deepStrictEqual(st.releases.map(r => [r.listing.releaseId, r.priceUSD, r.copies]), [[1, 12, 2]], 'B solo tiene una copia F: sin precio');
  assert.strictEqual(st.price.totalUSD, 12);
  assert.strictEqual(st.price.minUSD, 12);
  assert.strictEqual(st.favorites.available.length, 0);
  assert.strictEqual(st.singleCopy.length, 0, 'A tiene 2 copias en buen estado');
  assert.strictEqual(st.copies, 4, 'el mercado cuenta todas las copias');
  assert.strictEqual(st.conditions.reduce((s, c) => s + c.count, 0), 4);
  const all = WantlistStats.compute({ wants, listings, toUSD });
  assert.strictEqual(all.price.minUSD, 0.5, 'sin filtro: como antes');
});
