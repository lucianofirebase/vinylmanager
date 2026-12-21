/**
 * Pestaña "Estadísticas": el resumen (disponibilidad, números clave, gráficos de barras y listas
 * de favoritos / copia única) se dibuja sin errores con datos de prueba, también sin datos y a 375 px.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('resumen de Estadísticas', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('con datos: disponibilidad, números y gráficos', async () => {
    const r = await ctx.page.evaluate(() => {
      window.saveCompletedScanResults = () => {};
      appStore.set('displayCurrency', 'USD');
      const L = (releaseId, sellerName, priceVal, mediaCondition, shipsFrom = 'Germany') => ({ releaseId, sellerName, shipsFrom, currency: 'USD', priceVal, shippingVal: 5,
        mediaCondition, sleeveCondition: 'VG+', rating: 99, ratingCount: 10, thresholds: {}, listingId: releaseId + sellerName });
      state.wants = [
        { id: 1, title: 'Uno <b>', artist: 'A', isPriority: true },
        { id: 2, title: 'Dos', artist: 'B' },
        { id: 3, title: 'Tres', artist: 'C', totalWorldListings: 2, isBlockedByShipping: true },
        { id: 4, title: 'Cuatro', artist: 'D', totalWorldListings: 0 }
      ];
      state.allListings = [L(1, 'vinylhaus', 12, 'NM'), L(1, 'otra', 30, 'VG', 'Spain'), L(2, 'vinylhaus', 50, 'VG+')];
      groupListingsBySeller();
      switchTab('stats');
      calculateAndRenderStats();
      const v = document.getElementById('stats-view');
      const text = (sel) => (v.querySelector(sel)?.textContent || '').replace(/\s+/g, ' ').trim();
      return {
        hero: text('.st-hero__title'),
        legend: [...v.querySelectorAll('.st-legend__item')].map(li => li.dataset.part + ':' + li.querySelector('b').textContent),
        total: text('[data-kpi="total"] .st-kpi__value'),
        median: text('[data-kpi="median"] .st-kpi__value'),
        seller: text('[data-kpi="seller"]'),
        charts: [...v.querySelectorAll('.st-chart')].map(c => c.dataset.chart),
        countries: [...v.querySelectorAll('[data-chart="countries"] .st-bar__value')].map(e => e.textContent),
        conditions: text('[data-chart="conditions"] .st-chart__sub'),
        single: [...v.querySelectorAll('[data-chart="single"] .st-disc__title')].map(e => e.textContent),
        singleSub: text('[data-chart="single"] .st-chart__sub'),
        totalNote: text('[data-kpi="total"]'),
        escaped: !v.querySelector('.st-disc__title b'),
        cheapestStillThere: !!v.querySelector('#cheapest-list-container .stats-album-layout'),
        notForSaleStillThere: v.querySelectorAll('.not-for-sale-row').length
      };
    });
    assert.match(r.hero, /^2 de 4 discos se consiguen con envío a /);
    assert.deepStrictEqual(r.legend, ['ok:2', 'warn:1', 'bad:1']);
    assert.strictEqual(r.total, '$62.00');
    assert.strictEqual(r.median, '$31.00');
    assert.match(r.seller, /2 discos/);
    assert.match(r.seller, /vinylhaus/);
    assert.deepStrictEqual(r.charts, ['prices', 'countries', 'conditions', 'favorites', 'single', 'sales']);
    assert.deepStrictEqual(r.countries, ['2', '1']);
    assert.match(r.conditions, /2 de 3 copias .* VG\+ o mejor \(67%\)/);
    // Filtro de estado VG+ (el de la app): los precios usan solo esas copias. "Uno" tiene una copia NM y otra VG,
    // así que tiene una sola copia en VG+ o mejor. Los conteos del mercado (países, estados) siguen con todas.
    assert.deepStrictEqual(r.single, ['Uno <b>', 'Dos']);
    assert.match(r.singleSub, /única copia en VG\+ o mejor con envío/);
    assert.match(r.totalNote, /la copia más barata en VG\+ o mejor de cada uno/);
    assert.ok(r.escaped, 'el título se escapa');
    assert.ok(r.cheapestStillThere);
    assert.strictEqual(r.notForSaleStillThere, 2);
    assert.deepStrictEqual(ctx.errors, []);
  });

  test('sin copias: mensaje en lugar de gráficos y sin desbordar a 375 px', async () => {
    await ctx.page.setViewportSize({ width: 375, height: 800 });
    const r = await ctx.page.evaluate(() => {
      state.wants = [{ id: 9, title: 'Nada', artist: 'X', totalWorldListings: 0 }];
      state.allListings = [];
      groupListingsBySeller();
      calculateAndRenderStats();
      const v = document.getElementById('stats-view');
      const insights = v.querySelector('.st-insights');
      return {
        empty: !!v.querySelector('.st-empty'),
        charts: v.querySelectorAll('.st-chart').length,
        total: v.querySelector('[data-kpi="total"] .st-kpi__value').textContent.trim(),
        overflow: insights.scrollWidth - insights.clientWidth
      };
    });
    assert.deepStrictEqual({ ...r, overflow: r.overflow <= 0 }, { empty: true, charts: 0, total: '—', overflow: true });
    assert.deepStrictEqual(ctx.errors, []);
  });
});
