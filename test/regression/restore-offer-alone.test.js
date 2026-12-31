/**
 * Al abrir la app con un análisis guardado se muestra solo la oferta "Retomá tu último análisis":
 * la lista de deseos ("Marca tus discos favoritos / prioritarios") aparece recién si se elige "Ahora no".
 * Antes aparecían las dos juntas.
 */
const { test, describe } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');
const { cacheRepository } = require('../../discogs-match-extension/js/infrastructure/cache-repository');

const seed = (withSavedScan) => `(() => {
  const wants = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, title: 'Disco ' + (i + 1), artist: 'A', image: '' }));
  localStorage.setItem('discogs_username', 'coutoff7');
  localStorage.setItem('discogs_wants_cache_coutoff7', JSON.stringify(wants));
  if (${withSavedScan}) {
    const L = (r, s) => ({ releaseId: r, sellerName: s, shipsFrom: 'Germany', currency: 'EUR', priceVal: 20, shippingVal: 8, mediaCondition: 'Near Mint (NM or M-)', sleeveCondition: 'Generic', rating: 99, ratingCount: 10, thresholds: {}, listingId: s + r });
    const allListings = [L(1, 'hhv'), L(2, 'hhv'), L(3, 'vinylminded')];
    chrome.storage.local.set({ discogs_completed_scan_coutoff7: { version: ${cacheRepository.SCAN_DATA_VERSION}, timestamp: Date.now() - 3 * 3600e3, wants, allListings,
      groupedSellers: [{ name: 'hhv', listings: allListings.slice(0, 2), shipsFrom: 'Germany', currency: 'EUR', rating: 99 },
                       { name: 'vinylminded', listings: allListings.slice(2), shipsFrom: 'Germany', currency: 'EUR', rating: 99 }] } });
  }
})()`;
const shown = (page) => page.evaluate(() => {
  const vis = id => { const el = document.getElementById(id); return !!el && getComputedStyle(el).display !== 'none'; };
  return { offer: vis('restore-offer-strip'), wantlist: vis('wantlist-manager'), start: vis('empty-state'), results: vis('results-view-wrapper') };
});
const open = (withSavedScan) => openDashboard({ mode: 'extension', initScript: seed(withSavedScan), settleMs: 1500 });

describe('oferta de retomar el análisis, sola', () => {
  test('con un análisis guardado se ve solo la oferta; "Ahora no" muestra la lista de deseos', async () => {
    const ctx = await open(true);
    try {
      assert.deepStrictEqual(await shown(ctx.page), { offer: true, wantlist: false, start: false, results: false });
      // La barra de arriba ya cuenta la lista guardada (antes decía "0 discos" hasta dibujar resultados).
      assert.strictEqual(await ctx.page.textContent('#ticker-wants-count'), '6 discos');
      // Sola en pantalla: tarjeta centrada, no la franja de arriba.
      assert.ok(await ctx.page.$eval('#restore-offer-strip', el => el.classList.contains('restore-offer--alone')));
      await ctx.page.click('#btn-restore-offer-dismiss');
      assert.deepStrictEqual(await shown(ctx.page), { offer: false, wantlist: true, start: false, results: false });
    } finally { await ctx.close(); }
  });

  test('"Restaurar análisis" abre los resultados, sin pasar por la lista de deseos', async () => {
    const ctx = await open(true);
    try {
      await ctx.page.click('#btn-restore-offer-accept');
      await ctx.page.waitForFunction(() => window.currentAppView === 'results-sellers' && getComputedStyle(document.getElementById('results-view-wrapper')).display !== 'none', null, { timeout: 15000 });
      const r = await shown(ctx.page);
      assert.strictEqual(r.offer, false);
      assert.strictEqual(r.wantlist, false);
      assert.strictEqual(r.results, true);
    } finally { await ctx.close(); }
  });

  test('sin análisis guardado, la lista de deseos aparece directamente', async () => {
    const ctx = await open(false);
    try {
      assert.deepStrictEqual(await shown(ctx.page), { offer: false, wantlist: true, start: false, results: false });
    } finally { await ctx.close(); }
  });
});
