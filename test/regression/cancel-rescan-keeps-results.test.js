/**
 * Cancelar un reanálisis guardaba los resultados parciales como si fuera un análisis terminado: se perdían los
 * resultados completos anteriores (en pantalla y en lo guardado). Ahora vuelven los anteriores. Además el botón
 * de cancelar quedaba diciendo "Cancelando..." en el escaneo siguiente.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('cancelar un reanálisis', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('mantiene los resultados anteriores, no guarda los parciales y el botón vuelve a "Cancelar"', async () => {
    const r = await ctx.page.evaluate(async () => {
      document.getElementById('buyer-country').value = 'Uruguay';
      DiscogsOAuth.isConnected = () => true;
      const listing = (rid, seller) => ({ releaseId: rid, sellerName: seller, sellerId: 1, shipsFrom: 'Germany', currency: 'EUR', priceVal: 10, shippingVal: 5, rating: 99, ratingCount: 10, thresholds: {} });
      state.wants = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, title: 'Disco ' + (i + 1), artist: 'A' }));
      state.allListings = state.wants.map(w => listing(w.id, 'anterior'));
      groupListingsBySeller();
      const before = { listings: state.allListings.length, sellers: state.groupedSellers.map(s => s.name) };
      let saved = 0;
      const realSave = window.saveCompletedScanResults;
      saveCompletedScanResults = window.saveCompletedScanResults = () => { saved++; };
      let calls = 0;
      scanSingleRelease = async (item) => {
        if (++calls === 4) cancelScan();
        return { listings: [listing(item.id, 'parcial')], isFromCache: true };
      };
      await startMarketplaceScan(0);
      const afterCancel = { listings: state.allListings.length, sellers: state.groupedSellers.map(s => s.name), saved };
      showScanProgressUI();
      const label = document.getElementById('cancel-scan-btn').textContent.replace(/\s+/g, ' ').trim();
      saveCompletedScanResults = window.saveCompletedScanResults = realSave;
      return { before, afterCancel, label };
    });
    assert.deepStrictEqual(r.afterCancel.sellers, r.before.sellers, 'vuelven los vendedores anteriores');
    assert.strictEqual(r.afterCancel.listings, r.before.listings);
    assert.strictEqual(r.afterCancel.saved, 0, 'no se guardan los parciales como análisis completo');
    assert.match(r.label, /Cancelar$/);
  });
});
