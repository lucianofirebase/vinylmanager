/**
 * Resultados en ventanas angostas (encontrado probando con una cuenta real a 921 px):
 * - la tarjeta de vendedor dejaba el nombre en 0 px de ancho (los números y botones se quedaban con la fila);
 * - la tira de pestañas se achicaba y "Lista de deseos" quedaba cortada contra el orden y el buscador.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const WIDTHS = [375, 768, 921, 980, 1100, 1300];

describe('resultados en distintos anchos', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    // Sin red no carga la fuente de íconos (Material Symbols) y cada ícono se dibuja como su nombre
    // ("expand_more"): en CI (Linux, letras más anchas) eso solo cortaba las pestañas 90 px. Con la fuente cargada
    // el ícono es un cuadrado de 1em; se simula así para medir el layout real.
    await ctx.page.addStyleTag({ content: '.material-symbols-outlined { display: inline-block; width: 1em; overflow: hidden; white-space: nowrap; }' });
    await ctx.page.evaluate(() => {
      state.wants = [1, 2, 3].map(id => ({ id, title: 'Disco ' + id, artist: 'Artista' }));
      state.allListings = [1, 2, 3].map(id => ({ releaseId: id, sellerName: 'tienda.larga.de', sellerId: 7, shipsFrom: 'Germany', currency: 'EUR',
        priceVal: 20, shippingVal: 10, mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 99.5, ratingCount: 298941, thresholds: {}, listingId: 'l' + id }));
      document.getElementById('buyer-country').value = 'Uruguay';
      document.getElementById('filter-min-matches').value = '1';
      groupListingsBySeller();
      navigateToView('results-sellers', false);
      switchTab('sellers');
      renderResults();
      flushSellerCards();
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  for (const width of WIDTHS) {
    test(`${width} px: el nombre del vendedor se ve y las pestañas entran`, async () => {
      await ctx.page.setViewportSize({ width, height: 900 });
      await ctx.page.waitForTimeout(150);
      const r = await ctx.page.evaluate(() => {
        const card = document.querySelector('#results-grid .seller-card');
        const name = [...card.querySelectorAll('span')].find(s => s.children.length === 0 && /tienda\.larga\.de/i.test(s.textContent));
        const tabs = document.getElementById('tab-navigation');
        return { nameWidth: name.getBoundingClientRect().width, tabsOverflow: tabs.scrollWidth - tabs.clientWidth };
      });
      assert.ok(r.nameWidth >= 80, `ancho del nombre: ${r.nameWidth}`);
      if (width >= 768) assert.ok(r.tabsOverflow <= 1, `pestañas cortadas por ${r.tabsOverflow} px`);
    });
  }
});
