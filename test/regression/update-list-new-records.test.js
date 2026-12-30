/**
 * "Actualizar lista" cuando agregaste discos en Discogs: los busca en las tiendas y los suma a lo que ya había.
 * Antes fallaba apenas había uno nuevo ("BATCH_SIZE is not defined") y quedaba sin buscar. Sin red.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

let ctx;
before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
after(async () => { if (ctx) await ctx.close(); });

test('los discos nuevos de tu lista se buscan y se suman a las tiendas', async () => {
  const r = await ctx.page.evaluate(async () => {
    const alerts = [], asked = [];
    window.alert = (m) => alerts.push(m);
    window.closeAllProxyTabs = window.saveCompletedScanResults = window.verifyDisplayedSellersAsp = () => {};
    window.loadSellerShippingPolicies = async () => {};
    const L = (id) => ({ releaseId: id, listingId: 'l' + id, sellerName: 'tienda', shipsFrom: 'France', currency: 'EUR', priceVal: 20, shippingVal: 8, mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 10, thresholds: {} });
    const want = (id) => ({ id, title: 'Disco ' + id, artist: 'A' });
    state.username = 'tester'; state.buyerCountry = 'Uruguay'; filterMinMatches.value = '1';
    state.wants = [1, 2].map(want); state.allListings = [L(1), L(2)]; groupListingsBySeller();
    window.downloadWantlist = async () => [1, 2, 3, 4, 5, 6].map(want);
    window.scanSingleRelease = async (item, i, total) => { asked.push([item.id, i, total]); return { isFromCache: true, listings: [L(item.id)] }; };
    await refreshWantlistIncremental();
    return { alerts, asked, shop: state.groupedSellers.map(s => [s.name, s.listings.length]), busy: state.isScanning };
  });
  assert.deepStrictEqual(r, { alerts: [], asked: [[3, 0, 4], [4, 1, 4], [5, 2, 4], [6, 3, 4]], shop: [['tienda', 6]], busy: false });
});
