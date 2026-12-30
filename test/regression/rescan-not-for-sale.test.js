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
    assert.match(r.label, /Reescanear \(1\)/);
    assert.deepStrictEqual(r.calls, [{ id: 2, forceLive: true }]);
    assert.match(r.zeroTab, /Agotados mundialmente \(1\)/);
    assert.deepStrictEqual(r.keptListings, [1]);
  });

  test('"Actualizar este disco" (en el detalle) y reescaneo de un vendedor: solo sus discos, en vivo', async () => {
    const r = await ctx.page.evaluate(async () => {
      window.saveCompletedScanResults = () => {};
      const L = (releaseId, sellerName) => ({ releaseId, sellerName, shipsFrom: 'Germany', currency: 'EUR', priceVal: 20, shippingVal: 5,
        mediaCondition: 'NM', sleeveCondition: 'VG+', rating: 99, ratingCount: 10, thresholds: {}, listingId: releaseId + sellerName });
      state.wants = [1, 2, 3, 4].map(id => ({ id, title: 'Disco ' + id, artist: 'A' }));
      state.allListings = [L(1, 'vinylhaus'), L(2, 'vinylhaus'), L(3, 'otra_tienda'), L(4, 'otra_tienda')];
      groupListingsBySeller();
      switchTab('sellers');
      renderResults();
      const calls = [];
      window.scanSingleRelease = async (item, i, total, est, options) => {
        calls.push({ id: item.id, forceLive: !!(options && options.forceLive) });
        return { listings: [L(item.id, item.id === 2 ? 'nueva_tienda' : 'vinylhaus')], totalWorldListings: 1, worldCountExact: true };
      };
      const wait = async () => {
        for (let t = 0; t < 50 && (calls.length === 0 || state.isScanning); t++) await new Promise(res => setTimeout(res, 50));
        await new Promise(res => setTimeout(res, 50));
      };
      const sellerBtn = document.querySelector('.btn-rescan-seller[data-seller-name="vinylhaus"]');
      sellerBtn.click();
      await wait();
      const sellerCalls = calls.splice(0);
      openQuickInspector('otra_tienda', 3, '3otra_tienda');
      const releaseBtns = document.querySelectorAll('.btn-rescan-release[data-release-id="3"]').length;
      document.querySelector('.btn-rescan-release[data-release-id="3"]').click();
      await wait();
      closeQuickInspector();
      return {
        sellerCalls, releaseCalls: calls, releaseBtns,
        sellers: state.groupedSellers.map(s => s.name + ':' + s.listings.map(l => l.releaseId).join(',')).sort()
      };
    });
    assert.deepStrictEqual(r.sellerCalls, [{ id: 1, forceLive: true }, { id: 2, forceLive: true }]);
    assert.ok(r.releaseBtns >= 1);
    assert.deepStrictEqual(r.releaseCalls, [{ id: 3, forceLive: true }]);
    assert.deepStrictEqual(r.sellers, ['nueva_tienda:2', 'otra_tienda:4', 'vinylhaus:1,3']);
  });

  test('"Actualizar estas tiendas" reescanea solo los discos de las tiendas que pasan los filtros', async () => {
    const r = await ctx.page.evaluate(async () => {
      window.saveCompletedScanResults = () => {};
      const L = (releaseId, sellerName) => ({ releaseId, sellerName, shipsFrom: 'Germany', currency: 'EUR', priceVal: 20, shippingVal: 5,
        mediaCondition: 'NM', sleeveCondition: 'VG+', rating: 99, ratingCount: 10, thresholds: {}, listingId: releaseId + sellerName });
      state.wants = [1, 2, 3].map(id => ({ id, title: 'Disco ' + id, artist: 'A' }));
      // Con el filtro por defecto (lote de 2+ discos) solo se ve vinylhaus.
      state.allListings = [L(1, 'vinylhaus'), L(2, 'vinylhaus'), L(3, 'tienda_chica')];
      groupListingsBySeller();
      switchTab('sellers');
      renderResults();
      const visible = state.visibleSellers.map(s => s.name);
      const calls = [];
      window.scanSingleRelease = async (item, i, total, est, options) => {
        calls.push({ id: item.id, forceLive: !!(options && options.forceLive) });
        return { listings: [L(item.id, 'vinylhaus')], totalWorldListings: 1, worldCountExact: true };
      };
      const btn = document.getElementById('btn-rescan-results');
      btn.click();
      for (let t = 0; t < 50 && (calls.length === 0 || state.isScanning); t++) await new Promise(res => setTimeout(res, 50));
      await new Promise(res => setTimeout(res, 50));
      return { visible, calls, label: btn.textContent.replace(/\s+/g, ' ').trim(), disabled: btn.disabled };
    });
    assert.deepStrictEqual(r.visible, ['vinylhaus']);
    assert.deepStrictEqual(r.calls, [{ id: 1, forceLive: true }, { id: 2, forceLive: true }]);
    assert.match(r.label, /Actualizar estas tiendas$/);
    assert.strictEqual(r.disabled, false);
  });
});
