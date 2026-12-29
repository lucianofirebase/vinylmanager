const { test } = require('node:test');
const assert = require('node:assert');
global.Recommendations = require('../discogs-match-extension/js/domain/recommendations.js');
const SharedTaste = require('../discogs-match-extension/js/domain/shared-taste.js');

const record = (id, artist, title, more = {}) => ({ id, basic_information: { id, title, master_id: 0, year: 1999, artists: [{ name: artist }], labels: [{ name: 'Sello ' + id, catno: 'C' + id }], styles: ['House'], formats: [{ name: 'Vinyl' }], cover_image: 'https://i.discogs.com/' + id + '.jpg', ...more } });
const mine = [1, 2, 3, 4, 5, 6].map(n => record(n, 'Mío ' + n, 'Disco ' + n));
const person = (shared, ...others) => [...mine.slice(0, shared), ...others];

test('solo cuentan quienes comparten 3 discos o más; también en otra edición, y cada disco una vez', () => {
  const own = [...mine.slice(0, 5), record(6, 'Mío 6', 'Disco 6', { master_id: 66 })];
  const other = (id) => record(id, 'Mío 6', 'Disco 6', { master_id: 66 });
  const people = [person(4), person(2), [...person(1), other(601), other(602)], [...person(2), other(601)]];
  assert.deepStrictEqual(SharedTaste.closeTo(people, own).map(p => [p.shared, p.albums]), [[4, 4], [3, 3]]);
});

test('dos discos distintos con el mismo nombre no son uno: ni se suman las personas ni cuentan como compartidos', () => {
  const untitled = (id) => record(id, 'Unknown Artist', 'Untitled');
  const people = SharedTaste.closeTo([person(3, untitled(500)), person(3, untitled(900))], mine);
  assert.deepStrictEqual(SharedTaste.rank({ people, mine }), []);
  assert.deepStrictEqual(SharedTaste.closeTo([person(2, untitled(500))], [...mine, untitled(900)]), []);
});

test('recomienda lo que tienen dos o más y vos no; dice cuántas personas y cuánto comparte la más parecida', () => {
  const a = record(50, 'Raro', 'Uno'), b = record(51, 'Raro Dos', 'Dos'), alone = record(52, 'Solo', 'Tres');
  const recos = SharedTaste.rank({ people: SharedTaste.closeTo([person(5, a, b, alone), person(3, a), person(4, a, b)], mine), mine });
  assert.deepStrictEqual(recos.map(r => [r.id, r.reasons]), [[50, [{ kind: 'people', n: 3, shared: 5 }]], [51, [{ kind: 'people', n: 2, shared: 5 }]]]);
  assert.deepStrictEqual({ ...recos[0], reasons: 0, score: 0 }, { id: 50, title: 'Uno', artist: 'Raro', year: 1999, country: '', image: 'https://i.discogs.com/50.jpg', label: 'Sello 50', catno: 'C50', formats: 'Vinyl', styles: ['House'], want: null, have: null, reasons: 0, score: 0 });
});

test('pesa más lo de quien se te parece más, contando cuánto se le leyó', () => {
  const near = record(60, 'Cerca', 'Uno'), far = record(61, 'Lejos', 'Dos');
  const filler = Array.from({ length: 200 }, (_, i) => record(1000 + i, 'Relleno ' + i, 'R' + i));
  const people = SharedTaste.closeTo([person(6, near), person(6, near), person(6, far, ...filler), person(6, far, ...filler.map((_, i) => record(2000 + i, 'Otro ' + i, 'O' + i)))], mine);
  assert.deepStrictEqual(SharedTaste.rank({ people, mine }).map(r => r.id), [60, 61]);
});

test('junta las ediciones y muestra la que más tienen; solo vinilos; el disco de partida no', () => {
  const first = record(70, 'Czital', 'Picnic', { master_id: 9 }), repress = record(71, 'Czital', 'Picnic', { master_id: 9 });
  const cd = record(72, 'En CD', 'Uno', { formats: [{ name: 'CD' }] }), start = record(73, 'Partida', 'Uno', { master_id: 33 });
  const people = SharedTaste.closeTo([person(3, first, cd, start), person(3, repress, cd, start), person(3, repress, cd, start)], mine);
  assert.deepStrictEqual(SharedTaste.rank({ people, mine, from: { kind: 'master', id: 33 } }).map(r => [r.id, r.reasons[0].n]), [[71, 3]]);
  assert.deepStrictEqual(SharedTaste.rank({ people, mine, from: { kind: 'release', id: 73 } }).map(r => r.id), [71], 'por edición: el disco entero');
  // La edición de partida puede no estar entre lo leído, o haber dos del mismo disco en una colección.
  const again = record(74, 'Partida', 'Uno', { master_id: 33 });
  const both = SharedTaste.closeTo([person(3, start, again), person(3, again)], mine), unseen = SharedTaste.closeTo([person(3, again), person(3, again)], mine);
  assert.deepStrictEqual(SharedTaste.rank({ people: both, mine, from: { kind: 'release', id: 73 } }), []);
  assert.deepStrictEqual(SharedTaste.rank({ people: unseen, mine, from: { kind: 'release', id: 73, title: 'Partida - Uno' } }), []);
});

test('no más de 3 del mismo artista, y nada que ya tengas en otra edición', () => {
  const many = [1, 2, 3, 4, 5].map(n => record(80 + n, 'Repetida (2)', 'EP ' + n, { labels: [{ name: 'L' + n }] })), again = record(90, 'Mío 6', 'Disco 6');
  const people = SharedTaste.closeTo([person(3, ...many, again), person(3, ...many, again)], mine);
  const recos = SharedTaste.rank({ people, mine });
  assert.strictEqual(recos.length, 3);
  assert.strictEqual(recos[0].artist, 'Repetida');
  const comps = [1, 2, 3, 4, 5].map(n => record(200 + n, 'Various', 'Comp ' + n, { labels: [{ name: 'Not On Label' }] }));
  assert.strictEqual(SharedTaste.rank({ people: SharedTaste.closeTo([person(3, ...comps), person(3, ...comps)], mine), mine }).length, 5, '"Various" no es un artista');
});

test('límite de gente: lo que no se sabe no pasa; sin límite, pasa todo', () => {
  const list = [{ want: 10, have: 200 }, { want: 201, have: 5 }, { want: null, have: null }];
  assert.deepStrictEqual(SharedTaste.within(list, 200), [list[0]]);
  assert.deepStrictEqual(SharedTaste.within(list, 0), list);
});
