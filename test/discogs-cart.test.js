const { test } = require('node:test');
const assert = require('node:assert');
const DiscogsCart = require('../discogs-match-extension/js/infrastructure/discogs-cart.js');

// Respuestas con la forma de /sell/cart/ de Discogs (verificada en 2026-12): la oferta agregada trae su enlace ?remove=.
const cartWith = id => `<a class="item_remove" href="/es/sell/cart/?remove=${id}">x</a>`;
const LOGIN = '<form action="/login?return_to=/sell/cart"><input name="password"></form>';

test('pickListings: la copia más barata de cada disco, sin ofertas sin id', () => {
  const ids = DiscogsCart.pickListings([
    { releaseId: 1, listingId: '100', priceVal: 20 },
    { releaseId: 1, listingId: '101?ev=bp', priceVal: 12 },
    { releaseId: 2, listingId: '200', priceVal: 9 },
    { releaseId: 3, listingId: '', priceVal: 1 },
    { releaseId: 4, listingId: 'L4-0', priceVal: 1 }
  ]);
  assert.deepStrictEqual(ids.sort(), ['101', '200']);
});

test('agrega de a una, con pausa, y cuenta lo que Discogs agregó', async () => {
  const asked = [];
  const waits = [];
  const progress = [];
  const items = [];
  const r = await DiscogsCart.addListings(['1', '2', '3'], {
    fetchText: async u => { asked.push(u); return u.endsWith('=2') ? '<p>no disponible</p>' : cartWith(u.split('=')[1]); },
    wait: async ms => { waits.push(ms); },
    onProgress: (d, t) => progress.push(`${d}/${t}`),
    onItem: (id, ok) => items.push(`${id}:${ok}`)
  });
  assert.deepStrictEqual(asked, ['1', '2', '3'].map(id => `https://www.discogs.com/sell/cart/?add=${id}`));
  assert.deepStrictEqual(waits, [1200, 1200]);
  assert.deepStrictEqual(r, { status: 'ok', added: ['1', '3'], failed: ['2'] });
  assert.deepStrictEqual(progress, ['0/3', '1/3', '2/3', '3/3']);
  assert.deepStrictEqual(items, ['1:true', '2:false', '3:true'], 'onItem avisa el resultado de cada uno');
});

test('sin sesión corta enseguida y no sigue pidiendo', async () => {
  let calls = 0;
  const r = await DiscogsCart.addListings(['1', '2'], { fetchText: async () => { calls++; return LOGIN; }, wait: async () => {} });
  assert.strictEqual(calls, 1);
  assert.deepStrictEqual(r, { status: 'login', added: [], failed: ['1', '2'] });
});

test('si todo falla devuelve error', async () => {
  const r = await DiscogsCart.addListings(['9'], { fetchText: async () => { throw new Error('red'); }, wait: async () => {} });
  assert.deepStrictEqual(r, { status: 'error', added: [], failed: ['9'] });
});

test('releasesOf y releasesWithoutId: qué discos hay y cuáles no tienen ninguna oferta con id', () => {
  const ls = [
    { releaseId: 1, listingId: '100', priceVal: 5 },
    { releaseId: 2, listingId: '', priceVal: 5 },
    { releaseId: 2, listingId: '201', priceVal: 9 },
    { releaseId: 3, listingId: '', priceVal: 5 }
  ];
  assert.deepStrictEqual(DiscogsCart.releasesOf(ls), ['1', '2', '3']);
  assert.deepStrictEqual(DiscogsCart.releasesWithoutId(ls, ['1', '2', '3']), ['3']);
  assert.deepStrictEqual(DiscogsCart.pickListings(ls, ['2']), ['201']);
});

function memoryStorage() {
  const data = {};
  return { getItem: k => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, data };
}

test('recuerda lo agregado, lo reemplaza con el carrito real y olvida lo viejo', () => {
  const st = memoryStorage();
  DiscogsCart.rememberAdded(['10', '11'], st);
  assert.deepStrictEqual([...DiscogsCart.addedIds(st)].sort(), ['10', '11']);
  DiscogsCart.replaceAdded(['11', '12'], st);
  assert.deepStrictEqual([...DiscogsCart.addedIds(st)].sort(), ['11', '12']);
  st.setItem(DiscogsCart.CART_MEMORY_KEY, JSON.stringify({ 13: Date.now() - 30 * 864e5, 14: Date.now() }));
  assert.deepStrictEqual([...DiscogsCart.addedIds(st)], ['14'], 'lo de hace un mes se olvida');
});

test('readCart: los ids del carrito; sin sesión o con error no inventa un carrito vacío', async () => {
  const page = '<html>' + 'x'.repeat(3000) + cartWith('5') + cartWith('6') + cartWith('5') + '</html>';
  assert.deepStrictEqual(await DiscogsCart.readCart({ fetchText: async () => page }), { status: 'ok', ids: ['5', '6'], orders: [], country: '' });
  assert.strictEqual((await DiscogsCart.readCart({ fetchText: async () => LOGIN })).status, 'login');
  // Carrito vacío con sesión: aunque la página nombre el ingreso, no es la página de ingreso.
  const empty = '<a href="/sell/cart/">c</a><a href="/logout">Salir</a><a href="/login?x">otra cuenta</a>';
  assert.deepStrictEqual((({ status, ids }) => ({ status, ids }))(await DiscogsCart.readCart({ fetchText: async () => empty })), { status: 'ok', ids: [] });
  assert.strictEqual((await DiscogsCart.readCart({ fetchText: async () => '' })).status, 'error');
  assert.strictEqual((await DiscogsCart.readCart({ fetchText: async () => { throw new Error('red'); } })).status, 'error');
});
