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
