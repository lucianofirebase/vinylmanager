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
