/**
 * La compra inteligente cuenta las mismas ofertas que la tarjeta del vendedor en el ranking:
 * las que pasan el filtro de estado. Antes "EXAMINAR LOTE (50 DISCOS)" contaba todas las ofertas
 * del vendedor y la tarjeta, con estado Mint, mostraba 12.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('compra inteligente con filtro de estado', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('el lote de la Opción 1 cuenta solo los discos que pasan el filtro', async () => {
    const r = await ctx.page.evaluate(() => {
      const L = (releaseId, cond) => ({ releaseId, sellerName: 'vinylminded', shipsFrom: 'Italy', currency: 'EUR', priceVal: 20, shippingVal: 5,
        mediaCondition: cond, sleeveCondition: cond, rating: 100, ratingCount: 10, thresholds: {}, listingId: String(releaseId) });
      state.wants = [1, 2, 3, 4, 5].map(id => ({ id, title: 'Disco ' + id, artist: 'A' }));
      state.allListings = [L(1, 'M'), L(2, 'M'), L(3, 'VG'), L(4, 'VG'), L(5, 'VG')];
      groupListingsBySeller();
      filterMinCondition.value = 'M';
      switchTab('sellers');
      renderResults();
      const btn = [...document.querySelectorAll('#smart-purchase-card span')].find(s => /EXAMINAR LOTE/.test(s.textContent));
      const card = document.querySelector('.seller-card');
      return {
        lote: btn && btn.textContent.trim(),
        tarjeta: card && card.textContent.replace(/\s+/g, ' ').match(/COINCIDENCIAS (\d+) DE 5/)[1],
        originalIntacto: state.groupedSellers[0].listings.length,
        nota: document.querySelector('#smart-purchase-card .smart-purchase-filtered-note').textContent.trim()
      };
    });
    assert.strictEqual(r.lote, 'EXAMINAR LOTE (2 DISCOS)');
    assert.strictEqual(r.tarjeta, '2');
    assert.strictEqual(r.originalIntacto, 5);
    assert.strictEqual(r.nota, 'Vende 5 · 2 pasan tus filtros');
  });
});
