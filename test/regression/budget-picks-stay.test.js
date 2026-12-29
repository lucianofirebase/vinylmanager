/**
 * "Ver la tienda" marca en el listado los discos de esa compra ("En tu presupuesto"). La marca queda mientras la compra
 * siga siendo esa: antes se perdía sola unos segundos después, al llegar los envíos y redibujarse el listado.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('los discos de tu presupuesto siguen marcados', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      const el = document.getElementById('display-currency'); el.value = 'USD'; el.dispatchEvent(new Event('change', { bubbles: true }));
      window.syncCartOnce = () => {};
      window.said = [];
      const toast = window.showToast;
      window.showToast = (msg, ...rest) => { said.push(msg); toast(msg, ...rest); };
      state.wants = Array.from({ length: 24 }, (_, i) => ({ id: i + 1, title: 'Disco ' + (i + 1), artist: 'A' }));
      const L = (releaseId, sellerName, priceVal) => ({ releaseId, sellerName, listingId: (sellerName === 'una' ? '1' : '2') + releaseId, priceVal, shippingVal: 0, shipsFrom: 'Germany',
        currency: 'USD', mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 10, thresholds: {} });
      // "una": 22 discos (tres páginas); los más baratos son los últimos.
      state.allListings = [...Array.from({ length: 22 }, (_, i) => L(i + 1, 'una', 60 - i * 2)), L(23, 'otra', 10), L(24, 'otra', 45)];
      window.shipping = 5;
      window.calculateSellerShipping = (s, ls) => (ls.length ? (s.name === 'una' ? window.shipping : 5) : 0);
      filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = false;
      groupListingsBySeller();
      navigateToView('results-sellers', false);
      window.budget = (patch) => { saveBudgetSettings({ amount: 60, currency: 'USD', stores: 1, priority: 'count', ...patch }); renderResults(); };
      window.look = () => {
        const rows = [...document.querySelectorAll('#seller-card-una .seller-listing-row')];
        const idOf = (row) => row.querySelector('[data-release-id]').dataset.releaseId;
        const marked = rows.filter(r => r.classList.contains('is-budget-pick'));
        const store = document.querySelector('.budget-plan .budget-store[data-seller="una"]');
        return { marked: marked.map(idOf).sort().join(), planned: store ? store.dataset.releases.split(',').sort().join() : '',
          visible: marked.length > 0 && marked.every(r => r.offsetParent), first: rows.slice(0, marked.length).every(r => marked.includes(r)),
          label: marked[0] ? getComputedStyle(marked[0], '::before').content : '' };
      };
      window.see = () => document.querySelector('.budget-plan .budget-store[data-seller="una"] .budget-store__see').click();
    });
  });
  after(async () => { if (ctx) await ctx.close(); });
  const run = (fn) => ctx.page.evaluate(fn);

  test('al redibujarse el listado (llegan los envíos), siguen marcados, primeros y a la vista', async () => {
    const r = await run(() => { budget(); see(); const shown = look(); renderResults(); return { shown, later: look() }; });
    assert.ok(r.shown.marked.split(',').length >= 2);
    assert.strictEqual(r.shown.marked, r.shown.planned);
    assert.deepStrictEqual(r.later, r.shown);
    assert.deepStrictEqual([r.later.visible, r.later.first], [true, true]);
  });

  test('el que ya está en tu carrito dice "En tu carrito", al agregarlo, al sacarlo y al redibujar', async () => {
    const r = await run(() => {
      const labels = () => Object.fromEntries([...document.querySelectorAll('#seller-card-una .is-budget-pick')].map(row => [row.querySelector('[data-release-id]').dataset.listingId, getComputedStyle(row, '::before').content.replace(/"/g, '')]));
      const [one, two] = Object.keys(labels()), of = () => { const all = labels(); return [all[one], all[two]]; };
      const out = [of()];
      DiscogsCart.rememberAdded([one]); refreshCartButtons(); out.push(of());
      renderResults(); out.push(of());
      DiscogsCart.replaceAdded([two]); refreshCartButtons(); out.push(of());
      I18n.setLanguage('en'); renderResults(); out.push(of()); I18n.setLanguage('es');
      DiscogsCart.replaceAdded([]); refreshCartButtons(); renderResults(); out.push(of());
      return out;
    });
    const [budget, cart] = ['≈ En tu presupuesto', 'En tu carrito'];
    assert.deepStrictEqual(r, [[budget, budget], [cart, budget], [cart, budget], [budget, cart], ['≈ In your budget', 'In your cart'], [budget, budget]]);
  });

  test('la página 3 que miraste antes no vuelve sola', async () => {
    const r = await run(() => { goToSellerPage('una', 3); renderResults(); see(); renderResults(); return look(); });
    assert.strictEqual(r.visible, true);
  });

  test('si con el envío nuevo entran otros discos, la marca es la de la compra de ahora', async () => {
    const r = await run(() => { const before = look().marked; window.shipping = 30; renderResults(); return { before, now: look() }; });
    assert.notStrictEqual(r.now.marked, r.before);
    assert.strictEqual(r.now.marked, r.now.planned);
  });

  test('ordenar una columna respeta tu orden y no borra la marca', async () => {
    const r = await run(() => {
      const before = look().marked;
      handleSellerColumnSort('una', 'price'); handleSellerColumnSort('una', 'price'); // de más caro a más barato
      renderResults();
      return { before, now: look() };
    });
    assert.strictEqual(r.now.marked, r.before);
    assert.strictEqual(r.now.first, false);
  });

  test('si la compra que mirabas ya no entra, la marca se va y se dice; sin presupuesto, se va sin aviso', async () => {
    const toasts = () => run(() => [...document.querySelectorAll('.toast-item')].map(el => el.textContent.trim()).filter(x => x.includes('ya no entran')));
    const gone = await run(() => { see(); window.shipping = 300; renderResults(); return look().marked; });
    assert.strictEqual(gone, '');
    assert.strictEqual((await toasts()).length, 1);
    assert.match((await toasts())[0], /^Los discos marcados de una ya no entran en tu presupuesto\.$/);
    const cleared = await run(() => { window.shipping = 5; renderResults(); see(); const marked = look().marked; budget({ amount: null }); return { marked, now: look().marked }; });
    assert.ok(cleared.marked);
    assert.strictEqual(cleared.now, '');
    assert.strictEqual((await toasts()).length, 1);
  });

  test('si otra tienda pasa a convenir más, lo que mirabas sigue marcado mientras entre', async () => {
    const r = await run(() => {
      budget(); see();
      const before = look().marked;
      const plan = BudgetPlanner.plan;
      BudgetPlanner.plan = (args) => plan(args).filter(p => !p.stores.some(s => s.seller.name === 'una'));
      renderResults();
      const now = look();
      BudgetPlanner.plan = plan;
      return { before, now };
    });
    assert.strictEqual(r.now.planned, '');
    assert.strictEqual(r.now.marked, r.before);
  });

  // Con otra tienda como única opción, la marca sigue por su cuenta (budget-picks.js: followBudgetPicks).
  const withoutUna = (fn) => ctx.page.evaluate(`(() => {
    const plan = BudgetPlanner.plan;
    BudgetPlanner.plan = (args) => plan(args).filter(p => !p.stores.some(s => s.seller.name === 'una'));
    try { return (${fn})(); } finally { BudgetPlanner.plan = plan; renderResults(); }
  })()`);
  const goneToasts = () => run(() => said.filter(m => m.includes('ya no entran')).length);

  test('un disco que desmarcás pierde la marca; si los sacás todos, no se avisa nada', async () => {
    const toasts = await goneToasts();
    await run(() => { budget(); see(); });
    const r = await withoutUna(() => {
      const box = () => document.querySelector('#seller-card-una .is-budget-pick [data-include-record]:checked');
      renderResults(); // ya no es ninguna de las opciones
      const before = look().marked.split(',').length;
      box().click(); renderResults();
      const one = look().marked.split(',').length;
      while (box()) { box().click(); renderResults(); }
      return { less: before - one, all: look().marked };
    });
    assert.deepStrictEqual(r, { less: 1, all: '' });
    assert.strictEqual(await goneToasts(), toasts);
    await run(() => { excludedRecords.clear(); renderResults(); });
  });

  test('si cambiaste el presupuesto y después dejan de entrar, también se avisa', async () => {
    const toasts = await goneToasts();
    await run(() => { budget(); see(); budget({ amount: 80 }); window.shipping = 300; renderResults(); });
    assert.strictEqual(await goneToasts(), toasts + 1);
    await run(() => { window.shipping = 5; budget(); });
  });

  test('al desconectar la cuenta se olvida', async () => {
    const r = await run(() => { see(); const before = budgetPicks.seller; disconnectUserSession(false); return [before, budgetPicks.seller]; });
    assert.deepStrictEqual(r, ['una', null]);
  });
});
