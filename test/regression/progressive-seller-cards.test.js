/**
 * El ranking de vendedores se dibuja de a tandas: con cientos de vendedores, armar todas las tarjetas
 * de una vez trababa la página 1-2 s en cada cambio de filtro (reportado con "Envío gratis" activo).
 * Las primeras tarjetas aparecen al instante y el resto se dibuja a medida que se baja: dibujar 2.000 tiendas
 * que nadie mira eran ~260.000 elementos y casi 1 s de trabajo por filtro.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const SETUP = (n) => {
  const L = [];
  for (let s = 0; s < n; s++) {
    for (let k = 0; k < 2 + (s % 3); k++) {
      L.push({ releaseId: 1 + ((s + k) % 50), sellerName: 'tienda' + s, shipsFrom: 'Germany', currency: 'EUR', priceVal: 10 + (s % 20), shippingVal: 8,
        mediaCondition: 'Near Mint (NM or M-)', sleeveCondition: 'Very Good Plus (VG+)', rating: 99.5, ratingCount: 100, thresholds: {}, listingId: `t${s}k${k}` });
    }
  }
  state.wants = Array.from({ length: 50 }, (_, i) => ({ id: i + 1, title: 'Disco ' + i, artist: 'A' }));
  state.allListings = L;
  groupListingsBySeller();
  state.groupedSellers.forEach(s => { s.aspChecked = true; s.shippingPolicy = { country: state.buyerCountry || 'Uruguay', status: 'ok' }; });
  document.getElementById('filter-min-matches').value = '1';
  navigateToView('results-sellers', false);
  switchTab('sellers');
};
const settle = () => new Promise(r => setTimeout(r, 1500));

describe('ranking de vendedores progresivo', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('las primeras tarjetas aparecen al instante; el resto, al bajar; sin repetidas', async () => {
    const r = await ctx.page.evaluate(async ([src, n]) => {
      (0, eval)('(' + src + ')')(n);
      window.scrollTo(0, 0);
      renderResults();
      const count = () => document.querySelectorAll('#results-grid > .seller-card').length;
      const immediate = count();
      renderResults(); // un cambio de filtro mientras se completa el anterior
      await new Promise(r => setTimeout(r, 600));
      const atTop = count();
      const minHeight = document.getElementById('results-grid').style.minHeight;
      for (let i = 0; i < 40 && count() < state.visibleSellers.length; i++) {
        window.scrollTo(0, document.documentElement.scrollHeight);
        await new Promise(r => setTimeout(r, 60));
      }
      const ids = [...document.querySelectorAll('#results-grid > .seller-card')].map(c => c.id);
      window.scrollTo(0, 0);
      return { immediate, atTop, total: ids.length, unique: new Set(ids).size, visible: state.visibleSellers.length, minHeight,
        sentinelLeft: !!document.querySelector('#results-grid .seller-cards-more') };
    }, [SETUP.toString(), 300]);
    assert.ok(r.immediate > 0 && r.immediate < 100, `al instante se dibujan pocas tarjetas (${r.immediate})`);
    assert.ok(r.atTop < r.visible, `arriba de todo no se dibujan las ${r.visible} (${r.atTop})`);
    assert.strictEqual(r.minHeight, '', 'la grilla suelta el alto reservado');
    assert.strictEqual(r.total, r.visible, 'bajando hasta el final están todas las tarjetas');
    assert.strictEqual(r.unique, r.total, 'sin tarjetas repetidas');
    assert.strictEqual(r.sentinelLeft, false, 'con todas dibujadas no queda la marca del final');
  });

  test('las tarjetas de las últimas tandas se abren y cierran (eventos enlazados una sola vez)', async () => {
    await settle();
    const r = await ctx.page.evaluate(() => {
      const last = state.visibleSellers[state.visibleSellers.length - 1].name;
      const btn = document.querySelector(`#seller-card-${CSS.escape(last)} .btn-collapse`);
      btn.click();
      const open = document.getElementById('details-' + last).style.display !== 'none';
      btn.click();
      const closed = document.getElementById('details-' + last).style.display === 'none';
      return { open, closed };
    });
    assert.deepStrictEqual(r, { open: true, closed: true });
  });

  test('la compra inteligente puede ir a un vendedor que todavía no se dibujó', async () => {
    const r = await ctx.page.evaluate(() => {
      renderResults();
      const last = state.visibleSellers[state.visibleSellers.length - 1].name;
      const before = !!document.getElementById('seller-card-' + last);
      expandSellerCard(last);
      const details = document.getElementById('details-' + last);
      return { before, exists: !!details, open: details && details.style.display !== 'none', total: document.querySelectorAll('#results-grid > .seller-card').length, visible: state.visibleSellers.length };
    });
    assert.strictEqual(r.before, false);
    assert.strictEqual(r.exists, true);
    assert.strictEqual(r.open, true);
    assert.strictEqual(r.total, r.visible);
  });
});
