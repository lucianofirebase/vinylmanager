/**
 * Regresión: al elegir el país de destino, onLocationChange (app.js) cortaba con
 * "ReferenceError: displayCurrencySelect is not defined" (la variable solo existía dentro de otra
 * función). No adaptaba la moneda ni recalculaba resultados y estadísticas con el país nuevo.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('cambiar el país de destino', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('adapta la moneda y recalcula los resultados sin errores', async () => {
    const r = await ctx.page.evaluate(() => {
      const errors = [];
      window.addEventListener('error', e => errors.push(e.message));
      let rendered = 0, stats = 0;
      window.renderResults = () => { rendered++; };
      window.calculateAndRenderStats = () => { stats++; };
      window.saveCompletedScanResults = () => {};
      const L = { releaseId: 1, sellerName: 'tienda', shipsFrom: 'Germany', currency: 'EUR', priceVal: 20, rating: 99, ratingCount: 10, thresholds: {}, listingId: '1' };
      state.allListings = [L];
      const display = document.getElementById('display-currency');
      if (display && ![...display.options].some(o => o.value === 'ARS')) display.add(new Option('ARS', 'ARS'));
      if (display) display.value = 'USD';
      const sel = document.getElementById('buyer-country');
      if (![...sel.options].some(o => o.value === 'Argentina')) sel.add(new Option('Argentina', 'Argentina'));
      sel.value = 'Argentina';
      let thrown = null;
      try { onLocationChange(); } catch (e) { thrown = e.message; }
      return {
        thrown, errors,
        expected: getCurrencyForCountry('Argentina'),
        saved: localStorage.getItem('display_currency'),
        display: display ? display.value : null,
        country: localStorage.getItem('buyer_country'),
        rendered, stats, sellers: state.groupedSellers.length
      };
    });
    assert.strictEqual(r.thrown, null);
    assert.deepStrictEqual(r.errors, []);
    assert.strictEqual(r.country, 'Argentina');
    assert.strictEqual(r.saved, r.expected, 'la moneda se adapta al país');
    assert.strictEqual(r.display, r.expected);
    assert.strictEqual(r.rendered, 1, 'los resultados se vuelven a dibujar');
    assert.strictEqual(r.stats, 1, 'las estadísticas se recalculan');
    assert.strictEqual(r.sellers, 1);
  });
});
