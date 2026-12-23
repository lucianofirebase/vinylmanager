const { test } = require('node:test');
const assert = require('node:assert');
const R = require('../discogs-match-extension/js/domain/recommendations.js');

const rec = (id, artist, title, label, styles = ['House']) => ({ basic_information: { id, title, artists: [].concat(artist).map(name => ({ name })), labels: [].concat(label).map(name => ({ name, catno: 'X' })), styles } });
const hit = (id, title, label, extra = {}) => ({ id, type: 'release', title, label: [].concat(label), style: ['House'], community: { want: 10, have: 5 }, ...extra });
const wants = [rec(1, 'Swayzak', 'Snowboarding', 'Pagan'), rec(2, 'Swayzak', 'Himawari', 'Medicine'), rec(3, 'Wallace (13)', 'Papertrip', 'Rhythm Section'), rec(4, 'Various', 'Comp', 'Not On Label')];

test('gustos: cuenta por disco; sin "Various" ni "Not On Label"; el favorito pesa doble en qué se busca primero', () => {
  const taste = R.tasteOf(wants, new Set(['3']));
  assert.deepStrictEqual([...taste.artists.values()].map(a => [a.name, a.n]), [['Swayzak', 2], ['Wallace (13)', 1]]);
  assert.deepStrictEqual([...taste.labels.keys()], ['pagan', 'medicine', 'rhythm section']);
  assert.deepStrictEqual(R.queriesFor(taste).slice(0, 3), [{ kind: 'artist', name: 'Swayzak' }, { kind: 'artist', name: 'Wallace (13)' }, { kind: 'label', name: 'Rhythm Section' }]);
});

test('no recomienda lo que ya está, en ninguna edición, ni otro artista de nombre parecido', () => {
  const taste = R.tasteOf(wants);
  const have = [...wants, rec(50, 'Swayzak', 'Dirty Dancing', 'K7')];
  const ids = (items) => R.rank({ taste, items, have }).map(r => r.id);
  assert.deepStrictEqual(ids([hit(1, 'Swayzak - Snowboarding', 'Pagan')]), [], 'la misma');
  assert.deepStrictEqual(ids([hit(99, 'Swayzak - Snowboarding', 'Otro')]), [], 'otra edición de algo de la lista');
  assert.deepStrictEqual(ids([hit(98, 'Swayzak* - Dirty Dancing', 'Otro')]), [], 'otra edición de algo de la colección');
  assert.deepStrictEqual(ids([hit(97, 'Wallace (2) - Otro', 'Otro')]), [], 'otro Wallace');
  assert.deepStrictEqual(ids([hit(96, 'Swayzak Tribute - X', 'Otro')]), []);
  assert.deepStrictEqual(ids([hit(95, 'Swayzak - Nuevo', 'Otro', { user_data: { in_collection: true } })]), []);
  assert.deepStrictEqual(ids([hit(94, 'Nadie - Snowboarding', 'Pagan')]), [94], 'mismo título de otro artista sí');
});

test('dice por qué con la cuenta real; junta ediciones y deja la más buscada', () => {
  const out = R.rank({ taste: R.tasteOf(wants), have: wants, items: [
    hit(10, 'Swayzak - Bueno', 'Medicine', { community: { want: 3, have: 1 } }), hit(11, 'Swayzak - Bueno', 'Medicine', { community: { want: 90, have: 1 } }),
    hit(12, 'Nadie - Del Sello', 'Pagan'), hit(13, 'Swayzak & Otro - Juntos', 'X')] });
  assert.deepStrictEqual(out.map(r => r.id), [11, 13, 12]);
  assert.deepStrictEqual(out[0].reasons, [{ kind: 'artist', name: 'Swayzak', n: 2 }, { kind: 'label', name: 'Medicine', n: 1 }]);
  assert.deepStrictEqual(out[2].reasons, [{ kind: 'label', name: 'Pagan', n: 1 }]);
});

test('por el sello solo, tiene que ser de un estilo de la lista; y no más de 3 del mismo artista', () => {
  const taste = R.tasteOf(wants);
  assert.deepStrictEqual(R.rank({ taste, have: wants, items: [hit(20, 'Nadie - Polka', 'Pagan', { style: ['Polka'] })] }), []);
  const many = Array.from({ length: 9 }, (_, i) => hit(30 + i, `Swayzak - N${i}`, 'S' + i));
  assert.strictEqual(R.rank({ taste, have: wants, items: many }).length, 3);
});
