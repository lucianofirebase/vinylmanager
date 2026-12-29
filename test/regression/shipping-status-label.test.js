/**
 * Etiqueta de envío al país elegido en la tarjeta del vendedor. Mientras se consulta la política dice
 * "Consultando envío"; al terminar tiene que decir claramente si envía (con costo), si no envía o si no se pudo
 * consultar. Antes, al refrescar un vendedor (↻) mientras corría la consulta, la tarjeta nueva se quedaba
 * en "Consultando envío..." para siempre, y el resultado no nombraba el país ni el costo.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const NAMES = ['envia', 'noenvia', 'roto', 'sinid'];

const SETUP = () => {
  const NAMES = ['envia', 'noenvia', 'roto', 'sinid'];
  const L = NAMES.map((name, s) => ({
    releaseId: s + 1, sellerName: name, sellerId: name === 'sinid' ? undefined : 100 + s, shipsFrom: 'Germany', currency: 'EUR',
    priceVal: 10, shippingVal: 8, mediaCondition: 'Near Mint (NM or M-)', sleeveCondition: 'Very Good Plus (VG+)',
    rating: 99.5, ratingCount: 100, thresholds: {}, listingId: 'l' + s
  }));
  state.wants = NAMES.map((_, i) => ({ id: i + 1, title: 'D' + i, artist: 'A' }));
  state.allListings = L;
  window.resolveSellerId = async () => null;
  discogsShippingService.clearCache();
  discogsShippingService.fetchFn = async (url) => {
    await new Promise(r => setTimeout(r, 150));
    const id = /seller_id=(\d+)/.exec(url)[1];
    if (id === '100') return { currency: 'EUR', policies: [{ countries: ['Uruguay'], methods: [{ name: 'Std', price: 12.5, currency: 'EUR' }] }] };
    if (id === '101') return { currency: 'EUR', policies: [{ countries: ['Spain'] }] };
    const e = new Error('HTTP Error 500'); e.status = 500; throw e;
  };
  document.getElementById('buyer-country').value = 'Uruguay';
  groupListingsBySeller();
  document.getElementById('filter-min-matches').value = '1';
  document.getElementById('filter-has-shipping').checked = false; // tildado, la que no envía sale de la lista
  navigateToView('results-sellers', false);
  switchTab('sellers');
};

const READ = (names) => Object.fromEntries(names.map(n => {
  const chip = document.querySelector(`#shipping-policy-badge-${n} [data-ship-state]`);
  return [n, chip ? { state: chip.dataset.shipState, text: chip.textContent.replace(/\s+/g, ' ').trim() } : null];
}));

describe('etiqueta de envío al país elegido', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('al terminar la consulta, cada estado se ve con el país (y el costo si se conoce)', async () => {
    const r = await ctx.page.evaluate(async ([setup, read, names]) => {
      (0, eval)('(' + setup + ')')();
      renderResults();
      const first = (0, eval)('(' + read + ')')(names);
      await new Promise(r => setTimeout(r, 2500));
      return { first, done: (0, eval)('(' + read + ')')(names) };
    }, [SETUP.toString(), READ.toString(), NAMES]);
    for (const n of NAMES) {
      assert.strictEqual(r.first[n].state, 'loading');
      assert.match(r.first[n].text, /Consultando envío a Uruguay/);
    }
    assert.strictEqual(r.done.envia.state, 'ships');
    assert.match(r.done.envia.text, /Envía a Uruguay · desde/);
    assert.strictEqual(r.done.noenvia.state, 'no-ships');
    assert.match(r.done.noenvia.text, /No envía a Uruguay/);
    assert.strictEqual(r.done.roto.state, 'unknown');
    assert.match(r.done.roto.text, /Envío a Uruguay: no se pudo consultar/);
    assert.strictEqual(r.done.sinid.state, 'unknown');
  });

  test('refrescar un vendedor mientras se consulta no deja la tarjeta en "Consultando"', async () => {
    const r = await ctx.page.evaluate(async ([setup, read, names]) => {
      (0, eval)('(' + setup + ')')();
      renderResults();
      await new Promise(r => setTimeout(r, 250)); // la primera tienda ya respondió, el resto sigue en curso
      groupListingsBySeller(); // lo que hace el ↻ al terminar: reagrupa y vuelve a dibujar las tarjetas
      renderResults();
      const right = (0, eval)('(' + read + ')')(['envia']);
      await new Promise(r => setTimeout(r, 2500));
      return { right, done: (0, eval)('(' + read + ')')(names) };
    }, [SETUP.toString(), READ.toString(), NAMES]);
    assert.strictEqual(r.right.envia.state, 'ships', 'la política ya consultada se muestra al redibujar');
    for (const n of NAMES) assert.notStrictEqual(r.done[n].state, 'loading', `${n} terminó: ${r.done[n].text}`);
  });

  test('en Noir la etiqueta no queda como un bloque claro', async () => {
    const r = await ctx.page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'noir');
      const out = {};
      for (const s of ['ships', 'no-ships', 'unknown']) {
        const el = document.querySelector(`[data-ship-state="${s}"]`);
        const bg = getComputedStyle(el).backgroundColor.match(/[\d.]+/g).map(Number);
        out[s] = { lum: (bg[0] + bg[1] + bg[2]) / 3, color: getComputedStyle(el).color };
      }
      document.documentElement.removeAttribute('data-theme');
      return out;
    });
    for (const [s, v] of Object.entries(r)) assert.ok(v.lum < 80, `${s}: fondo oscuro en Noir (${v.lum})`);
  });
});
