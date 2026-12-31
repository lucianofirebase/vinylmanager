/**
 * Detalle del disco: copiar un tema con su artista, o todos (uno por renglón), sin posición ni duración. Y en el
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

  test('se copia "Artista - Tema": el del tema en un disco de varios, el del disco en los demás; sin artista, solo el tema', async () => {
    const r = await ctx.page.evaluate(async () => {
      const A = (name, join = '') => ({ name, join, anv: '' }), wait = () => new Promise(r => setTimeout(r, 30));
      const copy = async (data) => { copied.length = 0; renderInspectorTracklist(data); document.querySelector('#inspector-tracklist [data-copy-track]').click(); await wait(); document.querySelector('#inspector-tracklist [data-copy-tracks]').click(); await wait(); return [...copied]; };
      openQuickInspector(null, 1);
      const out = { various: await copy({ artists: [A('Various')], tracklist: [{ position: 'A1', title: 'Uno', artists: [A('Montei (2)', '&'), A('Ana <b>')] }, { position: 'A2', title: 'Dos' }] }) };
      const button = document.querySelector('#inspector-tracklist [data-copy-track]');
      out.says = [button.getAttribute('aria-label'), button.dataset.tooltip]; out.toast = [...document.querySelectorAll('.toast-item')].pop().textContent.trim();
      out.row = [...document.querySelectorAll('#inspector-tracklist .tracklist-box__name')].map(e => [...e.childNodes].map(n => n.textContent));
      out.one = await copy({ artists: [A('Banda (4)')], tracklist: [{ position: 'A1', title: 'Uno' }, { position: 'A2', title: 'Dos' }] });
      out.plain = document.querySelectorAll('#inspector-tracklist .tracklist-box__by').length;
      closeQuickInspector();
      return out;
    });
    assert.deepStrictEqual(r.various, ['Montei & Ana <b> - Uno', 'Montei & Ana <b> - Uno\nDos']);
    assert.deepStrictEqual(r.says, ['Copiar Montei & Ana <b> - Uno', 'Copiar Montei & Ana <b> - Uno']);
    assert.match(r.toast, /Copiados los 2 temas\./);
    assert.deepStrictEqual(r.row, [['Uno', 'Montei & Ana <b>'], ['Dos']]);
    assert.deepStrictEqual([r.one, r.plain], [['Banda - Uno', 'Banda - Uno\nBanda - Dos'], 0]);
  });

  test('en un disco de varios, el detalle dice arriba quiénes están; en los demás no, y no queda lo del disco anterior', async () => {
    const r = await ctx.page.evaluate(async () => {
      const A = (name) => ({ name, join: '', anv: '' }), wait = (ms = 60) => new Promise(r => setTimeout(r, ms));
      const various = (n) => ({ artists: [A('Various')], tracklist: Array.from({ length: n }, (_, i) => ({ position: 'A' + i, title: 'Tema ' + i, artists: [A('Artista ' + (i + 1))] })), videos: [] });
      const DATA = { 1: various(3), 2: { artists: [A('Banda')], tracklist: [{ title: 'Uno' }], videos: [] }, 3: various(11) };
      const real = window.getReleaseDetails; window.getReleaseDetails = async (id) => { if (window.gate) await gate; return DATA[id] || null; };
      const line = () => document.getElementById('inspector-artists').innerText;
      const see = async (id) => { closeQuickInspector(); openQuickInspector(null, id); await wait(); return line(); };
      const out = { few: await see(1), band: await see(2), many: await see(3) };
      let go; window.gate = new Promise(r => { go = r; });
      closeQuickInspector(); openQuickInspector(null, 1); out.waiting = line(); go(); window.gate = null; await wait(); out.arrived = line();
      out.size = parseFloat(getComputedStyle(document.getElementById('inspector-artists')).fontSize);
      closeQuickInspector(); window.getReleaseDetails = real;
      return out;
    });
    assert.deepStrictEqual(r, { few: 'Con Artista 1, Artista 2 y Artista 3', band: '', many: 'Con Artista 1, Artista 2, Artista 3, Artista 4, Artista 5, Artista 6, Artista 7, Artista 8 y 3 más', waiting: '', arrived: 'Con Artista 1, Artista 2 y Artista 3', size: r.size });
    assert.ok(r.size >= 14, String(r.size));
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
