/**
 * Detalle del disco: copiar el nombre de un tema, o el de todos (uno por renglón), sin posición ni duración. Y en el
 * panel de compra, cada tienda va sobre el mismo color que tiene en el listado.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('copiar nombres de temas y color de cada tienda en la compra', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.setViewportSize({ width: 1440, height: 900 });
    await ctx.page.evaluate(() => {
      window.copied = [];
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (s) => { copied.push(s); } } });
      const L = (releaseId, sellerName, priceVal) => ({ releaseId, sellerName, listingId: sellerName + releaseId, priceVal, shippingVal: 5, shipsFrom: 'Germany', currency: 'USD',
        mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 500, thresholds: {} });
      state.wants = [1, 2, 3].map(id => ({ id, title: 'Disco ' + id, artist: 'A' }));
      state.allListings = [L(1, 'grande', 40), L(2, 'grande', 40), L(3, 'barata', 5)];
      filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = false;
      groupListingsBySeller();
      navigateToView('results-sellers', false);
      renderResults();
      saveBudgetSettings({ amount: 100000, currency: budgetCurrency(), stores: 3 });
      renderBudgetResults();
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('copia un nombre o todos, sin posiciones, encabezados ni partes, y no reproduce el tema', async () => {
    const r = await ctx.page.evaluate(async () => {
      let played = 0;
      InspectorPlayer.playVideo = () => { played++; };
      openQuickInspector(null, 1);
      renderInspectorTracklist({ videos: [{ uri: 'https://www.youtube.com/watch?v=abcdefghijk', title: 'Uno "A" & <b>' }], tracklist: [
        { type_: 'heading', title: 'Lado A' }, { position: 'A1', title: 'Uno "A" & <b>', duration: '4:10' },
        { position: 'A2', title: 'Suite', type_: 'index', sub_tracks: [{ title: 'Parte' }] }] });
      const wait = () => new Promise(r => setTimeout(r, 30));
      document.querySelectorAll('#inspector-tracklist [data-copy-track]')[0].click(); await wait();
      document.querySelectorAll('#inspector-tracklist [data-copy-track]')[2].click(); await wait();
      document.querySelector('#inspector-tracklist [data-copy-tracks]').click(); await wait();
      closeQuickInspector();
      return { copied, played };
    });
    assert.deepStrictEqual(r, { copied: ['Uno "A" & <b>', 'Parte', 'Uno "A" & <b>\nSuite'], played: 0 });
  });

  test('en el presupuesto y en las opciones, cada tienda lleva su color del listado', async () => {
    const r = await ctx.page.evaluate(() => {
      const shop = (el) => getComputedStyle(el).getPropertyValue('--shop').trim();
      const listed = Object.fromEntries(['grande', 'barata'].map(n => [n, shop(document.querySelector(`#seller-card-${n} .shop-mark`))]));
      const of = (sel, name) => [...document.querySelectorAll(sel)].map(el => [name(el), shop(el), getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)']);
      return { listed, budget: of('.budget-store', el => el.dataset.seller), options: of('.smart-purchase-option', el => el.querySelector('.shop-name').textContent.trim()) };
    });
    assert.notStrictEqual(r.listed.grande, r.listed.barata);
    for (const [list, min] of [[r.budget, 2], [r.options, 1]]) {
      assert.ok(list.length >= min, JSON.stringify(r));
      list.forEach(([name, color, filled]) => { assert.strictEqual(color, r.listed[name]); assert.ok(filled); });
    }
  });
});
