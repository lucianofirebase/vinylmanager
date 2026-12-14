/**
 * Los cartelitos [data-tooltip] se dibujan en una capa fija colgada de <body>, así ningún
 * contenedor con overflow (p. ej. la tabla del vendedor) los recorta.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('capa de cartelitos', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('el cartelito del encabezado de la tabla del vendedor queda por encima de todo', async () => {
    await ctx.page.setViewportSize({ width: 1300, height: 900 });
    await ctx.page.evaluate(() => {
      const L = (releaseId) => ({ releaseId, sellerName: 'jeff', shipsFrom: 'France', currency: 'EUR', priceVal: 20, shippingVal: 8,
        mediaCondition: 'M', sleeveCondition: 'M', rating: 100, ratingCount: 10, thresholds: {}, listingId: String(releaseId) });
      state.wants = [1, 2].map(id => ({ id, title: 'Disco ' + id, artist: 'A' }));
      state.allListings = [L(1), L(2)];
      groupListingsBySeller(); navigateToView('results-sellers', false); switchTab('sellers'); renderResults();
      document.querySelector('.btn-collapse').click();
    });
    const header = ctx.page.locator('.listings-details [data-tooltip]').first();
    await header.scrollIntoViewIfNeeded();
    await header.hover();
    await ctx.page.waitForSelector('#tooltip-layer.is-visible');
    const r = await ctx.page.evaluate(() => {
      const layer = document.getElementById('tooltip-layer');
      const target = document.querySelector('.listings-details [data-tooltip]');
      const box = layer.getBoundingClientRect();
      const after = getComputedStyle(target, '::after').content;
      return {
        parentIsBody: layer.parentElement === document.body,
        position: getComputedStyle(layer).position,
        text: layer.textContent.trim(),
        expected: target.getAttribute('data-tooltip').trim(),
        inViewport: box.top >= 0 && box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight && box.height > 0,
        pseudoOff: after === 'none' || after === 'normal'
      };
    });
    assert.ok(r.parentIsBody);
    assert.strictEqual(r.position, 'fixed');
    assert.strictEqual(r.text, r.expected);
    assert.ok(r.inViewport);
    assert.ok(r.pseudoOff, 'el ::after viejo quedó apagado');

    await ctx.page.mouse.move(5, 5);
    await ctx.page.waitForSelector('#tooltip-layer:not(.is-visible)', { state: 'attached' });
  });
});
