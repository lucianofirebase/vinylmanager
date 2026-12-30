/**
 * Tienda abierta: "Todos" marca o desmarca de una vez los discos que entran en la cuenta, los de todas las páginas. Se
 * mira la pantalla dibujada, con datos simulados.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('marcar o desmarcar todos los discos de una tienda', () => {
  let ctx, page;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    page = ctx.page;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => {
      window.verifyDisplayedSellersAsp = () => {}; window.loadSellerShippingPolicies = async () => {}; window.syncCartOnce = () => {};
      const el = document.getElementById('display-currency'); el.value = 'USD'; el.dispatchEvent(new Event('change', { bubbles: true }));
      const L = (releaseId, sellerName, over) => ({ releaseId, sellerName, listingId: sellerName.length + '0' + releaseId, priceVal: 10, shippingVal: 5, shipsFrom: 'Germany', currency: 'USD', mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 10, thresholds: {}, ...over });
      state.wants = Array.from({ length: 23 }, (_, i) => ({ id: i + 1, title: 'Disco ' + (i + 1), artist: 'Banda' }));
      state.allListings = [...state.wants.map(w => L(w.id, 'una', { mediaCondition: w.id === 23 ? 'Good (G)' : 'Mint (M)' })), L(1, 'otras'), L(2, 'otras'), L(1, 'sola!!')];
      window.calculateSellerShipping = (s, ls) => (ls.length ? 5 : 0);
      filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = false;
      groupListingsBySeller(); navigateToView('results-sellers', false); renderResults(); flushSellerCards(); expandSellerCard('una');
      window.clean = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : null);
      window.card = () => document.getElementById('seller-card-una');
      window.all = () => card().querySelector('[data-include-all]');
      window.look = () => ({
        all: all().indeterminate ? 'a medias' : all().checked, boxes: [...card().querySelectorAll('[data-include-record]')].filter(b => b.checked).length,
        dimmed: card().querySelectorAll('.seller-listing-row.is-out').length, foot: clean(card().querySelector('.shop-foot > span')), total: clean(card().querySelector('.shop-cost strong')),
        tab: clean(document.querySelector('[data-sort-tab="matches-desc"] strong')), page: card().querySelector('.seller-pagination').dataset.currentPage, focus: document.activeElement === all()
      });
    });
  });
  after(async () => { if (ctx) await ctx.close(); });
  const look = () => page.evaluate(() => look());
  const clickAll = async () => { await page.locator('#seller-card-una [data-include-all]').click(); return look(); };

  test('desmarca los de todas las páginas, y los vuelve a marcar, sin cambiar de página ni perder el foco', async () => {
    const before = await look();
    assert.deepStrictEqual([before.all, before.boxes, before.dimmed], [true, 23, 0]);
    await page.evaluate(() => goToSellerPage('una', 2, false));
    const none = await clickAll();
    assert.deepStrictEqual([none.all, none.boxes, none.dimmed, none.foot, none.total, none.page, none.focus], [false, 0, 23, '23 discos sin marcar', null, '2', true]);
    assert.match(none.tab, /^2 /, 'la tienda sin discos marcados ya no gana ninguna pestaña');
    const back = await clickAll();
    assert.deepStrictEqual({ ...back, page: '1', focus: false }, before);
  });

  test('con algunos sin marcar queda a medias, y un clic los marca a todos', async () => {
    const some = await page.evaluate(() => { card().querySelector('[data-include-record="12"]').click(); return look(); });
    assert.deepStrictEqual([some.all, some.boxes, some.dimmed], ['a medias', 22, 1]);
    // Ordenar o redibujar el listado no la vuelve a mostrar llena.
    const kept = await page.evaluate(() => { handleSellerColumnSort('una', 'price'); const sorted = look().all; renderResults(); flushSellerCards(); return [sorted, look().all]; });
    assert.deepStrictEqual(kept, ['a medias', 'a medias']);
    const full = await clickAll();
    assert.deepStrictEqual([full.all, full.boxes, full.dimmed], [true, 23, 0]);
    assert.strictEqual((await page.evaluate(() => { [...card().querySelectorAll('[data-include-record]')].forEach(b => b.click()); return look(); })).all, false, 'desmarcados de a uno, también queda vacía');
    await page.evaluate(() => { all().click(); });
  });

  test('cuenta solo los que se ven: uno escondido por tus filtros no la deja a medias ni se toca', async () => {
    const r = await page.evaluate(() => {
      const cond = (v) => { filterMinCondition.value = v; filterMinCondition.dispatchEvent(new Event('change', { bubbles: true })); flushSellerCards(); };
      card().querySelector('[data-include-record="23"]').click();
      const before = look().all;
      cond('VG+'); const hidden = [look().all, look().boxes];
      all().click(); all().click();
      cond('any'); const shown = [look().all, look().boxes];
      all().click();
      return { before, hidden, shown, end: look().all };
    });
    assert.deepStrictEqual(r, { before: 'a medias', hidden: [true, 22], shown: ['a medias', 22], end: true });
  });

  test('sacar toda la tienda de "Tu compra" y de un presupuesto ajustado no deja nada roto', async () => {
    const r = await page.evaluate(() => {
      const errors = []; const onError = (e) => errors.push(e.message); window.addEventListener('error', onError);
      saveBudgetSettings({ amount: 60, currency: 'USD', stores: 1, priority: 'count' }); togglePurchaseShop('una'); renderResults(); flushSellerCards();
      const stores = () => [...document.querySelectorAll('.budget-plan .budget-store')].map(s => s.dataset.seller);
      const had = stores().includes('una');
      document.querySelector('.budget-plan .budget-store[data-seller="una"] .budget-store__see').click();
      card().querySelector('.is-budget-pick [data-include-record]').click(); // ajusta la compra: queda fija
      all().click(); all().click(); // a medias → todos → ninguno
      const out = { state: look().all, had, still: stores().includes('una'), buy: clean(document.querySelector('#purchase-panel .buy-total strong')) };
      all().click(); const again = stores().includes('una');
      togglePurchaseShop('una'); saveBudgetSettings({ amount: null }); renderResults(); flushSellerCards();
      window.removeEventListener('error', onError);
      return { ...out, again, errors };
    });
    assert.deepStrictEqual([r.state, r.had, r.still, r.again, r.errors], [false, true, false, true, []]);
    assert.ok(!/NaN|undefined/.test(String(r.buy)), String(r.buy));
  });

  test('se lee "Todos", se maneja con el teclado y también está en pantalla angosta; con un solo disco no hace falta', async () => {
    const wide = await page.evaluate(() => { expandSellerCard('sola!!'); return { text: clean(all().closest('label')), name: all().getAttribute('aria-label'), one: Boolean(document.getElementById('seller-card-sola!!').querySelector('[data-include-all]')),
      left: Math.round(all().getBoundingClientRect().left - card().querySelector('[data-include-record]').getBoundingClientRect().left),
      title: Math.round(card().querySelector('.btn-sort-col[data-col="title"]').getBoundingClientRect().left - card().querySelector('.seller-listing-row .shop-row__title').getBoundingClientRect().left) }; });
    assert.deepStrictEqual([wide.text, wide.one, wide.left, wide.title], ['Todos', false, 0, 0]);
    assert.match(wide.name, /todos los discos/i);
    await page.evaluate(() => all().focus());
    await page.keyboard.press('Space');
    assert.strictEqual((await look()).all, false);
    await page.keyboard.press('Space');
    assert.strictEqual((await look()).all, true);
    await page.setViewportSize({ width: 390, height: 800 });
    const narrow = await page.evaluate(() => { const b = all().getBoundingClientRect(); return { seen: all().checkVisibility() && b.width >= 16, sort: card().querySelector('.btn-sort-col').checkVisibility(), overflow: document.documentElement.scrollWidth > innerWidth }; });
    await page.setViewportSize({ width: 1440, height: 900 });
    assert.deepStrictEqual(narrow, { seen: true, sort: false, overflow: false });
  });

  test('en inglés dice "All"', async () => {
    const text = await page.evaluate(() => { I18n.setLanguage('en'); renderResults(); flushSellerCards(); const out = clean(all().closest('label')); I18n.setLanguage('es'); renderResults(); flushSellerCards(); return out; });
    assert.strictEqual(text, 'All');
  });
});
