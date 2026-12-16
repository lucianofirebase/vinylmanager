/**
 * Estadísticas desalineada: las tarjetas de una misma fila terminaban a alturas distintas, la tarjeta
 * "Precio frente a ventas" quedaba sola en una fila a medio ancho, y la lista de "Discos sin stock directo"
 * se salía de su tarjeta (min-height: 520px viejo contra la altura copiada de la columna de al lado).
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('alineación de Estadísticas', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    // Íconos del tamaño que tienen con la fuente cargada (sin red se dibujan como su nombre).
    await ctx.page.addStyleTag({ content: '.material-symbols-outlined { display: inline-block; width: 1em; overflow: hidden; white-space: nowrap; }' });
  });
  after(async () => { if (ctx) await ctx.close(); });

  for (const width of [1300, 1000, 375]) {
    test(`${width} px: filas parejas y la lista sin stock dentro de su tarjeta`, async () => {
      await ctx.page.setViewportSize({ width, height: 1000 });
      const r = await ctx.page.evaluate(async () => {
        document.getElementById('buyer-country').value = 'Uruguay';
        const C = ['Mint (M)', 'Near Mint (NM or M-)', 'Very Good Plus (VG+)', 'Very Good (VG)'];
        const K = ['Germany', 'Uruguay', 'Spain', 'France', 'Japan', 'US', 'UK', 'Italy'];
        state.wants = Array.from({ length: 40 }, (_, i) => ({ id: i + 1, title: 'Disco ' + (i + 1), artist: 'Banda ' + i, isPriority: i % 7 === 0 }));
        state.allListings = state.wants.slice(0, 34).flatMap((w, i) => Array.from({ length: 1 + (i % 4) }, (_, k) => ({ releaseId: w.id, listingId: `L${w.id}-${k}`, sellerName: 'tienda' + ((i + k) % 9), sellerId: k, shipsFrom: K[(i + k) % 8], currency: 'EUR', priceVal: 8 + ((i * 7 + k * 3) % 70), shippingVal: 5, rating: 100, ratingCount: 50, mediaCondition: C[(i + k) % 4], sleeveCondition: C[k % 4], thresholds: {} })));
        groupListingsBySeller();
        navigateToView('results-sellers', false);
        switchTab('stats');
        await new Promise(res => setTimeout(res, 300));
        // Estadísticas entra animada (motion-polish.js): medir cuando terminó.
        await Promise.all(document.getAnimations().map(an => an.finished.catch(() => {})));
        const rows = [...document.querySelectorAll('.st-charts')].map(grid => {
          const byTop = new Map();
          [...grid.children].forEach(c => { const b = c.getBoundingClientRect(); const k = Math.round(b.top); byTop.set(k, [...(byTop.get(k) || []), Math.round(b.bottom)]); });
          return [...byTop.values()];
        }).flat();
        const unevenRows = rows.filter(bottoms => Math.max(...bottoms) - Math.min(...bottoms) > 1).length;
        const lists = document.querySelector('.st-charts--three');
        const halfEmpty = lists ? [...lists.children].some(c => c.getBoundingClientRect().width < lists.getBoundingClientRect().width * 0.6) &&
          new Set([...lists.children].map(c => Math.round(c.getBoundingClientRect().top))).size > 1 &&
          [...lists.children].slice(-1)[0].getBoundingClientRect().width < lists.getBoundingClientRect().width * 0.6 : false;
        const card = document.getElementById('stats-not-for-sale-card').getBoundingClientRect();
        const list = document.querySelector('#stats-not-for-sale-card .not-for-sale-list').getBoundingClientRect();
        return { unevenRows, halfEmpty, listOverflow: Math.round(list.bottom - card.bottom) };
      });
      assert.strictEqual(r.unevenRows, 0, 'tarjetas de una fila con distinto alto');
      assert.strictEqual(r.halfEmpty, false, 'la última tarjeta queda sola a medio ancho');
      assert.ok(r.listOverflow <= 0, `la lista sin stock se sale ${r.listOverflow} px de su tarjeta`);
    });
  }
});
