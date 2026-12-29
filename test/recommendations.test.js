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

// ── Qué buscar: artistas y sellos de la lista, nuevos o cualquiera; y el estilo ──
const kinds = (queries) => [...new Set(queries.map(q => q.kind))].join();
const yearly = (id, artist, title, label, styles, year) => { const w = rec(id, artist, title, label, styles); w.basic_information.year = year; return w; };

test('criterio: solo busca por lo que hace falta; sin nada de donde partir, no busca', () => {
  const taste = R.tasteOf(wants);
  const by = (artists, labels, style = '') => kinds(R.queriesFor(taste, { artists, labels, style }));
  assert.deepStrictEqual(['mine', 'new', 'any'].map(a => ['mine', 'new', 'any'].map(l => by(a, l))), [
    ['artist,label', 'artist', 'artist'],
    ['label', 'style', 'label,style'],
    ['label', 'artist,style', 'artist,label']]);
  assert.strictEqual(by('new', 'any', R.NEW_STYLES), 'label', 'por estilos de la lista no se llega a estilos nuevos');
  assert.strictEqual(by('new', 'new', R.NEW_STYLES), '');
  assert.deepStrictEqual(R.queriesFor(taste), R.queriesFor(taste, { artists: 'any', labels: 'any', style: '' }), 'sin elegir nada, como siempre');
});

test('por estilo busca también los años que más se repiten; con un estilo elegido, todo es de ese', () => {
  const list = [yearly(1, 'A', 'a', 'L', ['House'], 1997), yearly(2, 'B', 'b', 'L', ['House'], 1997), yearly(3, 'C', 'c', 'M', ['House', 'Dub'], 2001), yearly(4, 'D', 'd', 'M', ['Dub'], 0)];
  const taste = R.tasteOf(list);
  const both = R.queriesFor(taste, { artists: 'new', labels: 'new', style: '' });
  assert.deepStrictEqual(both.slice(0, 2), [{ kind: 'style', name: 'House' }, { kind: 'style', name: 'Dub' }]);
  assert.deepStrictEqual(both[2], { kind: 'style', name: 'House', year: 1997 });
  assert.ok(both.every(q => q.year !== 0));
  const dub = R.queriesFor(taste, { artists: 'new', labels: 'new', style: 'Dub' });
  assert.deepStrictEqual(dub, [{ kind: 'style', name: 'Dub' }, { kind: 'style', name: 'Dub', year: 2001 }]);
  assert.ok(R.queriesFor(taste, { artists: 'mine', labels: 'any', style: 'Dub' }).every(q => q.style === 'Dub'));
});

test('nuevos: que no estén en la lista ni en la colección; lo que no se puede saber no se da por nuevo', () => {
  const have = [...wants, rec(50, 'Solo En Colección', 'X', 'Sello Colección', ['Ambient'])];
  const ids = (criteria, items) => R.rank({ taste: R.tasteOf(wants), have, items, criteria: { artists: 'any', labels: 'any', style: '', ...criteria } }).map(r => r.id).sort((a, b) => a - b);
  const items = [
    hit(1000, 'Swayzak - Otro', 'Pagan'), hit(1001, 'Swayzak - Más', 'Desconocido'), hit(1002, 'Nadie - Del Sello', 'Pagan'), hit(1003, 'Nadie Dos - Suelto', 'Desconocido Dos'),
    hit(1004, 'Solo En Colección - Otro', 'Desconocido Tres'), hit(1005, 'Nadie Tres - Y', 'Sello Colección'), hit(1006, 'Various - Otra Comp', 'Desconocido Cuatro'),
    hit(1007, 'Alias* - Z', 'Desconocido Cinco'), hit(1008, 'Nadie Cuatro - W', 'Not On Label'), hit(1009, 'Swayzak & Nadie Cinco - V', 'Desconocido Seis')];
  assert.deepStrictEqual(ids({}, items), [1000, 1001, 1002, 1009], 'como siempre');
  assert.deepStrictEqual(ids({ artists: 'mine' }, items), [1000, 1001, 1009]);
  assert.deepStrictEqual(ids({ artists: 'mine', labels: 'mine' }, items), [1000]);
  assert.deepStrictEqual(ids({ artists: 'mine', labels: 'new' }, items), [1001, 1009]);
  assert.deepStrictEqual(ids({ artists: 'new', labels: 'mine' }, items), [1002]);
  assert.deepStrictEqual(ids({ labels: 'mine' }, items), [1000, 1002]);
  assert.deepStrictEqual(ids({ artists: 'new', labels: 'new' }, items), [1003], 'ni de la colección, ni "Various", ni un alias sin resolver, ni sin sello');
  assert.deepStrictEqual(ids({ artists: 'new' }, items), [1002, 1003, 1005, 1008]);
  assert.deepStrictEqual(ids({ labels: 'new' }, items), [1001, 1003, 1004, 1006, 1007, 1009]);
});

test('estilo elegido, estilos nuevos, y el motivo cuando es solo por el estilo', () => {
  const have = [...wants, rec(50, 'Otro', 'X', 'Y', ['Ambient'])];
  const out = (criteria, items) => R.rank({ taste: R.tasteOf(wants), have, items, criteria: { artists: 'any', labels: 'any', style: '', ...criteria } });
  const items = [hit(1, 'Swayzak - Tech', 'S1', { style: ['Tech House'] }), hit(2, 'Swayzak - House', 'S2', { style: ['House', 'Dub'] }), hit(3, 'Swayzak - Ambient', 'S3', { style: ['Ambient'] }), hit(4, 'Swayzak - Nada', 'S4', { style: [] })].map(i => ({ ...i, id: i.id + 2000 }));
  assert.deepStrictEqual(out({ style: 'House' }, items).map(r => r.id), [2002], '"Tech House" no es "House"');
  assert.deepStrictEqual(out({ style: R.NEW_STYLES }, items).map(r => r.id), [2001], 'Ambient está en la colección; sin estilo no se sabe');
  assert.deepStrictEqual(out({ artists: 'new', labels: 'mine', style: R.NEW_STYLES }, [hit(2010, 'Nadie - Polka', 'Pagan', { style: ['Polka'] })]).map(r => r.id), [2010]);
  const [reco] = out({ artists: 'new', labels: 'new' }, [hit(2020, 'Nadie - A', 'Nuevo')]);
  assert.deepStrictEqual(reco.reasons, [{ kind: 'style', name: 'House', n: 4 }]);
});

test('estilos de la lista para elegir, del más repetido al menos', () => {
  assert.deepStrictEqual(R.stylesOf([{ styles: ['Dub'] }, { styles: ['House', 'Dub'], labels: 'texto' }, {}]), [{ name: 'Dub', n: 2 }, { name: 'House', n: 1 }]);
});

// ── Cuánta gente lo tiene o lo quiere ──
test('con límite, saca lo que tiene o quiere más gente, y el disco entero si otra edición es más conocida', () => {
  const crowd = (id, title, want, have) => hit(id, title, 'Pagan', { community: { want, have } });
  const items = [crowd(1100, 'Swayzak - Justo', 200, 200), crowd(1101, 'Nadie - Muy buscado', 1366, 112), hit(1102, 'Nadie Dos - Muy vendido', 'Medicine', { community: { want: 90, have: 5000 } }),
    crowd(1103, 'Nadie Tres - Clásico', 40, 30), crowd(1104, 'Nadie Tres - Clásico', 20000, 9000), crowd(1105, 'Nadie Cuatro - Raro', 141, 124)];
  const ids = (reach) => R.rank({ taste: R.tasteOf(wants), have: wants, items, criteria: { artists: 'any', labels: 'any', style: '', reach } }).map(r => r.id).sort((a, b) => a - b);
  assert.deepStrictEqual(ids(200), [1100, 1105]);
  assert.deepStrictEqual(ids(0), [1100, 1101, 1102, 1104, 1105], 'sin límite, como siempre');
});

test('dos discos distintos con el mismo título no se confunden; sin saberlo, se toman como el mismo', () => {
  const untitled = (id, want, master_id) => hit(id, 'Nadie - Untitled', 'Pagan', { master_id, community: { want, have: 10 } });
  const ids = (...items) => R.rank({ taste: R.tasteOf(wants), have: wants, items, criteria: { artists: 'any', labels: 'any', style: '', reach: 200 } }).map(r => r.id);
  assert.deepStrictEqual(ids(untitled(1300, 900, 7), untitled(1301, 30, 8)), [1301]);
  assert.deepStrictEqual(ids(untitled(1302, 900, 0), untitled(1303, 30, 0)), [1303], '0: es la única edición');
  assert.deepStrictEqual(ids(untitled(1304, 900, 7), untitled(1305, 30, 7)), []);
  assert.deepStrictEqual(ids(untitled(1306, 900), untitled(1307, 30)), []);
});

test('por la lista, no más de 3 compilados', () => {
  const comps = [1, 2, 3, 4, 5].map(n => hit(1400 + n, `Various - Comp ${n}`, n % 2 ? 'Pagan' : 'Medicine'));
  assert.strictEqual(R.rank({ taste: R.tasteOf(wants), have: wants, items: comps }).length, 3);
});

test('que lo quiera mucha gente no suma: primero el que más se parece a tu lista', () => {
  const items = [hit(1200, 'Nadie - Popular', 'Medicine', { community: { want: 20000, have: 9000 } }), hit(1201, 'Nadie Dos - Raro', 'Pagan', { community: { want: 20, have: 10 } })];
  const list = [...wants, rec(5, 'Otro', 'Cinco', 'Pagan')];
  assert.deepStrictEqual(R.rank({ taste: R.tasteOf(list), have: list, items }).map(r => r.id), [1201, 1200]);
});

test('con límite, por estilo busca solo con año: el estilo entero no llega a los poco conocidos', () => {
  const taste = R.tasteOf([yearly(1, 'A', 'a', 'L', ['House'], 1997), yearly(2, 'B', 'b', 'M', ['Dub'], 2001)]);
  const noYear = R.tasteOf([yearly(1, 'A', 'a', 'L', ['House'], 1997), yearly(2, 'B', 'b', 'M', ['Dub'], 0)]);
  assert.deepStrictEqual(R.queriesFor(noYear, { artists: 'new', labels: 'new', style: '', reach: 200 }), [{ kind: 'style', name: 'Dub' }, { kind: 'style', name: 'House', year: 1997 }], 'el que no tiene año no se pierde');
  const by = (reach) => R.queriesFor(taste, { artists: 'new', labels: 'new', style: '', reach });
  assert.deepStrictEqual(by(200), [{ kind: 'style', name: 'House', year: 1997 }, { kind: 'style', name: 'Dub', year: 2001 }]);
  assert.strictEqual(by(0).length, 4);
  assert.deepStrictEqual(R.queriesFor(R.tasteOf(wants), { artists: 'new', labels: 'new', style: '', reach: 200 }), [{ kind: 'style', name: 'House' }], 'sin años, lo que hay');
});
