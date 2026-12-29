const { test } = require('node:test');
const assert = require('node:assert');

// Un buscador inventado, ordenado del más buscado al menos, como el de Discogs: 100 discos por página.
function library(wants, { have = () => 5, broken = 0 } = {}) {
  const pages = Math.ceil(wants.length / 100), asked = [];
  global.window = { fetchDirect: async (url) => {
    const page = Number(new URL(url).searchParams.get('page') || 1);
    asked.push(page);
    if (page === broken) throw new Error('HTTP Error 500');
    return JSON.stringify({ pagination: { pages }, results: wants.slice((page - 1) * 100, page * 100).map((want, i) => ({ id: (page - 1) * 100 + i, community: { want, have: have((page - 1) * 100 + i) } })) });
  } };
  delete require.cache[require.resolve('../discogs-match-extension/js/infrastructure/discogs-library.js')];
  require('../discogs-match-extension/js/infrastructure/discogs-library.js');
  return { search: (reach) => global.window.DiscogsLibrary.search({ kind: 'label', name: 'X' }, reach), asked };
}
const falling = (n, top) => Array.from({ length: n }, (_, i) => Math.round(top * (1 - i / n)));
const inReach = (items, reach) => items.filter(r => Math.max(r.community.want, r.community.have) <= reach).length;

test('sin límite lee la primera página, como siempre', async () => {
  const { search, asked } = library(falling(1900, 1900));
  assert.strictEqual((await search()).length, 100);
  assert.deepStrictEqual(asked, [1]);
});

test('con límite avanza hasta donde empiezan los que quiere esa cantidad de gente, sin recorrer todo', async () => {
  const { search, asked } = library(falling(1900, 1900)); // del 1.700 en adelante los quieren 200 o menos: página 18
  const items = await search(200);
  assert.ok(inReach(items, 200) >= 25, `trajo ${inReach(items, 200)}`);
  assert.ok(items.some(r => r.community.want >= 190 && r.community.want <= 200), 'los primeros que entran');
  assert.ok(asked.length <= 7, `pidió ${asked.length} páginas`);
  assert.strictEqual(new Set(asked).size, asked.length, 'ninguna dos veces');
});

test('si la primera página ya alcanza, no pide más; si le faltan, pide la siguiente', async () => {
  const enough = library(falling(300, 150));
  await enough.search(200);
  assert.deepStrictEqual(enough.asked, [1]);
  const few = library([...Array(95).fill(900), ...Array(105).fill(90)]);
  assert.strictEqual(inReach(await few.search(200), 200), 105);
  assert.deepStrictEqual(few.asked, [1, 2]);
});

test('si los quiere poca gente pero los tiene mucha, sigue unas páginas más hasta encontrar', async () => {
  const mixed = library(falling(1900, 1900), { have: (i) => (i < 1840 ? 600 : 40) });
  assert.ok(inReach(await mixed.search(200), 200) >= 25);
  const never = library(falling(1900, 380), { have: () => 600 });
  assert.strictEqual(inReach(await never.search(200), 200), 0);
  assert.ok(never.asked.length <= 10, `pidió ${never.asked.length} páginas`);
});

test('si un pedido falla en el camino, avisa y devuelve lo que ya leyó', async () => {
  const { search } = library(falling(1900, 1900), { broken: 15 });
  await assert.rejects(search(200), (e) => /500/.test(e.message) && e.items.length >= 200);
});

test('si ni la última página que da Discogs llega, no se queda buscando; sin resultados tampoco', async () => {
  const { search, asked } = library(Array(15000).fill(5000));
  assert.strictEqual(inReach(await search(200), 200), 0);
  assert.ok(Math.max(...asked) <= 100 && asked.length <= 8, asked.join());
  const none = library([]);
  assert.deepStrictEqual(await none.search(200), []);
  assert.deepStrictEqual(none.asked, [1]);
});
