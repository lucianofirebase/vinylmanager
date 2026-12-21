const { test } = require('node:test');
const assert = require('node:assert');
require('./helpers/i18n.js');
const WantlistSync = require('../discogs-match-extension/js/domain/wantlist-sync.js');

const W = (...ids) => ids.map(id => ({ id }));

test('diff: nuevos y quitados por id', () => {
  const { added, removed } = WantlistSync.diff(W(1, 2, 99), W(1, 2, 3));
  assert.deepStrictEqual(added.map(w => w.id), [3]);
  assert.deepStrictEqual(removed.map(w => w.id), [99]);
});

test('progressText: total conocido o no', () => {
  assert.strictEqual(WantlistSync.progressText(200, 312), 'Descargando… 200 de 312');
  assert.strictEqual(WantlistSync.progressText(0, 0), 'Descargando… 0 de ?');
});

test('summaryText: primera carga, cambios y sin cambios', () => {
  assert.strictEqual(WantlistSync.summaryText([], W(1)), 'Lista cargada: 1 disco.');
  assert.strictEqual(WantlistSync.summaryText(W(1, 2, 99), W(1, 2, 3)), 'Lista actualizada: 3 discos (+1 nuevo, −1 quitado).');
  assert.strictEqual(WantlistSync.summaryText(W(1), W(1, 2, 3)), 'Lista actualizada: 3 discos (+2 nuevos).');
  assert.strictEqual(WantlistSync.summaryText(W(1, 2), W(1, 2)), 'Lista actualizada: 2 discos, sin cambios.');
});

// ── Orden por fecha en que se agregó cada disco ──
const D = (id, dateAdded) => ({ id, dateAdded });

test('fromApiItem guarda la fecha en que se agregó el disco (date_added de la API)', () => {
  const w = WantlistSync.fromApiItem({ id: 7, date_added: '2024-05-01T10:00:00-07:00', basic_information: { title: 'Parallel Lines', artists: [{ name: 'Blondie' }], year: 1978 } });
  assert.strictEqual(w.id, 7);
  assert.strictEqual(w.title, 'Parallel Lines');
  assert.strictEqual(w.artist, 'Blondie');
  assert.strictEqual(w.dateAdded, '2024-05-01T10:00:00-07:00');
  assert.strictEqual(WantlistSync.fromApiItem({ id: 8 }).dateAdded, '');
});

test('sortWants: últimos agregados primero, los más viejos primero, o como vino; sin fecha al final', () => {
  const wants = [D(1, '2023-01-01T00:00:00Z'), D(2, ''), D(3, '2025-03-01T00:00:00Z'), D(4, '2024-06-01T00:00:00Z'), D(5, undefined)];
  assert.deepStrictEqual(WantlistSync.sortWants(wants, 'added-desc').map(w => w.id), [3, 4, 1, 2, 5]);
  assert.deepStrictEqual(WantlistSync.sortWants(wants, 'added-asc').map(w => w.id), [1, 4, 3, 2, 5]);
  assert.deepStrictEqual(WantlistSync.sortWants(wants, 'discogs').map(w => w.id), [1, 2, 3, 4, 5]);
  assert.deepStrictEqual(wants.map(w => w.id), [1, 2, 3, 4, 5], 'no reordena la lista original');
});

test('fillDatesAdded completa la fecha de los discos guardados sin pisar las que ya tienen', () => {
  const current = [D(1, ''), D(2, '2020-01-01T00:00:00Z'), D(3)];
  WantlistSync.fillDatesAdded(current, [D(1, '2024-01-01T00:00:00Z'), D(2, '2099-01-01T00:00:00Z'), D(9, '2024-02-02T00:00:00Z')]);
  assert.deepStrictEqual(current.map(w => w.dateAdded), ['2024-01-01T00:00:00Z', '2020-01-01T00:00:00Z', undefined]);
});

test('displayNames: separa "Artista - Título" y limpia lo del mercado', () => {
  assert.deepStrictEqual(WantlistSync.displayNames({ title: 'Título del Disco', artist: 'Banda - Disco Azul (Sello) 3 en venta desde $10' }), { artist: 'Banda', title: 'Disco Azul' });
  assert.deepStrictEqual(WantlistSync.displayNames({ title: 'Real', artist: 'Banda 2 for sale from €5' }), { artist: 'Banda', title: 'Real' });
  assert.deepStrictEqual(WantlistSync.displayNames({ title: '', artist: 'Solo artista' }), { artist: 'Solo artista', title: '' });
  assert.deepStrictEqual(WantlistSync.displayNames({}), { artist: '', title: '' });
});
