/**
 * En la compra del presupuesto se puede descartar un disco ("No lo quiero"): entra otro que alcance con lo que sobra,
 * el resto y la tienda quedan igual, se recuerda, se puede volver a incluir y, si estaba en el carrito, ofrece sacarlo.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('cambiar un disco de la compra del presupuesto', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.setViewportSize({ width: 1440, height: 900 });
    await ctx.page.evaluate(() => {
      const el = document.getElementById('display-currency'); el.value = 'USD'; el.dispatchEvent(new Event('change', { bubbles: true }));
      window.syncCartOnce = () => {};
      state.wants = [1, 2, 3, 4, 5, 6, 7].map(id => ({ id, title: 'Disco ' + id, artist: 'A' }));
      const L = (releaseId, sellerName, priceVal) => ({ releaseId, sellerName, listingId: (sellerName === 'una' ? '1' : '2') + releaseId, priceVal, shippingVal: 0, shipsFrom: 'Germany', currency: 'USD', mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 50, thresholds: {} });
      // Sin el disco 1, "otra" pasaría a ser la mejor: la compra que se ajusta igual se queda en "una".
      state.allListings = [L(1, 'una', 10), L(2, 'una', 11), L(3, 'una', 12), L(4, 'una', 14), L(5, 'una', 60), L(6, 'otra', 10), L(7, 'otra', 10), L(2, 'otra', 14)];
      window.calculateSellerShipping = (s, ls) => (ls.length ? 5 : 0);
      filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = false;
      groupListingsBySeller();
      navigateToView('results-sellers', false);
      saveBudgetSettings({ amount: 42, currency: 'USD', stores: 1, priority: 'count' });
      renderResults();
      window.look = () => { const p = document.querySelector('.budget-plan'); return { shop: p.querySelector('.budget-store').dataset.seller, records: p.querySelector('.budget-store').dataset.releases,
        fresh: [...p.querySelectorAll('.budget-swap .is-fresh b')].map(b => b.textContent.trim()), badge: p.querySelector('.budget-plan__badge').textContent, note: p.querySelector(':scope > .budget-note')?.textContent || '' }; };
      window.no = (id) => document.querySelector(`.budget-plan [data-swap-out="${id}"]`).click();
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('entra otro de la misma tienda y el resto no cambia', async () => {
    const r = await ctx.page.evaluate(() => { const before = look(); no(1); return { before, after: look(), focus: document.activeElement.dataset.swapOut }; });
    assert.deepStrictEqual(r.before, { shop: 'una', records: '1,2,3', fresh: [], badge: 'La mejor', note: '' });
    assert.deepStrictEqual(r.after, { shop: 'una', records: '2,3,4', fresh: ['Disco 4'], badge: 'Con tus cambios', note: '' }); // 37 + 5 = 42
    assert.strictEqual(r.focus, '4', 'el que entró, primero en la lista');
  });

  test('si el reemplazo tampoco gusta y no entra otro, lo dice', async () => {
    const r = await ctx.page.evaluate(() => { no(4); return look(); });
    assert.deepStrictEqual([r.shop, r.records, r.fresh], ['una', '2,3', []]);
    assert.match(r.note, /no hay otro disco que entre/);
  });

  test('se vuelve a incluir de a uno, y con todos vuelve la compra original', async () => {
    const r = await ctx.page.evaluate(() => {
      const back = (id) => document.querySelector(`[data-swap-back="${id}"]`).click();
      back(4); const one = look().records;
      back(1); return { one, all: look(), box: Boolean(document.querySelector('.budget-out')) };
    });
    assert.strictEqual(r.one.split(',').sort().join(), '2,3,4');
    assert.deepStrictEqual(r.all, { shop: 'una', records: '1,2,3', fresh: [], badge: 'La mejor', note: '' });
    assert.strictEqual(r.box, false);
  });

  test('si estaba en el carrito, lo dice y lo saca al tocar; el nuevo queda para sumar', async () => {
    await ctx.page.evaluate(() => {
      window.cart = ['11', '12', '13'];
      window.fetchThroughTab = async (u) => { const id = (String(u).match(/remove=(\d+)/) || [])[1]; if (id) cart = cart.filter(x => x !== id);
        return ' '.repeat(2500) + '<a href="/sell/cart/">c</a>' + cart.map(x => `<a href="/sell/cart/?remove=${x}">x</a>`).join(''); };
      DiscogsCart.replaceAdded(cart); renderBudgetResults(); no(1);
    });
    const r = await ctx.page.evaluate(() => ({ text: document.querySelector('.budget-out p').textContent, button: document.querySelector('.budget-plan .btn-add-to-cart').dataset.cartReleases }));
    assert.match(r.text, /Disco 1 sigue en tu carrito/);
    assert.strictEqual(r.button, '4');
    await ctx.page.evaluate(() => document.querySelector('[data-swap-uncart]').click());
    await ctx.page.waitForFunction(() => !document.querySelector('.budget-out p'), null, { timeout: 5000 });
    assert.deepStrictEqual(await ctx.page.evaluate(() => cart), ['12', '13']);
  });

  test('otro presupuesto arma las compras de nuevo, pero sin los descartados', async () => {
    const r = await ctx.page.evaluate(() => { saveBudgetSettings({ amount: 43 }); renderBudgetResults(); const x = { ...look(), pin: budgetSwap.pin }; document.querySelector('[data-swap-back]').click(); return x; });
    assert.strictEqual(r.pin, null);
    assert.strictEqual(r.badge, 'La mejor');
    assert.ok(!r.records.split(',').includes('1'));
  });

  test('desmarcar un disco resaltado en el listado también busca reemplazo', async () => {
    const r = await ctx.page.evaluate(async () => {
      saveBudgetSettings({ amount: 42 }); renderBudgetResults();
      document.querySelector('.budget-plan .budget-store__see').click();
      await new Promise(res => setTimeout(res, 300));
      document.querySelector('.is-budget-pick [data-include-record="1"]').click();
      await new Promise(res => setTimeout(res, 50));
      return { ...look(), toast: [...document.querySelectorAll('.toast-item')].pop().textContent.trim() };
    });
    assert.strictEqual(r.records, '2,3,4');
    assert.strictEqual(r.toast, 'En su lugar, tu compra suma: Disco 4.');
  });
});
