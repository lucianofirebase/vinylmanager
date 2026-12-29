const { test, describe } = require('node:test');
const assert = require('node:assert');
const { FilterEngine } = require('../discogs-match-extension/js/domain/filter-engine.js');

const S = (name, shipsFrom, listings, extra = {}) => ({ name, shipsFrom, rating: 100, listings, totalPrice: 10, currency: 'USD', ...extra });
const L = (releaseId, mediaCondition = 'VG+', extra = {}) => ({ releaseId, mediaCondition, ...extra });
const names = (list) => list.map(s => s.name);
const BASE = { minMatches: 1, minRating: 0 };

describe('FilterEngine.applyFilters (lógica de la grilla de resultados)', () => {
  test('Europa compara el país exacto (no por coincidencia parcial)', () => {
    const sellers = [S('a', 'Germany', [L(1)]), S('b', 'Germanyx', [L(1)]), S('c', 'Denmark', [L(1)])];
    assert.deepStrictEqual(names(FilterEngine.applyFilters(sellers, { ...BASE, country: 'Europe' })), ['a', 'c']);
  });

  test('un país acepta los alias de countryConfig', () => {
    const sellers = [S('a', 'USA', [L(1)]), S('b', 'United States', [L(1)]), S('c', 'Canada', [L(1)])];
    const countryConfig = { 'United States': { aliases: ['USA'] } };
    assert.deepStrictEqual(names(FilterEngine.applyFilters(sellers, { ...BASE, country: 'United States', countryConfig })), ['a', 'b']);
  });

  test('condición mínima recorta displayListings y aplica minMatches sobre lo que queda', () => {
    const s = S('a', 'Spain', [L(1, 'NM'), L(2, 'VG')]);
    assert.deepStrictEqual(names(FilterEngine.applyFilters([s], { ...BASE, minMatches: 2, minCondRank: 5 })), []);
    assert.strictEqual(s.displayListings.length, 1);
  });

  test('el caché de ASP se aplica salvo que haya política oficial de envío gratis', () => {
    const plain = S('a', 'Spain', [L(1)]);
    const official = S('b', 'Spain', [L(1)], { shippingPolicy: { freeShipping: true, freeShippingMinimum: 50 } });
    const resolver = () => ({ amount: 99 });
    FilterEngine.applyFilters([plain, official], { ...BASE, aspCacheResolver: resolver });
    assert.strictEqual(plain.freeShippingThreshold.amount, 99);
    assert.strictEqual(official.freeShippingThreshold, undefined);
  });

  test('"Envía a mi país" saca las de envío estimado y las que no envían; no saber no las saca', () => {
    const sellers = ['ships', 'no_ships', 'unknown', 'loading'].map(n => S(n, 'Spain', [L(1)])).concat(S('estimada', 'Spain', [L(1)], { isShippingEstimated: true }));
    const shippingStateOf = (s) => (s.name === 'estimada' ? 'ships' : s.name);
    assert.deepStrictEqual(names(FilterEngine.applyFilters(sellers, { ...BASE, hasShipping: true, shippingStateOf })), ['ships', 'unknown', 'loading']);
    assert.strictEqual(FilterEngine.applyFilters(sellers, { ...BASE, hasShipping: false, shippingStateOf }).length, 5);
    assert.strictEqual(FilterEngine.applyFilters(sellers, { ...BASE, hasShipping: true }).length, 4);
  });
});

describe('FilterEngine.sortSellers', () => {
  test('price-asc normaliza por tipo de cambio y no muta la lista original', () => {
    const eur = S('eur', 'Spain', [L(1)], { totalPrice: 10, currency: 'EUR' });
    const uyu = S('uyu', 'Uruguay', [L(1)], { totalPrice: 300, currency: 'UYU' });
    const list = [eur, uyu];
    const map = { EUR: { rate: 1.1 }, UYU: { rate: 0.025 } };
    assert.deepStrictEqual(names(FilterEngine.sortSellers(list, 'price-asc', map)), ['uyu', 'eur']);
    assert.deepStrictEqual(names(list), ['eur', 'uyu']);
  });

  test('matches-desc: más coincidencias primero, después menor precio', () => {
    const a = S('a', 'X', [L(1)], { totalPrice: 5 });
    const b = S('b', 'X', [L(1), L(2)], { totalPrice: 50 });
    const c = S('c', 'X', [L(1)], { totalPrice: 3 });
    assert.deepStrictEqual(names(FilterEngine.sortSellers([a, b, c], 'matches-desc')), ['b', 'c', 'a']);
  });

  test('free-unlocked: desbloqueados primero, después los más cerca del umbral, al final los sin umbral', () => {
    const P = (price) => L(price, 'M', { priceVal: price });
    const sinUmbral = S('sin-umbral', 'X', [P(10), P(10), P(10)]);
    const lejos = S('lejos', 'X', [P(10)], { freeShippingThreshold: { amount: 100, currency: 'USD' } });        // faltan 90
    const cerca = S('cerca', 'X', [P(40), P(40)], { freeShippingThreshold: { amount: 100, currency: 'USD' } }); // faltan 20
    const listoChico = S('listo-chico', 'X', [P(60)], { hasFreeShippingUnlocked: true });
    const listoGrande = S('listo-grande', 'X', [P(30), P(30)], { hasFreeShippingUnlocked: true });
    // Umbral en otra moneda: 100 EUR a 1.1 = 110 USD; lleva 100 USD → faltan 10.
    const eur = S('eur', 'X', [P(100)], { freeShippingThreshold: { amount: 100, currency: 'EUR' } });
    const order = FilterEngine.sortSellers([sinUmbral, lejos, cerca, listoChico, eur, listoGrande], 'free-unlocked', { EUR: { rate: 1.1 } });
    assert.deepStrictEqual(names(order), ['listo-grande', 'listo-chico', 'eur', 'cerca', 'lejos', 'sin-umbral']);
  });
});

test('estado mínimo: si la copia más barata no lo cumple, se usa otra copia del mismo disco que sí', () => {
  const vg = { releaseId: 935225, mediaCondition: 'VG', priceVal: 3.99 };
  const vgPlus = { releaseId: 935225, mediaCondition: 'VG+', priceVal: 4.99 };
  const otro = { releaseId: 1, mediaCondition: 'M', priceVal: 10 };
  const soloVg = { releaseId: 2, mediaCondition: 'VG', priceVal: 5 };
  const seller = { name: 'hhv', rating: 100, shipsFrom: 'Germany', listings: [otro, vg, soloVg], allCopies: [otro, vg, vgPlus, soloVg] };
  const out = FilterEngine.applyFilters([seller], { minMatches: 1, minRating: 0, minCondRank: FilterEngine.getConditionRank('VG+') });
  assert.strictEqual(out.length, 1);
  assert.deepStrictEqual(seller.displayListings, [otro, vgPlus]);
});

// Revisión de filtros (21/12): países como los escribe Discogs, favoritos y búsqueda con el estado mínimo,
// desempate en la misma moneda.
describe('filtros: origen, favoritos, búsqueda y orden', () => {
  const COUNTRY_CONFIG = { Spain: { aliases: ['spain', 'españa', 'es'] }, 'United Kingdom': { aliases: ['united kingdom', 'uk'] }, France: { aliases: ['france'] } };

  test('Europa: aclaraciones entre paréntesis y países europeos fuera de la UE', () => {
    const sellers = ['Spain (Canary Islands)', 'France (European Territory)', 'United Kingdom (Channel Islands)', 'Monaco', 'Ukraine', 'Moldova, Republic of', 'Bosnia-Herzegovina', 'Japan', 'Israel', 'Georgia']
      .map((c, i) => S('t' + i, c, [L(1)]));
    assert.deepStrictEqual(names(FilterEngine.applyFilters(sellers, { ...BASE, country: 'Europe' })), ['t0', 't1', 't2', 't3', 't4', 't5', 't6']);
  });

  test('un país incluye las tiendas que el selector agrupa bajo ese país', () => {
    const sellers = [S('a', 'Spain', [L(1)]), S('b', 'Spain (Canary Islands)', [L(1)]), S('c', 'United Kingdom (Channel Islands)', [L(1)])];
    assert.deepStrictEqual(names(FilterEngine.applyFilters(sellers, { ...BASE, country: 'Spain', countryConfig: COUNTRY_CONFIG })), ['a', 'b']);
    assert.deepStrictEqual(names(FilterEngine.applyFilters(sellers, { ...BASE, country: 'United Kingdom', countryConfig: COUNTRY_CONFIG })), ['c']);
    assert.strictEqual(FilterEngine.countryKeyOf('Spain (Canary Islands)', COUNTRY_CONFIG), 'Spain');
    assert.strictEqual(FilterEngine.countryKeyOf('Belgium', COUNTRY_CONFIG), 'Belgium');
  });

  test('favoritos: no cuenta un favorito cuya copia no llega al estado mínimo', () => {
    const vg = S('vg', 'Italy', [L(7, 'VG'), L(8, 'NM')]);
    const nm = S('nm', 'Italy', [L(7, 'NM')]);
    const out = FilterEngine.applyFilters([vg, nm], { ...BASE, minCondRank: FilterEngine.getConditionRank('VG+'), priorityOnly: true, priorityIds: [7] });
    assert.deepStrictEqual(names(out), ['nm']);
  });

  test('búsqueda: sin tildes ni mayúsculas, y solo en los discos que pasan el estado', () => {
    const wants = [{ id: 1, artist: 'Björk', title: 'Début' }, { id: 2, artist: 'Otro', title: 'Disco' }];
    const a = S('a', 'Italy', [L(1, 'NM')]);
    const b = S('b', 'Italy', [L(1, 'VG'), L(2, 'NM')]);
    const opts = { ...BASE, wants, minCondRank: FilterEngine.getConditionRank('VG+') };
    assert.deepStrictEqual(names(FilterEngine.applyFilters([a, b], { ...opts, searchQuery: 'bjork' })), ['a']);
    assert.deepStrictEqual(names(FilterEngine.applyFilters([a, b], { ...opts, searchQuery: 'DEBUT' })), ['a']);
  });

  test('orden por coincidencia: el desempate compara el total en la misma moneda', () => {
    const map = { EUR: { rate: 1.1 }, UYU: { rate: 0.025 } };
    const eur = S('eur', 'Italy', [L(1)], { totalPrice: 100, currency: 'EUR' });
    const uyu = S('uyu', 'Uruguay', [L(1)], { totalPrice: 1000, currency: 'UYU' });
    assert.deepStrictEqual(names(FilterEngine.sortSellers([eur, uyu], 'matches-desc', map)), ['uyu', 'eur']);
  });
});

describe('estado sin dato', () => {
  test('no tiene rango: no vale lo mismo que Fair ni que VG+', () => {
    assert.deepStrictEqual([null, undefined, '', 'raro'].map(c => FilterEngine.getConditionRank(c)), [null, null, null, null]);
    assert.ok(FilterEngine.getConditionRank('F') > FilterEngine.getConditionRank('P'));
    assert.deepStrictEqual(['any', 'VG+', 'F'].map(min => FilterEngine.isConditionAccepted(null, min)), [true, false, false]);
  });

  test('una copia sin estado no pasa un mínimo, aunque sea la más barata; con "Cualquiera" sí', () => {
    const unread = { releaseId: 1, mediaCondition: null, priceVal: 5 };
    const vgPlus = { releaseId: 1, mediaCondition: 'VG+', priceVal: 9 };
    const shown = (copies, min) => FilterEngine.applyFilters([{ name: 't', rating: 100, listings: [copies[0]], allCopies: copies }],
      { minMatches: 1, minRating: 0, minCondRank: min === 'any' ? 0 : FilterEngine.getConditionRank(min) }).map(x => x.displayListings.map(l => l.priceVal));
    assert.deepStrictEqual(shown([unread, vgPlus], 'VG+'), [[9]]);
    assert.deepStrictEqual(shown([unread], 'VG+'), []);
    assert.deepStrictEqual(shown([unread], 'any'), [[5]]);
  });
});

test('calificación: se lee entera, con punto o coma; lo que no es una calificación es null', () => {
  assert.deepStrictEqual([99.5, '99.5', '99,5', '99,5%', '99.5 %', 0, 100].map(v => FilterEngine.knownRating(v)), [99.5, 99.5, 99.5, 99.5, 99.5, 0, 100]);
  assert.deepStrictEqual([undefined, null, NaN, '', 'abc', 101, -1, '5% de 9'].map(v => FilterEngine.knownRating(v)), Array(8).fill(null));
  assert.deepStrictEqual(FilterEngine.shopRating({ rating: '99.6', ratingCount: '120' }), { rating: 99.6, ratingCount: 120 });
  assert.deepStrictEqual(FilterEngine.shopRating({ rating: null, ratingCount: 0 }), { rating: null, ratingCount: 0 });
  assert.deepStrictEqual(FilterEngine.shopRating({}), { rating: null, ratingCount: null });
});

test('una tienda sin calificación no pasa un mínimo ni gana el orden', () => {
  const shops = [null, 98.5, undefined, 100, NaN, 0].map((rating, i) => ({ name: 's' + i, rating, listings: [{ releaseId: 1 }] }));
  const names = (minRating) => FilterEngine.applyFilters(shops, { minMatches: 1, minRating }).map(s => s.name);
  assert.deepStrictEqual(names(98), ['s1', 's3']);
  assert.strictEqual(names(0).length, 6);
  assert.deepStrictEqual(FilterEngine.sortSellers(shops.slice(), 'rating-desc', {}).slice(0, 3).map(s => s.name), ['s3', 's1', 's5']);
});
