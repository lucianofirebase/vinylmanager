/**
 * La etiqueta "estimado" de "Tu compra" y del presupuesto: va a continuación del texto y, si no entra, baja al renglón
 * siguiente alineada con él. Antes quedaba corrida: 6 px a la izquierda en una y 6 px a la derecha en la otra.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');
const { DEMO, seedDemo } = require('../../tools/store-demo');

describe('la etiqueta "estimado", alineada con su texto', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ settleMs: 500 });
    await ctx.page.evaluate(seedDemo, { demo: DEMO, theme: 'light', budget: { amount: 250, currency: 'USD', priority: 'count', stores: 3 } });
    await ctx.page.evaluate(() => { navigateToView('results-sellers', false); renderResults(); flushSellerCards(); state.groupedSellers.slice(0, 2).forEach(s => togglePurchaseShop(s.name)); });
  });
  after(async () => { if (ctx) await ctx.close(); });

  for (const width of [1280, 1024, 390]) {
    test(`${width} px`, async () => {
      await ctx.page.setViewportSize({ width, height: 900 });
      await ctx.page.waitForTimeout(600);
      const notes = await ctx.page.evaluate(() => {
        setPurchaseOpen(true); // en pantallas angostas está plegada
        return [...document.querySelectorAll('.buy-line .ship-note, .budget-store .ship-note')].filter(n => n.checkVisibility()).map(n => {
          const box = n.closest('.buy-line, .budget-store'), note = n.getBoundingClientRect();
          // El texto que la acompaña: todos sus renglones, sin contar la etiqueta.
          const text = box.querySelector('.buy-line__who > span:not(.ship-note), .budget-store__sum'), lines = [];
          const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
          while (walker.nextNode()) {
            if (n.contains(walker.currentNode) || !walker.currentNode.data.trim()) continue;
            const range = document.createRange(), data = walker.currentNode.data;
            range.setStart(walker.currentNode, 0); range.setEnd(walker.currentNode, data.trimEnd().length); // sin el espacio que la separa
            lines.push(...range.getClientRects());
          }
          const start = Math.min(...lines.map(l => l.left)), beside = lines.filter(l => l.top < note.bottom - 4 && l.bottom > note.top + 4);
          const gap = beside.length ? note.left - Math.max(...beside.map(l => l.right)) : null;
          return { where: box.className.split(' ')[0], ok: gap === null ? Math.abs(note.left - start) < 1 : gap >= 3 && gap <= 8, gap, off: Math.round(note.left - start) };
        });
      });
      assert.ok(notes.some(n => n.where === 'buy-line') && notes.some(n => n.where === 'budget-store'), JSON.stringify(notes));
      assert.deepStrictEqual(notes.filter(n => !n.ok), []);
    });
  }
});
