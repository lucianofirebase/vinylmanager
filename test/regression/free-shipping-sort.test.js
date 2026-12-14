/**
 * El orden "Envío gratis desbloqueado" aparece solo con el filtro Envío gratis activo,
 * ordena los vendedores con envío gratis desbloqueado primero, y si se apaga el filtro
 * estando elegido, el orden vuelve a "Mayor coincidencia".
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('orden por envío gratis desbloqueado', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('solo con el filtro activo, ordena y se desarma al apagar el filtro', async () => {
    const r = await ctx.page.evaluate(() => {
      const L = (releaseId, seller) => ({ releaseId, sellerName: seller, shipsFrom: 'France', currency: 'USD', priceVal: 20, shippingVal: 8,
        mediaCondition: 'M', sleeveCondition: 'M', rating: 100, ratingCount: 10, thresholds: {}, listingId: seller + releaseId });
      state.wants = [1, 2, 3].map(id => ({ id, title: 'Disco ' + id, artist: 'A' }));
      state.allListings = [L(1, 'muchos'), L(2, 'muchos'), L(3, 'muchos'), L(1, 'gratis'), L(2, 'gratis')];
      groupListingsBySeller();
      // "gratis" tiene un umbral de envío gratis ya alcanzado; "muchos" tiene más discos.
      const g = state.groupedSellers.find(s => s.name === 'gratis');
      g.freeShippingThreshold = { amount: 10, currency: 'USD' };
      g.hasFreeShippingUnlocked = true;
      g.officialShippingPrice = 0;
      const m = state.groupedSellers.find(s => s.name === 'muchos');
      m.freeShippingThreshold = { amount: 500, currency: 'USD' };
      navigateToView('results-sellers', false);
      switchTab('sellers');
      renderResults();

      const opt = () => sortBy.querySelector('option[value="free-unlocked"]');
      const order = () => state.visibleSellers.map(s => s.name);
      const out = { hiddenSinFiltro: opt().hidden };
      filterFreeShipping.checked = true;
      filterFreeShipping.dispatchEvent(new Event('change', { bubbles: true }));
      out.hiddenConFiltro = opt().hidden;
      out.ordenNormal = order();
      sortBy.value = 'free-unlocked';
      sortBy.dispatchEvent(new Event('change', { bubbles: true }));
      out.ordenGratis = order();
      filterFreeShipping.checked = false;
      filterFreeShipping.dispatchEvent(new Event('change', { bubbles: true }));
      out.ordenAlApagar = sortBy.value;
      out.hiddenAlApagar = opt().hidden;
      return out;
    });
    assert.deepStrictEqual(r, {
      hiddenSinFiltro: true,
      hiddenConFiltro: false,
      ordenNormal: ['muchos', 'gratis'],
      ordenGratis: ['gratis', 'muchos'],
      ordenAlApagar: 'matches-desc',
      hiddenAlApagar: true
    });
  });
});
