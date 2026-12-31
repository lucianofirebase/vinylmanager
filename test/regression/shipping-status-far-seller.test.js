/**
 * La política de envío se consultaba solo para los primeros 20 vendedores del ranking: uno en el puesto 87
 * quedaba en "Consultando envío a Uruguay…" para siempre, aunque el usuario lo tuviera en pantalla o lo
 * refrescara (↻). Ahora una tarjeta en "Consultando" pide su política al aparecer en pantalla.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('envío de un vendedor lejos de los primeros 20', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('después de un ↻, al bajar hasta el vendedor 50, su tarjeta deja de decir "Consultando"', async () => {
    const r = await ctx.page.evaluate(async () => {
      const N = 50;
      // El vendedor i tiene N - i discos: así el ranking queda en orden (s0 primero, s49 último).
      state.wants = Array.from({ length: N }, (_, i) => ({ id: i + 1, title: 'D' + i, artist: 'A' }));
      state.allListings = [];
      for (let i = 0; i < N; i++) for (let k = 0; k < N - i; k++) {
        state.allListings.push({ releaseId: k + 1, sellerName: 's' + i, sellerId: 1000 + i, shipsFrom: 'Germany', currency: 'EUR',
          priceVal: 10, shippingVal: 8, mediaCondition: 'Near Mint (NM or M-)', sleeveCondition: 'Very Good Plus (VG+)',
          rating: 99.5, ratingCount: 100, thresholds: {}, listingId: `l${i}-${k}` });
      }
      window.resolveSellerId = async () => null;
      discogsShippingService.clearCache();
      const asked = [];
      discogsShippingService.fetchFn = async (url) => {
        asked.push(/seller_id=(\d+)/.exec(url)[1]);
        return { currency: 'EUR', policies: [{ countries: ['Uruguay'], methods: [{ name: 'Std', price: 12, currency: 'EUR' }] }] };
      };
      document.getElementById('buyer-country').value = 'Uruguay';
      groupListingsBySeller();
      document.getElementById('filter-min-matches').value = '1';
      navigateToView('results-sellers', false);
      switchTab('sellers');
      renderResults();
      flushSellerCards();
      const chip = () => document.querySelector('#shipping-policy-badge-s49 [data-ship-state]').dataset.shipState;
      await new Promise(res => setTimeout(res, 10000)); // las primeras tandas (200 ms entre consultas)
      // Lo que hace el ↻ de un vendedor al terminar: reagrupa (objetos nuevos) y vuelve a dibujar.
      groupListingsBySeller();
      renderResults();
      flushSellerCards();
      await new Promise(res => setTimeout(res, 1500));
      const beforeScroll = chip();
      document.getElementById('seller-card-s49').scrollIntoView(); // cerrada no muestra la etiqueta: cuenta la tarjeta
      for (let i = 0; i < 40 && chip() === 'loading'; i++) await new Promise(res => setTimeout(res, 250));
      return { beforeScroll, after: chip(), askedLast: asked.includes('1049') };
    });
    assert.strictEqual(r.beforeScroll, 'loading', 'fuera de pantalla todavía no se consulta');
    assert.strictEqual(r.after, 'ships', 'en pantalla se consulta y muestra el resultado');
    assert.ok(r.askedLast);
  });
});
