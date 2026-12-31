/**
 * Escanear un disco que está en caché no debe romper el análisis.
 * Antes, scanSingleRelease leía `cacheData` fuera del bloque donde estaba declarado:
 * "cacheData is not defined" cortaba todo el escaneo en cuanto un disco venía de caché.
 */
const { test, describe } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

for (const mode of ['extension', 'web']) {
  describe(`escaneo desde caché (${mode})`, () => {
    test('devuelve las copias guardadas sin error', async () => {
      const ctx = await openDashboard({ mode });
      try {
        const r = await ctx.page.evaluate(async () => {
          localStorage.setItem('use_scan_cache', 'true');
          document.getElementById('buyer-country').value = 'Uruguay';
          const key = 'release_42_uruguay';
          const entry = {
            version: cacheRepository.SCAN_DATA_VERSION, timestamp: Date.now() - 30 * 60 * 1000, worldCountExact: true, totalWorldListings: 3,
            unshippableCount: 1, unshippableLocations: ['Japan'], communityStats: null,
            listings: [{ releaseId: 42, listingId: '4201', sellerName: 'jeff', priceVal: 20, currency: 'EUR' }, { releaseId: 42, listingId: '4202', sellerName: 'decks', priceVal: 25, currency: 'EUR' }]
          };
          if (typeof chrome !== 'undefined' && chrome.storage) await new Promise(res => chrome.storage.local.set({ [key]: entry }, res));
          else localStorage.setItem(key, JSON.stringify(entry));
          window.fetchThroughTab = () => { throw new Error('no debería ir a Discogs: está en caché'); };
          const res = await scanSingleRelease({ id: 42, title: 'Disco', artist: 'A' }, 0, 1, '');
          return { isFromCache: res.isFromCache, count: res.listings.length, exact: res.worldCountExact, world: res.totalWorldListings };
        });
        assert.deepStrictEqual(r, { isFromCache: true, count: 2, exact: true, world: 3 });
      } finally {
        await ctx.close();
      }
    });
  });
}
