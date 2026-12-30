/**
 * Con el carrito más caro que el presupuesto, la app propone qué discos sacar, deja elegir otros y los saca del
 * carrito de Discogs (simulado) solo al tocar el botón. Después informa lo que quedó de verdad.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('ajustar el carrito al presupuesto', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.setViewportSize({ width: 1440, height: 900 });
    await ctx.page.evaluate(() => {
      const el = document.getElementById('display-currency'); el.value = 'USD'; el.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('buyer-country').value = 'Uruguay';
      const prices = { 11: 40, 12: 25, 13: 10, 99: 15 };
      const L = (releaseId, listingId) => ({ releaseId, sellerName: 'tienda', listingId, priceVal: prices[listingId], shippingVal: 20, shipsFrom: 'Germany', currency: 'USD',
        mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 500, thresholds: {} });
      state.wants = [1, 2, 3].map(id => ({ id, title: 'Disco ' + id, artist: 'A', isPriority: id === 2 }));
      state.allListings = [L(1, '11'), L(2, '12'), L(3, '13')];
      filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = false;
      window.cart = ['11', '12', '13', '99'];
      window.asked = [];
      const page = () => ' '.repeat(2500) + '<a href="/sell/cart/">c</a>' + cart.map(id => `<a href="/sell/cart/?remove=${id}">x</a>`).join('');
      window.fetchThroughTab = async (u) => { const add = (String(u).match(/add=(\d+)/) || [])[1]; if (add && add !== window.sold) cart.push(add);
        const id = (String(u).match(/remove=(\d+)/) || [])[1]; if (id) { asked.push(id); if (id !== window.stuck) cart = cart.filter(x => x !== id); } return page(); };
      CartOrders.parseCartOrders = () => {
        if (!cart.length) return [];
        const items = cart.map(id => ({ listingId: id, releaseId: { 11: '1', 12: '2', 13: '3', 99: '77' }[id], price: prices[id] }));
        const subtotal = items.reduce((s, it) => s + it.price, 0);
        return [{ seller: 'tienda', currency: 'USD', items, subtotal, shipping: 20, method: 'X', methods: [], tax: 0, total: subtotal + 20 }];
      };
      window.syncCartOnce = () => {};
      groupListingsBySeller();
      navigateToView('results-sellers', false);
      renderResults();
      window.setBudget = (amount) => { saveBudgetSettings({ amount, currency: 'USD', stores: 1 }); renderBudgetResults(); };
    });
    await ctx.page.evaluate(() => applyCartFromDiscogs());
  });
  after(async () => { if (ctx) await ctx.close(); });

  const read = () => ctx.page.evaluate(() => {
    const box = document.querySelector('.cart-trim');
    return box && { title: box.querySelector('h4').textContent, ticked: [...box.querySelectorAll('input:checked')].map(i => i.dataset.trimItem), after: box.querySelector('.cart-trim__after')?.textContent.replace(/\s+/g, ' ').trim(),
      others: [...box.querySelectorAll('details input')].map(i => i.dataset.trimItem), button: box.querySelector('[data-trim-go]').textContent, disabled: box.querySelector('[data-trim-go]').disabled };
  });

  test('si el carrito entra en el presupuesto no aparece', async () => {
    await ctx.page.evaluate(() => setBudget(110));
    assert.strictEqual(await read(), null);
  });

  test('propone sacar lo justo, sin tocar favoritos ni discos ajenos a la lista, y no saca nada solo', async () => {
    await ctx.page.evaluate(() => setBudget(105));
    const r = await read();
    assert.strictEqual(r.title, 'Tu carrito se pasa $5.00');
    assert.deepStrictEqual(r.ticked, ['13'], 'el de $10 alcanza');
    assert.deepStrictEqual(r.others, ['11', '12', '99']);
    assert.match(r.after, /^Te quedan 3 discos por ≈\s\$\d+\. Te sobran ≈\s\$\d/);
    assert.strictEqual(r.button, 'Sacar 1 disco del carrito');
    assert.deepStrictEqual(await ctx.page.evaluate(() => asked), []);
  });

  test('se pueden elegir otros, y la cuenta cambia', async () => {
    const click = (id) => ctx.page.evaluate(id => document.querySelector(`[data-trim-item="${id}"]`).click(), id);
    await click('13');
    assert.strictEqual((await read()).disabled, true, 'sin nada elegido no hay qué sacar');
    await click('12');
    const r = await read();
    assert.deepStrictEqual(r.ticked, ['12']);
    assert.strictEqual(r.button, 'Sacar 1 disco del carrito');
  });

  test('al tocar el botón saca lo elegido y el aviso se va', async () => {
    await ctx.page.evaluate(() => document.querySelector('[data-trim-go]').click());
    await ctx.page.waitForFunction(() => !document.querySelector('.cart-trim'), null, { timeout: 5000 });
    const r = await ctx.page.evaluate(() => ({ asked, cart, remembered: [...DiscogsCart.addedIds()].sort() }));
    assert.deepStrictEqual(r, { asked: ['12'], cart: ['11', '13', '99'], remembered: ['11', '13', '99'] });
  });

  test('"Deshacer" lo vuelve a poner; si se vendió en el medio, lo avisa', async () => {
    const undo = async () => {
      await ctx.page.evaluate(() => { document.querySelector('.toast-item__action').click(); });
      await ctx.page.waitForFunction(() => /volvi/.test([...document.querySelectorAll('.toast-item')].pop()?.textContent), null, { timeout: 5000 });
      return ctx.page.evaluate(() => { const text = [...document.querySelectorAll('.toast-item')].pop().textContent.trim(); document.querySelectorAll('.toast-item').forEach(x => x.remove()); return { text, cart: [...cart].sort(), offered: !!document.querySelector('.cart-trim') }; });
    };
    assert.deepStrictEqual(await undo(), { text: 'El disco volvió a tu carrito.', cart: ['11', '12', '13', '99'], offered: true });
    await ctx.page.evaluate(() => { window.sold = '13'; document.querySelector('[data-trim-go]').click(); });
    await ctx.page.waitForSelector('.toast-item__action', { state: 'attached', timeout: 5000 });
    const r = await undo();
    assert.strictEqual(r.text, '1 disco no volvió al carrito: puede que se haya vendido.');
    assert.deepStrictEqual(r.cart, ['11', '12', '99']);
    await ctx.page.evaluate(() => { window.sold = null; cart = ['11', '13', '99']; return applyCartFromDiscogs(); });
  });

  test('si Discogs no lo sacó, no dice que sí', async () => {
    await ctx.page.evaluate(() => { window.stuck = '13'; window.toasts = []; const show = showToast; window.showToast = (m, k) => { toasts.push(m); return show(m, k); }; setBudget(80); document.querySelector('[data-trim-go]').click(); });
    await ctx.page.waitForFunction(() => toasts.length, null, { timeout: 5000 });
    const r = await ctx.page.evaluate(() => ({ toasts, still: document.querySelector('.cart-trim') !== null }));
    assert.deepStrictEqual(r, { toasts: ['1 disco no se pudo sacar del carrito. Probá de nuevo.'], still: true });
  });

  test('con el carrito leído a medias no se muestra: el total no sería cierto', async () => {
    await ctx.page.evaluate(() => { DiscogsCart.rememberAdded(['555']); renderBudgetResults(); });
    assert.strictEqual(await read(), null);
  });
});
