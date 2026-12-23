/**
 * Estadísticas mostraba solo 5 discos de "Una sola copia en venta" y de "Precio frente a ventas recientes", aunque
 * hubiera 168. Ahora van de a páginas y se llega a todos.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('listas de Estadísticas de a páginas', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      window.saveCompletedScanResults = () => {};
      window.build = (n) => {
        const ids = Array.from({ length: n }, (_, i) => i + 1);
        state.wants = ids.map(id => ({ id, title: 'Disco ' + id, artist: 'A' }));
        state.allListings = ids.map(id => ({ releaseId: id, sellerName: 'x', shipsFrom: 'Germany', currency: 'USD', priceVal: id, shippingVal: 5, mediaCondition: 'NM', sleeveCondition: 'NM', rating: 99, ratingCount: 10, thresholds: {}, listingId: String(id) }));
        groupListingsBySeller();
        switchTab('stats');
        calculateAndRenderStats();
      };
      // Todos se vendieron más caros: los 23 son buenos precios.
      window.cachedSalesSummary = () => ({ count: 9 });
      SalesHistory.compare = (price) => ({ verdict: 'deal', diff: -0.5 + price / 1000 });
      build(23);
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  for (const key of ['single', 'sales']) {
    test(`"${key}": con Siguiente se ven todos, una vez cada uno`, async () => {
      const r = await ctx.page.evaluate((key) => {
        const box = () => document.querySelector(`[data-disc-pages="${key}"]`);
        const titles = () => [...box().querySelectorAll('.st-disc__title')].map(e => e.textContent);
        const seen = [titles()], status = [box().querySelector('[role="status"]').textContent];
        for (let i = 0; i < 5 && !box().querySelector('[data-disc-step="1"]').disabled; i++) { box().querySelector('[data-disc-step="1"]').click(); seen.push(titles()); status.push(box().querySelector('[role="status"]').textContent); }
        return { sizes: seen.map(p => p.length), distinct: new Set(seen.flat()).size, last: status.pop(), focus: document.activeElement.dataset.discStep };
      }, key);
      assert.deepStrictEqual(r.sizes, [10, 10, 3]);
      assert.strictEqual(r.distinct, 23);
      assert.match(r.last, /3 ?\/ ?3.*21.*23/);
      assert.strictEqual(r.focus, '-1', 'en la última, el foco pasa a Anterior');
    });
  }

  test('tocar un disco abre su detalle con esa copia, y sin copia si nadie lo vende; el precio sigue yendo a Discogs', async () => {
    const r = await ctx.page.evaluate(() => {
      state.wants.push({ id: 900, title: 'Agotado', artist: 'Z', totalWorldListings: 0 });
      calculateAndRenderStats();
      const calls = [], real = openQuickInspector;
      openQuickInspector = (...args) => { calls.push(args); };
      const row = document.querySelector('[data-disc-pages="single"] .st-disc');
      row.querySelector('.st-disc__title').click();
      const id = row.querySelector('button').dataset.inspectRelease;
      document.querySelector('#cheapest-list-container .st-open').click();
      document.querySelector('.not-for-sale-row[data-release-id="900"] .st-open').click();
      openQuickInspector = real;
      return { calls, id, link: row.querySelector('a').href };
    });
    assert.deepStrictEqual(r.calls, [['x', r.id, r.id], ['x', '1', '1'], [null, '900', null]]);
    assert.match(r.link, /sell\/item\//);
  });

  test('al redibujar sigue en su página; con menos discos no queda en una vacía, y con pocos no hay botones', async () => {
    const r = await ctx.page.evaluate(() => {
      const count = () => document.querySelectorAll('[data-disc-pages="single"] .st-disc').length;
      calculateAndRenderStats(); const same = count();
      build(12); const fewer = count();
      build(4); return { same, fewer, few: count(), buttons: document.querySelectorAll('[data-disc-step]').length };
    });
    assert.deepStrictEqual(r, { same: 3, fewer: 2, few: 4, buttons: 0 });
  });
});
