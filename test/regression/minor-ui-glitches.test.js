/**
 * Menores de la prueba "intentar romperla" (docs/prueba-como-usuario-2026-12-15.md):
 * - doble clic en el botón que abre un diálogo: el segundo clic caía en el fondo y lo cerraba;
 * - el contador "N coincidencias" del encabezado no bajaba a 0 cuando la búsqueda dejaba 0 vendedores.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('menores de interfaz', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('el segundo clic de un doble clic no cierra el diálogo recién abierto', async () => {
    const r = await ctx.page.evaluate(() => {
      const modal = document.getElementById('scan-cache-modal');
      modal.style.display = 'flex';
      modal.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));
      const afterDouble = modal.style.display;
      modal.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      return { afterDouble, afterSingle: modal.style.display };
    });
    assert.strictEqual(r.afterDouble, 'flex');
    assert.strictEqual(r.afterSingle, 'none', 'un clic simple en el fondo sigue cerrando');
  });

  test('el contador de coincidencias baja a 0 si la búsqueda no deja vendedores', async () => {
    const r = await ctx.page.evaluate(() => {
      document.getElementById('buyer-country').value = 'Uruguay';
      document.getElementById('filter-min-matches').value = '1';
      state.wants = [{ id: 1, title: 'Heart of Glass', artist: 'Blondie' }];
      state.allListings = [{ releaseId: 1, sellerName: 'tienda', sellerId: 1, shipsFrom: 'Uruguay', currency: 'USD', priceVal: 10, shippingVal: 5, rating: 99, ratingCount: 10, thresholds: {} }];
      groupListingsBySeller();
      filterRating.value = '0';
      if (filterHasShipping) filterHasShipping.checked = false;
      filterMinCondition.value = 'any';
      filterCountry.value = 'all';
      filterSearchRelease.value = '';
      renderResults();
      const before = document.getElementById('ticker-matches-count').textContent;
      filterSearchRelease.value = 'zzzqqq';
      renderResults();
      return { before, after: document.getElementById('ticker-matches-count').textContent };
    });
    assert.notStrictEqual(r.before, '0');
    assert.strictEqual(r.after, '0');
  });
});
