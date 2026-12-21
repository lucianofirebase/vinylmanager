/**
 * Presupuesto con "Combinar": no tiene tope de tiendas. La primera compra junta todas las que hagan falta (cada
 * una con su envío); en la tarjeta se ven las 5 que más discos ponen y el resto con "Ver las otras N tiendas".
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('presupuesto: combinar todas las tiendas', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      localStorage.setItem('vsm_budget', JSON.stringify({ stores: 3, priority: 'count' }));
      state.displayCurrency = 'USD'; appStore.setState({ displayCurrency: 'USD' });
      filterRating.value = '0'; filterHasShipping.checked = false; filterMinMatches.value = '1'; filterMinCondition.value = 'any'; filterCountry.value = 'all';
      state.wants = [1, 2, 3, 4, 5, 6, 7, 8].map(id => ({ id, title: 'Disco ' + id, artist: 'Banda' }));
      // Ocho tiendas, un disco distinto cada una: para tenerlos todos hacen falta las ocho.
      state.allListings = state.wants.map(w => ({ releaseId: w.id, listingId: 'L' + w.id, sellerName: 'tienda' + w.id, sellerId: w.id, shipsFrom: 'Germany', currency: 'USD', priceVal: 5 + w.id, shippingVal: 5, rating: 100, ratingCount: 50, mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', thresholds: {} }));
      groupListingsBySeller();
      navigateToView('results-sellers', false);
      renderResults();
    });
    await ctx.page.fill('#budget-amount', '1000');
    await ctx.page.press('#budget-amount', 'Enter');
    await ctx.page.waitForTimeout(150);
  });
  after(async () => { if (ctx) await ctx.close(); });

  const first = () => ctx.page.evaluate(() => {
    const p = document.querySelector('#budget-planner .budget-plan');
    return {
      count: p.querySelector('.budget-plan__headline strong').textContent.trim(),
      facts: p.querySelector('.budget-plan__facts')?.textContent || '',
      stores: p.querySelectorAll('.budget-store').length,
      more: p.querySelector('[data-budget-more]')?.textContent.trim() || ''
    };
  });

  test('la mejor compra usa las ocho tiendas y lo dice', async () => {
    const r = await first();
    assert.strictEqual(r.count, '8 discos');
    assert.match(r.facts, /8 tiendas, cada una con su envío/);
    assert.match(r.facts, /están todos los discos que se consiguen/);
    assert.strictEqual(r.stores, 5);
    assert.strictEqual(r.more, 'expand_moreVer las otras 3 tiendas');
  });

  test('"Ver las otras" muestra el resto, cada una con su Al carrito', async () => {
    await ctx.page.click('#budget-planner .budget-plan [data-budget-more]');
    const r = await first();
    assert.strictEqual(r.stores, 8);
    assert.strictEqual(r.more, '');
    const carts = await ctx.page.evaluate(() => document.querySelector('#budget-planner .budget-plan').querySelectorAll('[data-action="add-to-cart"]').length);
    assert.strictEqual(carts, 8);
  });

  test('"Una sola" vuelve a una tienda por compra', async () => {
    await ctx.page.click('[data-budget-stores="1"]');
    const stores = await ctx.page.evaluate(() => [...document.querySelectorAll('#budget-planner .budget-plan')].map(p => p.querySelectorAll('.budget-store').length));
    assert.ok(stores.length && stores.every(n => n === 1));
  });
});
