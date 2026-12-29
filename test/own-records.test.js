const { test } = require('node:test');
const assert = require('node:assert');

global.window = global;
global.WantlistSync = require('../discogs-match-extension/js/domain/wantlist-sync.js');
global.filterEngine = require('../discogs-match-extension/js/domain/filter-engine.js').filterEngine;
const OwnRecords = require('../discogs-match-extension/js/domain/own-records.js');

const raw = (id, artist, title, { date = '', master = 0 } = {}) => ({ id, date_added: date, basic_information: { id, title, master_id: master, thumb: `t${id}.jpg`, artists: [{ name: artist }] } });
const wants = [raw(1, 'Björk', 'Post', { date: '2026-01-01T10:00:00-08:00', master: 900 }), raw(2, 'Alice Coltrane', 'Journey', { date: '2026-12-01T10:00:00-08:00' })];
const owned = [raw(3, 'Aphex Twin', 'Drukqs', { date: '2026-06-01T10:00:00-08:00' }), raw(2, 'Alice Coltrane', 'Journey', { date: '2026-12-02T10:00:00-08:00' })];

test('junta la lista y la colección sin repetir: favoritos primero y después lo último que agregaste', () => {
  const own = OwnRecords.merge(wants, owned, new Set(['1']));
  assert.deepStrictEqual(own.map(r => [r.id, r.where]), [[1, 'list'], [2, 'collection'], [3, 'collection']]);
  assert.strictEqual(own[0].image, 't1.jpg');
});

test('la página de quiénes lo tienen: la del disco con todas sus ediciones si Discogs las junta; si no, la de esa edición', () => {
  const own = OwnRecords.merge(wants, owned, new Set());
  assert.deepStrictEqual(own.find(r => r.id === 1).page, { kind: 'master', id: 900 });
  assert.deepStrictEqual(own.find(r => r.id === 3).page, { kind: 'release', id: 3 });
});

test('busca por artista y título, sin tildes ni orden; sin texto están todos; sin colección, solo la lista', () => {
  const own = OwnRecords.merge(wants, owned, new Set());
  assert.deepStrictEqual(OwnRecords.find(own, 'post bjork').map(r => r.id), [1]);
  assert.deepStrictEqual(OwnRecords.find(own, 'nada').map(r => r.id), []);
  assert.strictEqual(OwnRecords.find(own, '  ').length, 3);
  assert.deepStrictEqual(OwnRecords.merge(wants, null, new Set()).map(r => r.id), [2, 1]);
});
