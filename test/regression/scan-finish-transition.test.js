/**
 * Fin del escaneo: el panel muestra "Análisis completo", se cierra con fundido y recién después
 * se ven los resultados (antes el panel desaparecía de golpe y los resultados saltaban).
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

  test('termina con "Análisis completo", cierra el panel y después muestra resultados', async () => {
    const page = ctx.page;
    await runScan(page);
    const atEnd = await page.evaluate(() => ({
      title: document.getElementById('status-title').textContent.trim(),
      detail: document.getElementById('progress-text').textContent.trim(),
      panelVisible: document.getElementById('status-card').style.display !== 'none',
      resultsHeld: document.body.classList.contains('is-finishing-scan')
    }));
    assert.deepStrictEqual(atEnd, { title: 'Análisis completo', detail: '1 tienda · 3 ofertas', panelVisible: true, resultsHeld: true });

    await page.waitForFunction(() => document.getElementById('status-card').style.display === 'none', null, { timeout: 4000 });
    const after = await page.evaluate(() => ({
      held: document.body.classList.contains('is-finishing-scan'),
      revealing: document.getElementById('filter-toolbar').getAnimations().length > 0,
      listAnimated: document.querySelector('.results-container').getAnimations().length > 0 || document.querySelector('.results-container').classList.contains('restore-reveal'),
      leftover: document.getElementById('status-card').className
    }));
    assert.strictEqual(after.held, false);
    assert.strictEqual(after.revealing, true, 'los filtros entran con fundido');
    assert.strictEqual(after.listAnimated, false, 'la lista no se anima (con cientos de tiendas se veía vacía mientras se repintaba)');
    assert.strictEqual(after.leftover, 'scan-station-card', 'el panel queda limpio para el próximo escaneo');
  });

  test('si se cancela, el panel se cierra sin esperar', async () => {
    const page = ctx.page;
    await runScan(page, { cancel: true });
    await page.waitForFunction(() => document.getElementById('status-card').style.display === 'none', null, { timeout: 1500 });
    assert.strictEqual(await page.evaluate(() => document.body.classList.contains('is-finishing-scan')), false);
  });
});
