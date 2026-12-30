/**
 * Si al empezar un escaneo seguían llegando envíos de los resultados anteriores, al terminar esa consulta la app
 * redibujaba en pleno escaneo con lo poco leído: aparecía "No se encontraron vendedores" debajo del panel.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('durante el escaneo no se dibujan resultados parciales', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  const scan = (mode) => ctx.page.evaluate(async (mode) => {
    DiscogsOAuth.isConnected = () => true;
    window.closeAllProxyTabs = window.saveScanSession = window.clearScanSession = window.saveCompletedScanResults = () => {};
    window.loadSellerShippingPolicies = async () => {};
    window.verifyDisplayedSellersAsp = () => {};
    window.alert = () => {};
    const L = (id) => ({ releaseId: id, listingId: String(id), sellerName: 'tienda', sellerId: 1, shipsFrom: 'France', currency: 'EUR', priceVal: 20, shippingVal: 8,
      mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 10, thresholds: {} });
    document.getElementById('buyer-country').value = state.buyerCountry = 'Uruguay';
    state.username = 'tester';
    state.wants = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, title: 'Disco ' + (i + 1), artist: 'A' }));
    state.allListings = mode === 'cancel' ? state.wants.map(w => L(w.id)) : [];
    filterMinMatches.value = '10'; filterHasShipping.checked = false; filterRating.value = '0'; filterCountry.value = 'all';
    if (mode === 'cancel') groupListingsBySeller(); else state.groupedSellers = [];
    const shown = (id) => getComputedStyle(document.getElementById(id)).display !== 'none';
    const mid = [];
    let calls = 0;
    window.scanSingleRelease = async (item) => {
      if (++calls === 7) {
        // Lo que hace la consulta de envíos anterior cuando termina (scheduleTableRedraw).
        groupListingsBySeller();
        renderResults();
        mid.push({ panel: shown('status-card'), noResults: shown('no-results-state'), filters: shown('filter-toolbar') });
        if (mode === 'cancel') cancelScan();
        if (mode === 'error') throw new Error('se cortó');
      }
      return { isFromCache: true, listings: [L(item.id)] };
    };
    await startMarketplaceScan(0);
    return { mid, onHold: state.resultsOnHold, sellers: state.groupedSellers.length, noResults: shown('no-results-state'), wrapper: shown('results-view-wrapper') };
  }, mode);

  // Los filtros se ven, pero trabados (scan-in-corner.test.js).
  const MID = [{ panel: true, noResults: false, filters: true }];

  test('un redibujo a mitad de escaneo no muestra nada; al terminar aparecen los resultados', async () => {
    assert.deepStrictEqual(await scan('ok'), { mid: MID, onHold: false, sellers: 1, noResults: false, wrapper: true });
  });

  test('al cancelar vuelven los resultados anteriores', async () => {
    assert.deepStrictEqual(await scan('cancel'), { mid: MID, onHold: false, sellers: 1, noResults: false, wrapper: true });
  });

  test('si el escaneo se corta por un error, se muestra lo encontrado con los filtros de siempre', async () => {
    const r = await scan('error');
    assert.deepStrictEqual(r.mid, MID);
    assert.strictEqual(r.onHold, false);
    assert.strictEqual(r.noResults, true, 'terminado el escaneo, el aviso de filtros sí corresponde (6 discos, mínimo 10)');
  });
});
