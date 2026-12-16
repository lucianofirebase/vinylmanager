/**
 * Datos hostiles de Discogs (títulos, artistas, vendedores, países, IDs y URLs de ofertas son texto ajeno):
 * - nada de eso puede meter HTML en la página ni enlaces javascript: (el enlace "Ver oferta" armaba el href con
 *   el ID y la URL de la oferta sin escapar);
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

  test('las exportaciones no dejan fórmulas ni filas rotas', async () => {
    const r = await ctx.page.evaluate(() => {
      const wants = [{ id: 1, artist: '@SUM(1+1)', title: '=HYPERLINK("http://x","clic")', year: 1999 }, { id: 2, artist: 'A\tB', title: 'línea\nnueva', year: 2000 }];
      const listings = [{ sellerName: '+cmd', artist: '-2+3', releaseTitle: '=1+1', price: 12.5, currency: 'EUR', shippingVal: 5, releaseId: 1 }];
      return { csv: generateWantsCSV(wants), offers: generateOffersCSV(listings), tsv: generateWantsTSV(wants) };
    });
    for (const out of [r.csv, r.offers, r.tsv]) {
      for (const line of out.replace(/^﻿/, '').split('\n').slice(1)) {
        for (const cell of line.split(/[,\t]/)) assert.doesNotMatch(cell.replace(/^"/, ''), /^[=+\-@]/, `celda con fórmula: ${cell}`);
      }
    }
    assert.strictEqual(r.tsv.split('\n').length, 3, 'el TSV tiene encabezado + 2 filas');
    assert.match(r.offers, /,12\.5,/, 'los números siguen siendo números');
  });
});
