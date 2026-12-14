/**
 * Caracterización de renderResults (renderers.js), base para partirla en la etapa 3.1.
 * Para varias combinaciones de filtros captura el orden de vendedores que se muestran y,
 * en algunas, el HTML completo de la grilla. Un refactor correcto no cambia ninguno.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { openDashboard } = require('../helpers/load-dashboard');

const SNAP = path.join(__dirname, '__snapshots__', 'renderResults.json');
const UPDATE = process.env.UPDATE_SNAPSHOTS === '1';

const L = (releaseId, sellerName, shipsFrom, currency, priceVal, mediaCondition, extra = {}) => ({
  releaseId, sellerName, shipsFrom, currency, priceVal, shippingVal: 0, mediaCondition,
  mediaCondClass: mediaCondition.replace('+', 'plus'), sleeveCondition: 'VG+',
  listingUrl: `https://www.discogs.com/sell/item/${releaseId}${sellerName.length}`, listingId: `${releaseId}${sellerName.length}`,
  rating: extra.rating ?? 99.5, ratingCount: extra.ratingCount ?? 100, thresholds: {}, ...extra
});

const WANTS = [1, 2, 3, 4, 5].map(id => ({ id, title: `Fav Disco ${id}`, artist: `Artista ${id}`, isPriority: id === 3 }));
const LISTINGS = [
  L(1, 'vinylhaus', 'Germany', 'EUR', 42, 'NM', { rating: 99.6, ratingCount: 12345, thresholds: { aspBannerThreshold: { amount: 80, currency: 'EUR', raw: 'free shipping over €80' } } }),
  L(2, 'vinylhaus', 'Germany', 'EUR', 30, 'VG+', { rating: 99.6, ratingCount: 12345 }),
  L(3, 'vinylhaus', 'Germany', 'EUR', 15, 'VG', { rating: 99.6, ratingCount: 12345 }),
  L(1, 'berlin_beats', 'Germany', 'EUR', 55, 'M', { rating: 98.5, ratingCount: 800 }),
  L(4, 'berlin_beats', 'Germany', 'EUR', 20, 'VG+', { rating: 98.5, ratingCount: 800 }),
  L(2, 'montevideo_discos', 'Uruguay', 'UYU', 1250, 'VG+', { rating: 100, ratingCount: 87, isDirectFree: true }),
  L(5, 'montevideo_discos', 'Uruguay', 'UYU', 900, 'NM', { rating: 100, ratingCount: 87, isDirectFree: true }),
  L(1, 'ny_records', 'United States', 'USD', 25, 'VG+', { rating: 99.9, ratingCount: 5000, isShippingEstimated: true }),
  L(2, 'ny_records', 'United States', 'USD', 18, 'NM', { rating: 99.9, ratingCount: 5000, isShippingEstimated: true }),
  L(3, 'ny_records', 'United States', 'USD', 40, 'VG', { rating: 99.9, ratingCount: 5000, isShippingEstimated: true }),
  L(4, 'ny_records', 'United States', 'USD', 12, 'M', { rating: 99.9, ratingCount: 5000, isShippingEstimated: true }),
  L(3, 'london_wax', 'United Kingdom', 'GBP', 22, 'NM', { rating: 97, ratingCount: 300 }),
  L(5, 'london_wax', 'United Kingdom', 'GBP', 19, 'VG+', { rating: 97, ratingCount: 300 }),
  L(5, 'madrid_vinilos', 'Spain', 'EUR', 35, 'NM', { rating: 99.8, ratingCount: 50 })
];

const OPEN = { minMatches: '1', rating: '0', minCond: 'any' };
const CASES = [
  { name: 'default', html: true, f: {} },
  { name: 'todos', html: true, f: { ...OPEN } },
  { name: 'europa', f: { ...OPEN, country: 'Europe' } },
  { name: 'alemania', f: { ...OPEN, country: 'Germany' } },
  { name: 'precio-asc', f: { ...OPEN, sort: 'price-asc' } },
  { name: 'rating-desc', f: { ...OPEN, sort: 'rating-desc' } },
  { name: 'condicion-nm', html: true, f: { ...OPEN, minCond: 'NM' } },
  { name: 'solo-favoritos', f: { ...OPEN, priority: true } },
  { name: 'busqueda', html: true, f: { ...OPEN, search: 'disco 4' } },
  { name: 'con-envio', f: { ...OPEN, hasShipping: true } },
  { name: 'envio-gratis', f: { ...OPEN, freeShipping: true } },
  { name: 'sin-resultados', f: { ...OPEN, search: 'zzz-no-existe' } }
];

describe('caracterización: renderResults', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(([wants, listings]) => {
      Object.keys(localStorage).filter(k => k.startsWith('discogs_asp_banner_')).forEach(k => localStorage.removeItem(k));
      // Efectos asíncronos de red: fuera del alcance de la caracterización.
      window.verifyDisplayedSellersAsp = () => {};
      window.loadSellerShippingPolicies = () => {};
      const sel = document.getElementById('buyer-country');
      if (![...sel.options].some(o => o.value === 'Uruguay')) sel.add(new Option('Uruguay', 'Uruguay'));
      sel.value = 'Uruguay';
      state.buyerCountry = 'Uruguay';
      state.verifiedShipping = {};
      state.wants = wants;
      state.allListings = listings;
      groupListingsBySeller();
    }, [WANTS, LISTINGS]);
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('eventos de la grilla: expandir (persiste al re-renderizar), ordenar columna, abrir inspector', async () => {
    const r = await ctx.page.evaluate(() => {
      filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any';
      filterCountry.value = 'all'; sortBy.value = 'matches-desc'; filterSearchRelease.value = '';
      filterPriorityOnly.checked = false; filterHasShipping.checked = false; filterFreeShipping.checked = false;
      state.expandedSellers = new Set(); state.sellerCurrentPages = new Map(); resultsGrid.innerHTML = '';
      const calls = { sort: [], inspect: [] };
      const origSort = window.handleSellerColumnSort, origInspect = window.openQuickInspector;
      window.handleSellerColumnSort = (s, c) => calls.sort.push([s, c]);
      window.openQuickInspector = (s, rId) => calls.inspect.push([s, String(rId)]);
      try {
        renderResults();
        const details = () => document.getElementById('details-ny_records');
        const shown = () => !!details() && details().style.display !== 'none';
        const before = shown();
        document.querySelector('#seller-card-ny_records .btn-collapse').click();
        const afterClick = shown();
        renderResults();
        const afterRerender = shown();
        const sortBtn = document.querySelector('#seller-card-ny_records .btn-sort-col');
        if (sortBtn) sortBtn.click();
        const row = document.querySelector('#seller-card-ny_records .seller-listing-row');
        if (row) row.click();
        return { before, afterClick, afterRerender, hasSortBtn: !!sortBtn, hasRow: !!row, calls };
      } finally {
        window.handleSellerColumnSort = origSort; window.openQuickInspector = origInspect;
      }
    });
    assert.strictEqual(r.before, false, 'la tarjeta arranca colapsada');
    assert.strictEqual(r.afterClick, true, 'el botón expande la tarjeta');
    assert.strictEqual(r.afterRerender, true, 'sigue expandida después de re-renderizar');
    assert.ok(r.hasSortBtn && r.calls.sort.length === 1 && r.calls.sort[0][0] === 'ny_records', 'ordenar columna llama a handleSellerColumnSort');
    assert.ok(r.hasRow && r.calls.inspect.length === 1 && r.calls.inspect[0][0] === 'ny_records', 'clic en fila abre el inspector');
  });

  test('orden y HTML por combinación de filtros', async () => {
    const out = {};
    for (const c of CASES) {
      out[c.name] = await ctx.page.evaluate(([f, wantHtml]) => {
        filterMinMatches.value = f.minMatches || '2';
        filterRating.value = f.rating || '99';
        filterMinCondition.value = f.minCond || 'VG+';
        filterCountry.value = f.country || 'all';
        sortBy.value = f.sort || 'matches-desc';
        filterSearchRelease.value = f.search || '';
        filterPriorityOnly.checked = !!f.priority;
        filterHasShipping.checked = !!f.hasShipping;
        filterFreeShipping.checked = !!f.freeShipping;
        state.expandedSellers = new Set();
        state.sellerCurrentPages = new Map();
        resultsGrid.innerHTML = '';
        renderResults();
        const order = [...resultsGrid.querySelectorAll('.seller-card')].map(el => el.id);
        const res = { order };
        if (wantHtml) res.html = resultsGrid.innerHTML.replace(/\s+/g, ' ').replace(/> </g, '>\n<');
        // Estado de vistas e indicadores (no incluye los contadores animados metric-*)
        const disp = (el) => (el ? el.style.display : null);
        const byId = (id) => document.getElementById(id);
        res.view = {
          app: currentAppView,
          display: Object.fromEntries([['emptyState', emptyState], ['noResultsState', noResultsState], ['resultsGrid', resultsGrid],
            ...['results-view-wrapper', 'smart-purchase-card', 'header-nav-row', 'tab-navigation', 'filter-toolbar', 'stats-view', 'local-view', 'refresh-wants-btn']
              .map(id => [id, byId(id)])].map(([k, el]) => [k, disp(el)])),
          tickers: ['ticker-wants-count', 'ticker-sellers-count', 'ticker-matches-count', 'selection-sellers-summary'].map(id => byId(id)?.textContent ?? null)
        };
        return res;
      }, [c.f, !!c.html]);
    }

    if (UPDATE || !fs.existsSync(SNAP)) {
      fs.writeFileSync(SNAP, JSON.stringify(out, null, 2) + '\n');
      return;
    }
    const expected = JSON.parse(fs.readFileSync(SNAP, 'utf8'));
    for (const c of CASES) {
      assert.deepStrictEqual(out[c.name].order, expected[c.name].order, `orden distinto en "${c.name}"`);
      assert.deepStrictEqual(out[c.name].view, expected[c.name].view, `vistas/indicadores distintos en "${c.name}"`);
      if (c.html) assert.strictEqual(out[c.name].html, expected[c.name].html, `HTML distinto en "${c.name}"`);
    }
  });
});
