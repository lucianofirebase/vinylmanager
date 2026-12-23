/**
 * "Vaciar" (Tu compra) y "Restablecer ajustes" borraban al instante y sin vuelta atrás: ahora dejan "Deshacer" unos
 * segundos. Los avisos muestran cuánto les queda y las ayudas salen al instante si recién se veía otra.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('deshacer con cuenta regresiva', () => {
  let ctx, page;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    page = ctx.page;
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.evaluate(() => {
      window.saveCompletedScanResults = () => {};
      const L = (releaseId, sellerName) => ({ releaseId, sellerName, shipsFrom: 'Germany', currency: 'USD', priceVal: 10, shippingVal: 5, mediaCondition: 'NM', sleeveCondition: 'NM', rating: 100, ratingCount: 10, thresholds: {}, listingId: sellerName + releaseId });
      state.wants = [1, 2, 3, 4].map(id => ({ id, title: 'Disco ' + id, artist: 'A' }));
      state.allListings = [L(1, 'uno'), L(2, 'uno'), L(3, 'dos'), L(4, 'dos')];
      groupListingsBySeller(); navigateToView('results-sellers', false); switchTab('sellers'); renderResults();
      window.wait = (ms) => new Promise(r => setTimeout(r, ms));
      window.panel = () => ({
        shops: [...document.querySelectorAll('#purchase-panel .buy-line__name')].map(e => e.textContent),
        pressed: [...document.querySelectorAll('[data-pick-shop][aria-pressed="true"]')].map(e => e.dataset.pickShop).sort(),
        undo: document.querySelectorAll('#purchase-panel .undo-fuse').length
      });
      window.clear = () => document.querySelector('[data-buy-clear]').click();
      window.undo = () => document.querySelector('#purchase-panel .undo-fuse').click();
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('Vaciar deja Deshacer, que devuelve las tiendas en su orden; un doble clic no lo toca', async () => {
    const r = await page.evaluate(async () => {
      togglePurchaseShop('dos'); togglePurchaseShop('uno');
      clear();
      const empty = panel(), focused = document.activeElement.className;
      undo(); const early = panel();
      updatePurchasePanel(); const redrawn = panel();
      await wait(550);
      undo();
      return { empty, focused, early, redrawn, back: panel() };
    });
    const empty = { shops: [], pressed: [], undo: 1 };
    assert.deepStrictEqual(r.empty, empty);
    assert.strictEqual(r.focused, 'undo-fuse');
    assert.deepStrictEqual(r.early, empty);
    assert.deepStrictEqual(r.redrawn, empty);
    assert.deepStrictEqual(r.back, { shops: ['dos', 'uno'], pressed: ['dos', 'uno'], undo: 0 });
  });

  test('al vencer, o al empezar otra compra, Deshacer se va', async () => {
    const r = await page.evaluate(() => {
      clear();
      togglePurchaseShop('uno'); const other = panel();
      clear();
      document.querySelector('#purchase-panel .fuse').getAnimations()[0].finish();
      return new Promise(res => setTimeout(() => res({ other, expired: panel() }), 100));
    });
    assert.deepStrictEqual(r.other, { shops: ['uno'], pressed: ['uno'], undo: 0 });
    assert.deepStrictEqual(r.expired, { shops: [], pressed: [], undo: 0 });
  });

  test('Restablecer ajustes: Deshacer deja todo exactamente como estaba', async () => {
    const r = await page.evaluate(async () => {
      const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      set('filter-min-matches', '1'); set('filter-min-condition', 'NM'); set('filter-rating', '95'); set('display-currency', 'EUR');
      setCustomCurrencyRate('EUR', 0.5); setCustomCurrencyRate('GBP', 0.7); setGridDensity('standard'); syncCacheState(false);
      openSettingsModal();
      const read = () => JSON.stringify({
        stored: Object.fromEntries(Object.entries(localStorage).filter(([k]) => /^(use_scan|remember_scan|filter_min|wants_grid|display_curr|custom_|rate_)/.test(k)).sort()),
        fields: ['filter-min-matches', 'filter-min-condition', 'filter-rating', 'display-currency', 'settings-rate-uyu'].map(id => document.getElementById(id).value),
        turbo: document.getElementById('settings-cache-turbo').checked, eur: CurrencyService.getCurrencyRate('EUR'), gbp: CurrencyService.getCurrencyRate('GBP'), currency: state.displayCurrency, price: formatPrice(10, 'USD'),
        dense: document.getElementById('wants-list-grid').className
      });
      const reset = document.getElementById('btn-reset-default-settings');
      const before = read();
      reset.click();
      const during = read(), hidden = getComputedStyle(reset).display;
      await wait(550);
      reset.parentElement.querySelector('.undo-fuse').click();
      return { before, during, hidden, after: read(), shown: getComputedStyle(reset).display !== 'none' && !document.querySelector('#settings-modal .undo-fuse') };
    });
    assert.notStrictEqual(r.during, r.before);
    assert.strictEqual(r.hidden, 'none');
    assert.deepStrictEqual(JSON.parse(r.after), JSON.parse(r.before));
    assert.ok(r.shown, 'vuelve el botón de restablecer');
    await page.evaluate(() => closeSettingsModal());
  });

  test('el aviso muestra lo que le queda y se frena mientras lo leés', async () => {
    await page.mouse.move(5, 5);
    await page.evaluate(() => { document.querySelectorAll('.toast-item').forEach(e => e.remove()); showToast('Hola', 'info', 1200); });
    await page.waitForSelector('.toast-item.show');
    await page.hover('.toast-item');
    const left = () => page.evaluate(() => { const c = document.querySelector('.toast-item .fuse').getAnimations()[0]; return 1200 - c.currentTime; });
    await page.waitForFunction(() => document.querySelector('.toast-item .fuse').getAnimations()[0].playState === 'paused');
    await page.evaluate(async () => { await document.querySelector('.toast-item .fuse').getAnimations()[0].ready; }); // la pausa ya se aplicó
    const a = await left();
    await page.waitForTimeout(1500);
    assert.strictEqual(await left(), a, 'no se consume con el mouse encima');
    assert.ok(a > 0);
    await page.mouse.move(5, 5);
    await page.waitForFunction(() => !document.querySelector('.toast-item'), null, { timeout: 4000 });
  });

  test('la primera ayuda espera; la del botón de al lado sale al instante, y después de un clic vuelve a esperar', async () => {
    const r = await page.evaluate(async () => {
      const box = document.createElement('div');
      box.innerHTML = '<button data-tooltip="A">a</button><button data-tooltip="B">b</button>';
      document.body.appendChild(box);
      const [a, b] = box.children;
      const go = (from, to) => { if (from) from.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: to })); to.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); };
      const shown = () => { const l = document.getElementById('tooltip-layer'); return l && l.classList.contains('is-visible') ? l.textContent : ''; };
      go(null, a); const first = shown();
      await wait(450); const waited = shown();
      go(a, b); const next = shown();
      b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      go(b, a); const afterClick = shown();
      box.remove();
      return { first, waited, next, afterClick };
    });
    assert.deepStrictEqual(r, { first: '', waited: 'A', next: 'B', afterClick: '' });
    assert.deepStrictEqual(ctx.errors, []);
  });
});
