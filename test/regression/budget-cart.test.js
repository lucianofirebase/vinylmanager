/**
 * El presupuesto armaba otra compra entera aunque ya hubiera discos en el carrito. Ahora el carrito es parte de la
 * compra. Si el carrito se pasa, se propone sacar primero lo que se descartó con "No lo quiero".
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('el carrito dentro del presupuesto', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.setViewportSize({ width: 1440, height: 900 });
    await ctx.page.evaluate(() => {
      const el = document.getElementById('display-currency'); el.value = 'USD'; el.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('buyer-country').value = 'Uruguay';
      window.syncCartOnce = () => {};
      window.calculateSellerShipping = (s, ls) => (ls.length ? 5 : 0);
      state.wants = [1, 2, 3, 4].map(id => ({ id, title: 'Disco ' + id, artist: 'A' }));
      const prices = { 11: 10, 12: 11, 13: 12, 24: 9, 99: 20 };
      const L = (releaseId, sellerName, listingId) => ({ releaseId, sellerName, listingId, priceVal: prices[listingId], shippingVal: 0, shipsFrom: 'Germany', currency: 'USD', mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 50, thresholds: {} });
      state.allListings = [L(1, 'una', '11'), L(2, 'una', '12'), L(3, 'una', '13'), L(4, 'otra', '24')];
      filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = false;
      groupListingsBySeller();
      navigateToView('results-sellers', false);
      window.budget = (amount) => { saveBudgetSettings({ amount, currency: 'USD', stores: 1, priority: 'count' }); renderBudgetResults(); };
      // ids: { tienda: [ofertas] }; 77 es un disco que no está en la lista de deseos.
      window.inCart = (shops, readable = true) => {
        DiscogsCart.replaceAdded(Object.values(shops).flat());
        CartExact.setOrders(!readable ? [] : Object.entries(shops).map(([seller, ids]) => {
          const items = ids.map(id => ({ listingId: id, releaseId: { 11: '1', 12: '2', 13: '3', 24: '4', 99: '77' }[id], price: prices[id] }));
          const subtotal = items.reduce((s, it) => s + it.price, 0);
          return { seller, currency: 'USD', items, subtotal, shipping: 7, method: 'X', methods: [], tax: 0, total: subtotal + 7 };
        }), 'Uruguay');
        renderBudgetResults();
      };
      renderResults();
      budget(40);
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  const read = () => ctx.page.evaluate(() => ({
    stores: [...document.querySelectorAll('.budget-plan:first-child .budget-store')].map(s => [s.dataset.seller, s.dataset.releases]),
    total: document.querySelector('.budget-plan__total strong')?.textContent.trim(), note: document.querySelector('.budget-cart')?.textContent.replace(/\s+/g, ' ').trim() || '',
    have: [...document.querySelectorAll('.budget-plan:first-child .budget-swap em')].map(e => e.textContent), text: document.querySelector('.budget-results').textContent
  }));

  test('un disco en el carrito de otra tienda, fuera de la lista, usa parte del presupuesto', async () => {
    await ctx.page.evaluate(() => inCart({ afuera: ['99'] })); // 27: quedan 13
    const r = await read();
    assert.deepStrictEqual(r.stores, [['afuera', '77']]);
    assert.strictEqual(r.total, '$27.00', 'el envío del carrito es exacto');
    assert.match(r.note, /incluye el disco que ya tenés en el carrito/);
    await ctx.page.evaluate(() => budget(45)); // quedan 18: entra uno de 9 o 10 más su envío
    const others = await ctx.page.evaluate(() => budgetUI.plans.map(p => [p.count, Math.round(p.totalUSD)]));
    assert.deepStrictEqual(others[0], [1, 27], 'primero el pedido que ya está');
    assert.ok(others.slice(1).every(([n, total]) => n === 2 && total <= 45), JSON.stringify(others));
  });

  test('completa la tienda del carrito, y con todo agregado la compra sigue igual', async () => {
    await ctx.page.evaluate(() => { budget(40); inCart({ una: ['11'] }); });
    const partial = await read();
    assert.deepStrictEqual(partial.stores, [['una', '1,2,3']]); // 33 + 5
    assert.deepStrictEqual(partial.have, ['Ya en tu carrito']);
    await ctx.page.evaluate(() => inCart({ una: ['11', '12', '13'] }));
    const all = await read();
    assert.deepStrictEqual(all.stores, [['una', '1,2,3']]);
    assert.strictEqual(all.total, '$40.00');
  });

  test('se puede pedir que no lo cuente, y si no se pudo leer el carrito lo dice', async () => {
    await ctx.page.evaluate(() => { inCart({ afuera: ['99'] }); document.querySelector('[data-budget-cart]').click(); });
    const off = await read();
    assert.deepStrictEqual(off.stores, [['una', '1,2,3']]);
    assert.match(off.note, /no incluye lo que ya tenés/);
    await ctx.page.evaluate(() => { document.querySelector('[data-budget-cart]').click(); inCart({ afuera: ['99'] }, false); });
    assert.match((await read()).text, /no pudimos leer cuánto suman/);
  });

  test('si se vació en Discogs: "Actualizar carrito" lo lee y rehace la cuenta; si falla, lo dice', async () => {
    const press = async (html) => {
      await ctx.page.evaluate((html) => { document.querySelectorAll('.toast-item').forEach(x => x.remove()); window.reads = 0; window.fetchThroughTab = async () => { reads++; return html; }; document.querySelector('[data-refresh-cart]').click(); }, html);
      await ctx.page.waitForSelector('.toast-item', { state: 'attached', timeout: 5000 });
      return ctx.page.evaluate(() => ({ toast: document.querySelector('.toast-item').textContent.trim(), inCart: DiscogsCart.addedIds().size, busy: document.querySelector('[data-refresh-cart]').disabled }));
    };
    await ctx.page.evaluate(() => inCart({ afuera: ['99'] }));
    assert.deepStrictEqual(await press(''), { toast: 'No pudimos leer tu carrito de Discogs. Probá de nuevo en un rato.', inCart: 1, busy: false });
    assert.deepStrictEqual(await press('<a href="/sell/cart/">carrito</a>'), { toast: 'Carrito actualizado: está vacío.', inCart: 0, busy: false });
    const r = await read();
    assert.deepStrictEqual(r.stores, [['una', '1,2,3']]);
    assert.strictEqual(r.note, '');
  });

  test('al volver a la app enseguida no se saltea la lectura: espera un poco y lee una vez', async () => {
    await ctx.page.evaluate(() => { inCart({ afuera: ['99'] }); reads = 0; lastCartRead = Date.now() - CART_READ_GAP_MS + 300; window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')); });
    assert.strictEqual(await ctx.page.evaluate(() => reads), 0);
    await ctx.page.waitForFunction(() => DiscogsCart.addedIds().size === 0, null, { timeout: 5000 });
    assert.strictEqual(await ctx.page.evaluate(() => reads), 1);
  });

  test('si se pasa, propone sacar el descartado y no otro; no ofrece una compra aparte', async () => {
    await ctx.page.evaluate(() => { inCart({ una: ['11', '12', '13'] }); document.querySelector('.budget-plan [data-swap-out="3"]').click(); budget(35); });
    const r = await ctx.page.evaluate(() => ({ ticked: [...document.querySelectorAll('[data-trim-item]:checked')].map(i => i.dataset.trimItem), row: document.querySelector('.cart-trim li').textContent, twice: Boolean(document.querySelector('.budget-out p')) }));
    assert.deepStrictEqual(r.ticked, ['13'], 'sin descartar, habría propuesto otro');
    assert.match(r.row, /lo descartaste/);
    assert.strictEqual(r.twice, false, 'no lo pide dos veces');
    const over = await ctx.page.evaluate(() => { document.querySelector('[data-swap-back]').click(); budget(20); return { trim: Boolean(document.querySelector('.cart-trim')), plans: document.querySelectorAll('.budget-plan').length }; });
    assert.deepStrictEqual(over, { trim: true, plans: 0 });
  });
});
