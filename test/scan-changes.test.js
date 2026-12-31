/** Qué cambió entre dos escaneos: solo cambios reales, nunca por discos que no se leyeron bien. */
const { test } = require('node:test');
const assert = require('node:assert');
require('../discogs-match-extension/js/domain/listing-price.js');
const ScanChanges = require('../discogs-match-extension/js/domain/scan-changes.js');

const L = (releaseId, listingId, priceVal, extra = {}) => ({ releaseId, listingId, priceVal, currency: 'EUR', sellerName: 'a', mediaCondition: 'VG+', sleeveCondition: 'VG', ...extra });
const W = (id, extra = {}) => ({ id, scanPartial: false, ...extra });
const snap = (listings, wants, country = 'Uruguay') => JSON.parse(JSON.stringify(ScanChanges.snapshot({ listings, wants, country, at: 5 })));
const diff = (before, after, wantsBefore = [W(1)], wantsAfter = wantsBefore) =>
  ScanChanges.compare(snap(before, wantsBefore), { listings: after, wants: wantsAfter, country: 'uruguay ' });
const ids = (list) => list.map(l => String(l.listingId));

test('copias nuevas, rebajas, las que ya no están y discos que aparecieron', () => {
  const wants = [W(1), W(2), W(3)];
  const d = diff([L(1, '10', 20), L(1, '11', 30), L(2, '20', 9)], [L(1, '10', 15.5), L(1, '12', 40), L(2, '20', 9), L(3, '30', 7)], wants);
  assert.deepStrictEqual(ids(d.added), ['12', '30']);
  assert.deepStrictEqual(d.drops.map(x => [x.listing.listingId, x.before]), [['10', 20]]);
  assert.deepStrictEqual(d.gone.map(g => [g.releaseId, g.priceVal, g.sellerName]), [['1', 30, 'a']]);
  assert.deepStrictEqual(d.appeared, ['3']);
  assert.deepStrictEqual([d.compared, d.skipped, d.since], [3, 0, 5]);
  assert.deepStrictEqual(d.byListing.get('10'), { kind: 'drop', before: 20 });
  assert.deepStrictEqual(d.byListing.get('30'), { kind: 'new' });
  assert.strictEqual(d.byListing.has('20'), false);
});

test('no es rebaja: precio igual o más caro, otra moneda, o precio que no se leyó', () => {
  const d = diff([L(1, '1', 10), L(1, '2', 10), L(1, '3', 10), L(1, '4', 10)], [L(1, '1', 10), L(1, '2', 12), L(1, '3', 5, { currency: 'USD' }), L(1, '4', 0)]);
  assert.deepStrictEqual([d.drops.length, d.added.length, d.gone.length], [0, 0, 0]);
});

test('disco que no se leyó bien en alguno de los dos escaneos: no se compara', () => {
  for (const bad of [{ scanFailed: true }, { scanPartial: true }, { scanPartial: undefined, totalWorldListings: 251 }]) {
    const wants = [W(1), W(2)], broken = [W(1, bad), W(2)];
    const now = diff([L(1, '1', 10)], [], wants, broken);
    assert.deepStrictEqual([now.gone.length, now.skipped, now.compared], [0, 1, 1], JSON.stringify(bad));
    const before = diff([], [L(1, '1', 10)], broken, wants);
    assert.deepStrictEqual([before.added.length, before.appeared.length, before.skipped], [0, 0, 1], JSON.stringify(bad));
  }
  assert.strictEqual(diff([L(1, '', 10)], [L(1, '5', 10)], [W(1), W(2)]).added.length, 0, 'copia sin número de publicación');
});

test('disco sumado a la lista o quitado de ella: sus copias no son novedad', () => {
  const d = diff([L(1, '1', 10), L(9, '9', 10)], [L(1, '1', 10), L(2, '2', 5)], [W(1), W(9)], [W(1), W(2)]);
  assert.deepStrictEqual([d.added.length, d.appeared.length, d.gone.length, d.skipped], [0, 0, 0, 0]);
});

test('copia republicada igual no es cambio; con otro precio o estado, sí', () => {
  const same = diff([L(1, '1', 10), L(1, '2', 10)], [L(1, '8', 10), L(1, '2', 10)]);
  assert.deepStrictEqual([same.added.length, same.gone.length], [0, 0]);
  const one = diff([L(1, '1', 10)], [L(1, '8', 10), L(1, '9', 10)]);
  assert.deepStrictEqual([one.added.length, one.gone.length], [1, 0], 'una republicada y una nueva');
  for (const change of [{ priceVal: 8 }, { mediaCondition: 'NM' }, { sellerName: 'b' }]) {
    const d = diff([L(1, '1', 10)], [L(1, '8', 10, change)]);
    assert.deepStrictEqual([d.added.length, d.gone.length], [1, 1], JSON.stringify(change));
  }
});

test('sin escaneo anterior, con otro país o sin nada comparable: no hay comparación', () => {
  const now = { listings: [L(1, '1', 10)], wants: [W(1)], country: 'Uruguay' };
  assert.strictEqual(ScanChanges.compare(null, now), null);
  assert.strictEqual(ScanChanges.compare(snap([], [W(1)], 'Spain'), now), null);
  assert.strictEqual(ScanChanges.compare(snap([], [W(1)], null), now), null);
  assert.strictEqual(ScanChanges.compare(snap([], [W(2)]), now), null);
});

test('sin precio leído no hay novedad, y si ya no está no se dice que valía 0', () => {
  const lost = diff([L(1, '1', 10), L(2, '9', 8)], [L(1, '1', null), L(1, '2', null), L(2, '9', 8)], [W(1), W(2), W(3)]);
  assert.deepStrictEqual([lost.drops.length, lost.added.length, lost.gone.length], [0, 0, 0]);
  assert.deepStrictEqual(diff([], [L(3, '30', null)], [W(3)]).appeared, []);
  assert.deepStrictEqual(diff([L(1, '1', null), L(1, '2', 9)], [L(1, '2', 9)]).gone.map(g => g.priceVal), [null]);
  assert.deepStrictEqual(diff([L(1, '1', 20, { currency: null }), L(1, '2', 9)], [L(1, '2', 9)]).gone.map(g => g.priceVal), [null], 'sin moneda tampoco');
});
