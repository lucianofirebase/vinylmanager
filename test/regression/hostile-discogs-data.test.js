/**
 * Datos hostiles de Discogs (títulos, artistas, vendedores, países, IDs y URLs de ofertas son texto ajeno):
 * - nada de eso puede meter HTML en la página ni enlaces javascript: (el enlace "Ver oferta" armaba el href con
 *   el ID y la URL de la oferta sin escapar; las tapas y el ID de los discos iban sin escapar en la lista de deseos, en
 *   Estadísticas y en las coincidencias del listado propio). Las tiendas de nombre raro: odd-shop-names.test.js;
 * - al exportar, un título como "=HYPERLINK(...)" no puede quedar como fórmula en el CSV ni en el TSV para Sheets,
 *   y un tab o salto de línea no puede desarmar las filas del TSV.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('datos hostiles de Discogs', () => {
  let ctx;
  const errors = [];
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    ctx.page.on('pageerror', e => errors.push(e.message));
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('no se inyecta HTML ni enlaces javascript: en ninguna vista', async () => {
    const r = await ctx.page.evaluate(async () => {
      const P = (k) => `x"><b class="pwn" data-k="${k}">${k}</b><img src=x data-pwn="${k}">'\``;
      state.wants = [1, 2, 3].map(i => ({ id: i, title: P('title' + i), artist: P('artist' + i), labels: P('label'), year: P('year') }));
      state.allListings = [1, 2, 3].map(i => ({ releaseId: i, sellerName: i === 3 ? P('seller') : 'tienda' + i, sellerId: 10 + i, shipsFrom: P('country'),
        currency: 'EUR', priceVal: 10 * i, shippingVal: 5, mediaCondition: P('media'), sleeveCondition: P('sleeve'), rating: 99, ratingCount: 10,
        thresholds: {}, listingId: P('lid' + i), listingUrl: i === 2 ? 'javascript:alert(1)' : undefined }));
      document.getElementById('buyer-country').value = 'Uruguay';
      document.getElementById('filter-min-matches').value = '1';
      filterMinCondition.value = 'any'; filterHasShipping.checked = false; // si no, los filtros esconden la tienda hostil
      navigateToView('wantlist', false);
      groupListingsBySeller();
      navigateToView('results-sellers', false);
      switchTab('sellers');
      renderResults();
      flushSellerCards();
      document.querySelectorAll('.btn-collapse').forEach(b => b.click());
      switchTab('stats');
      switchTab('local');
      openQuickInspector('tienda1', 1, state.allListings[0].listingId);
      await new Promise(res => setTimeout(res, 500));
      return {
        injected: [...document.querySelectorAll('.pwn, [data-pwn]')].map(e => e.dataset.k || e.dataset.pwn),
        jsLinks: [...document.querySelectorAll('[href^="javascript"], [src^="javascript"]')].length
      };
    });
    assert.deepStrictEqual(r.injected, []);
    assert.strictEqual(r.jsLinks, 0);
    assert.deepStrictEqual(errors, []);
  });

  test('la tapa y el ID de un disco: lista de deseos, compra, detalle, novedades, Estadísticas y listado propio', async () => {
    const r = await ctx.page.evaluate(async () => {
      const P = (k) => `x"><b class="pwn" data-k="${k}">${k}</b><img src=x data-pwn="${k}" onerror="window.__pwned=1">'\``;
      // Sin comillas dobles ni <: para salir de url('…') en un style alcanza con una comilla simple.
      const css = "https://i.discogs.com/x.jpg'); position: fixed; z-index: 99999; content: url('";
      const covers = [P('image'), 'javascript:window.__pwned=1', css];
      // 1 a 3, con ofertas; 4 a 6 y uno de ID hostil, sin stock; el otro, no lo envían a tu país; 8, sin verificar.
      state.wants = [1, 2, 3, 4, 5, 6, P('id'), P('id no envían'), 8].map((id, i) => ({ id, title: P('title'), artist: P('artist'), label: P('label'), catno: P('catno'), year: P('year'), image: covers[i % 3], isPriority: i === 0,
        totalWorldListings: i === 7 ? 4 : id === 8 ? undefined : 0, unshippableLocations: i === 7 ? [P('location')] : [] }));
      state.allListings = [1, 2, 3].map(i => ({ releaseId: i, sellerName: P('seller'), sellerId: 7, shipsFrom: P('country'), currency: 'EUR', priceVal: 10 * i, shippingVal: 5, mediaCondition: P('media'),
        sleeveCondition: P('sleeve'), comments: P('comments'), rating: 99, ratingCount: 10, thresholds: {}, listingId: P('lid' + i), image: covers[0] }));
      state.scanCountry = state.buyerCountry = 'Uruguay';
      state.previousSnapshot = ScanChanges.snapshot({ listings: [], wants: state.wants, country: 'Uruguay' });
      state.localMatches = state.wants.map(wantItem => ({ wantItem, sellerArtist: P('la'), sellerTitle: P('lt'), sellerPrice: P('lp'), sellerFormat: P('lf'), sellerCondition: P('lc'), matchReason: 'ID' }));
      localStorage.setItem(BUDGET_STORAGE_KEY, JSON.stringify({ amount: 500, currency: 'USD' }));
      const found = {}, shown = {}, known = new Set();
      document.getElementById('results-grid').innerHTML = '';
      // Lo ajeno que aparece por primera vez en cada vista; al dibujarla y un rato después (una tapa que falla redibuja su recuadro).
      const look = async (view, some) => {
        shown[view] = document.querySelectorAll(some).length;
        for (const wait of [0, 100]) {
          if (wait) await new Promise(res => setTimeout(res, wait));
          const foreign = [...document.querySelectorAll('.pwn, [data-pwn], [href^="javascript"]')].map(e => e.dataset.k || e.dataset.pwn || e.href);
          document.querySelectorAll('.not-for-sale-cover, .stats-album-cover').forEach(e => { if (e.style.position || e.style.zIndex) foreign.push('estilo de ' + e.className.split(' ')[0]); });
          [...new Set(foreign)].filter(k => !known.has(k)).forEach(k => { known.add(k); (found[view] ||= []).push(k); });
        }
      };
      showWantlistManager(false); await look('deseos', '#wants-list-grid .record-card');
      groupListingsBySeller(); navigateToView('results-sellers', false); switchTab('sellers'); renderResults(); flushSellerCards();
      document.querySelector('.btn-collapse').click(); togglePurchaseShop(P('seller'));
      document.querySelector('[data-change-kind]').click(); await look('tiendas', '.seller-listing-row, .buy-line, .budget-store, .smart-purchase-option, .scan-change');
      openQuickInspector(P('seller'), 1, P('lid1')); await look('detalle', '#inspector-sellers li'); closeQuickInspector();
      switchTab('stats'); await look('estadísticas', '.not-for-sale-row, .stats-album-layout, .st-disc');
      switchTab('local'); await look('listado propio', '#local-view img');
      return { found, shown, pwned: window.__pwned };
    });
    assert.deepStrictEqual(r.found, {});
    assert.deepStrictEqual(r.shown, { deseos: 9, tiendas: 9, detalle: 1, 'estadísticas': 13, 'listado propio': 9 }, 'cada vista mostró lo hostil');
    assert.strictEqual(r.pwned, undefined);
    assert.deepStrictEqual(errors, []);
  });

  test('las exportaciones no dejan fórmulas ni filas rotas', async () => {
    const r = await ctx.page.evaluate(() => {
      const wants = [{ id: 1, artist: '@SUM(1+1)', title: '=HYPERLINK("http://x","clic")', year: 1999 }, { id: 2, artist: 'A\tB', title: 'línea\nnueva', year: 2000 }];
      // Campos reales de una oferta (parseReleaseHTML); artista y título salen del disco de la lista.
      const listings = [{ sellerName: '+cmd', shipsFrom: 'Germany', rating: 99.5, mediaCondition: '-2+3', sleeveCondition: 'VG+', priceVal: 12.5, currency: 'EUR', shippingVal: 5, releaseId: 1, listingId: '900001' }];
      state.wants = wants;
      return { csv: generateWantsCSV(wants), offers: generateOffersCSV(listings), tsv: generateWantsTSV(wants) };
    });
    for (const out of [r.csv, r.offers, r.tsv]) {
      for (const line of out.replace(/^﻿/, '').split('\n').slice(1)) {
        for (const cell of line.split(/[,\t]/)) assert.doesNotMatch(cell.replace(/^"/, ''), /^[=+\-@]/, `celda con fórmula: ${cell}`);
      }
    }
    assert.strictEqual(r.tsv.split('\n').length, 3, 'el TSV tiene encabezado + 2 filas');
    assert.match(r.offers, /,12\.50,5\.00,EUR,/, 'precio y envío de la oferta, en la moneda de la tienda');
    assert.match(r.offers, /,Germany,99\.5%,'@SUM\(1\+1\),/, 'país, reputación y artista del disco');
  });
});
