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
      const btn = [...document.querySelectorAll('#smart-purchase-card span')].find(s => /VER SUS \d+ DISCOS/.test(s.textContent));
      const card = document.querySelector('.seller-card');
      return {
        tarjetas: document.querySelectorAll('#smart-purchase-card .smart-purchase-option').length,
        lote: btn && btn.textContent.trim(),
        tarjeta: card && card.textContent.replace(/\s+/g, ' ').match(/COINCIDENCIAS (\d+) DE 5/)[1],
        originalIntacto: state.groupedSellers[0].listings.length,
        nota: document.querySelector('#smart-purchase-card .smart-purchase-filtered-note').textContent.trim()
      };
    });
    assert.strictEqual(r.tarjetas, 1, 'una sola tienda: mayor catálogo y más barata a la vez, una tarjeta');
    assert.strictEqual(r.lote, 'VER SUS 2 DISCOS');
    assert.strictEqual(r.tarjeta, '2');
    assert.strictEqual(r.originalIntacto, 5);
    assert.strictEqual(r.nota, 'Vende 5 · 2 pasan tus filtros');
  });

  test('dos tiendas distintas: dos tarjetas y el ahorro de envío como frase, sin signo menos', async () => {
    const r = await ctx.page.evaluate(() => {
      const L = (releaseId, seller, price) => ({ releaseId, sellerName: seller, shipsFrom: 'Italy', currency: 'EUR', priceVal: price, shippingVal: 5,
        mediaCondition: 'M', sleeveCondition: 'M', rating: 100, ratingCount: 10, thresholds: {}, listingId: seller + releaseId });
      state.wants = [1, 2, 3, 4, 5].map(id => ({ id, title: 'Disco ' + id, artist: 'A' }));
      // "grande" tiene 5 discos caros; "barata" tiene 3 baratos.
      state.allListings = [1, 2, 3, 4, 5].map(id => L(id, 'grande', 60)).concat([1, 2, 3].map(id => L(id, 'barata', 8)));
      groupListingsBySeller();
      filterMinCondition.value = 'all';
      switchTab('sellers');
      renderResults();
      const cards = [...document.querySelectorAll('#smart-purchase-card .smart-purchase-option')];
      return {
        tiendas: cards.map(c => c.querySelector('[data-scroll-to]').getAttribute('data-scroll-to')),
        ahorro: cards.map(c => { const el = c.querySelector('.smart-purchase-savings'); return el ? el.textContent.replace(/\s+/g, ' ').trim() : null; }),
        texto: document.getElementById('smart-purchase-card').textContent
      };
    });
    assert.deepStrictEqual(r.tiendas, ['grande', 'barata']);
    assert.match(r.ahorro[0], /^savings Ahorrás .+ de envío comprando los 5 discos juntos\.≈ estimado$/);
    assert.doesNotMatch(r.texto, /AHORRO EN FLETE|-\s*€|EXAMINAR LOTE/);
  });
});
