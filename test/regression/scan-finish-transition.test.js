/**
 * Fin del análisis: las tiendas, que ya se venían viendo, quedan para usar ahí mismo, y el panel dice "Análisis
 * completo" y se cierra solo.
 * Discogs se reemplaza por respuestas fijas (sin red).
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('transición del escaneo a los resultados', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  async function runScan(page, { cancel = false } = {}) {
    await page.evaluate(({ cancel }) => {
      DiscogsOAuth.isConnected = () => true; // cuenta conectada (requisito para escanear)
      window.closeAllProxyTabs = () => {};
      window.saveScanSession = () => {};
      window.clearScanSession = () => {};
      window.saveCompletedScanResults = () => {};
      window.loadSellerShippingPolicies = async () => {};
      window.verifyDisplayedSellersAsp = () => {};
      const L = (releaseId) => ({ releaseId, sellerName: 'jeff', shipsFrom: 'France', currency: 'EUR', priceVal: 20, shippingVal: 8,
        mediaCondition: 'M', sleeveCondition: 'M', rating: 100, ratingCount: 10, thresholds: {}, listingId: String(releaseId) });
      window.scanSingleRelease = async (item) => {
        if (cancel) state.cancelRequested = true;
        return { isFromCache: true, listings: [L(item.id)] };
      };
      const sel = document.getElementById('buyer-country');
      sel.value = 'Uruguay';
      state.buyerCountry = 'Uruguay';
      state.username = 'tester';
      state.wants = [1, 2, 3].map(id => ({ id, title: 'Disco ' + id, artist: 'A' }));
      state.allListings = [];
      state.groupedSellers = [];
      window.__scanDone = startMarketplaceScan(0);
    }, { cancel });
    await page.evaluate(() => window.__scanDone);
  }

  test('termina con "Análisis completo" y los resultados ya puestos; el panel se va solo', async () => {
    const page = ctx.page;
    await runScan(page);
    const atEnd = await page.evaluate(() => ({
      title: document.getElementById('status-title').textContent,
      tally: document.getElementById('scan-tally').textContent,
      panelVisible: document.getElementById('status-card').style.display !== 'none',
      canCancel: getComputedStyle(document.getElementById('cancel-scan-btn')).visibility === 'visible',
      shops: [...document.querySelectorAll('#results-grid .seller-card')].filter(c => c.offsetParent && c.querySelector('.listings-details')).length,
      locked: Boolean(document.querySelector('.results-container').inert)
    }));
    assert.deepStrictEqual(atEnd, { title: 'Análisis completo', tally: 'Encontradas: 1 tienda, 3 ofertas', panelVisible: true, canCancel: false, shops: 1, locked: false });

    await page.waitForFunction(() => document.getElementById('status-card').style.display === 'none', null, { timeout: 4000 });
    assert.deepStrictEqual(await page.evaluate(() => [document.getElementById('status-card').className, document.body.classList.contains('has-scan-panel')]), ['scan-panel', false], 'queda limpio para el próximo análisis');
  });

  test('si se cancela, el panel se cierra sin esperar', async () => {
    const page = ctx.page;
    await runScan(page, { cancel: true });
    await page.waitForFunction(() => document.getElementById('status-card').style.display === 'none', null, { timeout: 1500 });
  });
});
