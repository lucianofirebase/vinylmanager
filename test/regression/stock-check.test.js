/**
 * "¿HAY STOCK?" en "Discos sin stock directo": consulta marketplace/stats de los discos sin copias
 * o sin verificar (no los bloqueados por envío, que ya tienen copias) y marca cada fila.
 * La API se reemplaza (sin red).
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('chequeo rápido de stock', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('consulta solo los sin copias / sin verificar y marca cada fila', async () => {
    const r = await ctx.page.evaluate(async () => {
      state.wants = [
        { id: 2, title: 'Bloqueado por envío', artist: 'B', totalWorldListings: 1, unshippableCount: 1, isBlockedByShipping: true, forSaleCount: 1, _scanned: true, worldCountExact: true },
        { id: 3, title: 'Volvió', artist: 'C', totalWorldListings: 0, _scanned: true, worldCountExact: true },
        { id: 4, title: 'Sigue igual', artist: 'D', totalWorldListings: 0, _scanned: true, worldCountExact: true }
      ];
      state.allListings = [];
      groupListingsBySeller();
      const asked = [];
      DiscogsMarketStats.fetchReleaseMarketStats = async (id, opts) => {
        asked.push(id + ':' + opts.currency);
        return id === 3 ? { numForSale: 2, lowestPrice: { value: 15, currency: 'USD' }, blocked: false } : { numForSale: 0, lowestPrice: null, blocked: false };
      };
      switchTab('stats');
      calculateAndRenderStats();
      const btn = document.getElementById('btn-stock-check');
      const label = btn.textContent.replace(/\s+/g, ' ').trim();
      await runStockCheck(btn, [], null); // lista vacía: no hace nada
      btn.click();
      for (let t = 0; t < 40 && btn.disabled !== false || asked.length < 2; t++) await new Promise(res => setTimeout(res, 50));
      const badge = (id) => (document.querySelector(`.not-for-sale-row[data-release-id="${id}"] .stock-check-slot`) || {}).textContent || '';
      return { label, asked, b3: badge(3), b4: badge(4), b2: badge(2), after: btn.textContent.replace(/\s+/g, ' ').trim() };
    });
    assert.match(r.label, /¿HAY STOCK\? \(\d\)/);
    assert.ok(!r.asked.includes('2:USD'), 'el bloqueado por envío no se consulta');
    assert.ok(r.asked.includes('3:USD') && r.asked.includes('4:USD'));
    assert.match(r.b3, /2 en venta en el mundo · desde \S*\d/); // en la moneda de visualización
    assert.match(r.b4, /Sigue sin copias/);
    assert.strictEqual(r.b2, '');
    assert.strictEqual(r.after, r.label);
  });

  test('una sola consulta a la vez, aunque el botón se vuelva a dibujar en el medio', async () => {
    const r = await ctx.page.evaluate(async () => {
      let calls = 0;
      let release;
      const gate = new Promise(res => { release = res; });
      DiscogsMarketStats.fetchReleaseMarketStats = async () => { calls++; await gate; return { numForSale: 0, lowestPrice: null, blocked: false }; };
      const wants = [{ id: 7, title: 'x', artist: 'y' }];
      const mk = () => { const b = document.createElement('button'); b.innerHTML = '<span data-progress-label>¿HAY STOCK?</span>'; return b; };
      const first = runStockCheck(mk(), wants, null);
      const second = await runStockCheck(mk(), wants, null); // botón nuevo, habilitado: no debe consultar
      release();
      await first;
      const toasts = [...document.querySelectorAll('.toast-item')].map(t => t.textContent);
      return { calls, second, busy: toasts.some(t => /Ya se está consultando/.test(t)) };
    });
    assert.strictEqual(r.calls, 1, 'la segunda no pide nada a Discogs');
    assert.strictEqual(r.second, undefined);
    assert.ok(r.busy, 'avisa que ya hay una consulta');
  });
});
