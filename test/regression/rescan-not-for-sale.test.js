/**
 * Botón "Reescanear" de "Discos sin stock directo": vuelve a consultar Discogs solo para esos
 * discos, sin caché, y actualiza la clasificación (p. ej. un disco que figuraba con 1 copia
 * bloqueada pasa a "Agotados mundialmente"). scanSingleRelease se reemplaza (sin red).
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('reescanear solo los discos sin stock directo', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('reescanea en vivo solo esos discos y actualiza las pestañas', async () => {
    const r = await ctx.page.evaluate(async () => {
      window.saveCompletedScanResults = () => {};
      const L = (releaseId) => ({ releaseId, sellerName: 'vinylhaus', shipsFrom: 'Germany', currency: 'EUR', priceVal: 20, shippingVal: 5,
        mediaCondition: 'NM', sleeveCondition: 'VG+', rating: 99, ratingCount: 10, thresholds: {}, listingId: String(releaseId) });
      state.wants = [
        { id: 1, title: 'Con stock', artist: 'A' },
        { id: 2, title: 'Guaita', artist: 'B', totalWorldListings: 1, unshippableCount: 1, isBlockedByShipping: true, forSaleCount: 1 }
      ];
      state.allListings = [L(1)];
      groupListingsBySeller();
      const calls = [];
      window.scanSingleRelease = async (item, i, total, est, options) => {
        calls.push({ id: item.id, forceLive: !!(options && options.forceLive) });
        return { listings: [], totalWorldListings: 0, unshippableCount: 0, worldCountExact: true, isBlockedByShipping: false };
      };
      switchTab('stats');
      calculateAndRenderStats();
      const btn = document.getElementById('btn-rescan-not-for-sale');
      const label = btn && btn.textContent.replace(/\s+/g, ' ').trim();
      btn.click();
      for (let t = 0; t < 50 && (calls.length === 0 || state.isScanning); t++) await new Promise(res => setTimeout(res, 50));
      await new Promise(res => setTimeout(res, 50));
      const zeroTab = document.querySelector('.not-for-sale-tab-btn[data-filter="zero"]').textContent.replace(/\s+/g, ' ').trim();
      return { label, calls, zeroTab, keptListings: state.allListings.map(l => l.releaseId) };
    });
    assert.match(r.label, /REESCANEAR \(1\)/);
    assert.deepStrictEqual(r.calls, [{ id: 2, forceLive: true }]);
    assert.match(r.zeroTab, /AGOTADOS MUNDIALMENTE \(1\)/);
    assert.deepStrictEqual(r.keptListings, [1]);
  });
});
