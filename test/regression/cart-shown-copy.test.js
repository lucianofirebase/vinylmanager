/**
 * "Al carrito" lleva la copia que muestra la tarjeta. Una tienda puede tener dos copias del mismo disco: con "VG+ o
 * superior" se ve la de VG+, y el carrito agregaba la más barata, en peor estado.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('el carrito lleva la copia que se muestra', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      const L = (releaseId, listingId, priceVal, mediaCondition) => ({ releaseId, listingId, sellerName: 'mixta', shipsFrom: 'Germany', currency: 'USD', priceVal,
        shippingVal: 10, mediaCondition, sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 500, thresholds: {} });
      state.wants = [1, 2].map(id => ({ id, title: 'Disco ' + id, artist: 'Banda' }));
      state.allListings = [L(1, '101', 5, 'Good (G)'), L(1, '102', 20, 'Mint (M)'), L(2, '201', 22, 'Near Mint (NM or M-)')];
      filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'VG+'; filterHasShipping.checked = false; filterCountry.value = 'all';
      groupListingsBySeller(); navigateToView('results-sellers', false); renderResults();
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  const addFrom = (selector) => ctx.page.evaluate(async (sel) => {
    localStorage.removeItem(DiscogsCart.CART_MEMORY_KEY);
    refreshCartButtons();
    const asked = [];
    window.fetchThroughTab = async (u) => {
      const m = String(u).match(/[?&]add=(\d+)/); if (m) asked.push(m[1]);
      return '<html>' + ' '.repeat(2500) + asked.map(id => `<a href="/sell/cart/?remove=${id}">x</a>`).join('') + '</html>';
    };
    await addSellerToCart(document.querySelector(sel));
    await new Promise(r => setTimeout(r, 200));
    return { asked: asked.sort(), done: document.querySelector(sel).disabled };
  }, selector);

  test('desde la tarjeta de la tienda, y queda como "Ya en el carrito"', async () => {
    assert.deepStrictEqual(await addFrom('#seller-card-mixta [data-action="add-to-cart"]'), { asked: ['102', '201'], done: true });
  });

  test('desde las opciones de compra', async () => {
    assert.deepStrictEqual(await addFrom('#smart-purchase-card [data-action="add-to-cart"]'), { asked: ['102', '201'], done: true });
  });
});
