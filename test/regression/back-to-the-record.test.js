/**
 * Al cerrar el detalle de un disco, el lugar desde donde lo abriste se señala un momento y recupera el foco: en una
 * tienda, en "Para vos", en Estadísticas y en las novedades, aunque la lista se haya redibujado. Datos simulados.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('volver al disco que abriste', () => {
  let ctx, page;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    page = ctx.page;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => {
      window.verifyDisplayedSellersAsp = () => {}; window.loadSellerShippingPolicies = async () => {}; window.syncCartOnce = () => {}; window.saveCompletedScanResults = () => {};
      window.getReleaseDetails = async () => null; window.getApplePreviews = async () => []; window.showInspectorSalesHistory = () => {};
      DiscogsOAuth.isConnected = () => true; DiscogsOAuth.getUsername = () => 'yo';
      const reco = (id) => ({ id, title: 'Nuevo ' + id, artist: 'Artista', year: 1999, image: '', label: 'Sello', catno: '', formats: 'Vinyl', styles: [], want: 10, have: 5, reasons: [], score: 1 });
      localStorage.vsm_recos = JSON.stringify({ user: 'yo', at: 1, criteria: recosCriteria(), items: [reco(120), reco(121)], failed: 0 });
      const L = (releaseId, sellerName) => ({ releaseId, sellerName, listingId: sellerName.length + '0' + releaseId, priceVal: 10 + releaseId, shippingVal: 5, shipsFrom: 'Germany', currency: 'USD', mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 10, thresholds: {} });
      state.wants = Array.from({ length: 14 }, (_, i) => ({ id: i + 1, title: 'Disco ' + (i + 1), artist: 'Banda', isPriority: i < 3 }));
      state.allListings = [...state.wants.map(w => L(w.id, 'una')), L(1, 'otras'), L(2, 'otras')];
      filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = false;
      groupListingsBySeller(); navigateToView('results-sellers', false); renderResults(); flushSellerCards(); expandSellerCard('una');
      window.isOpen = () => document.getElementById('quick-inspector-modal').style.display === 'flex';
      window.lit = () => [...document.querySelectorAll('.is-here')];
      window.titleOf = (el) => (el.querySelector('.shop-row__title, .reco__title, .st-disc__title, strong') || el).textContent.replace(/★|\s+/g, ' ').trim();
      window.row = (id) => document.querySelector(`#seller-card-una .shop-row__title[data-release-id="${id}"]`).closest('.seller-listing-row');
      window.shut = () => document.getElementById('btn-close-inspector-modal').click();
      window.dark = () => lit().forEach(el => el.classList.remove('is-here'));
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('en una tienda: destella la fila, también si tocaste fuera del título, y el foco vuelve ahí', async () => {
    const r = await page.evaluate(() => {
      const see = (el) => { dark(); el.click(); const open = isOpen(), during = lit().length; shut(); return [open, during, lit().map(titleOf), document.activeElement.dataset.releaseId]; };
      document.getElementById('filter-search-release')?.focus(); // el foco anterior no confunde
      return { title: see(row(3).querySelector('.shop-row__title')), price: see(row(5).querySelector('.shop-row__price')) };
    });
    assert.deepStrictEqual(r, { title: [true, 0, ['Disco 3'], '3'], price: [true, 0, ['Disco 5'], '5'] });
  });

  test('es un destello: se ve al cerrar y se apaga solo; con menos movimiento, no se anima pero se señala', async () => {
    const look = () => page.evaluate(() => { const s = getComputedStyle(row(3)); return { anim: s.animationName, outline: s.outlineStyle, width: s.outlineWidth }; });
    await page.evaluate(() => { dark(); row(3).querySelector('.shop-row__title').click(); shut(); });
    const lively = await look();
    await page.waitForFunction(() => lit().length === 0, null, { timeout: 5000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => { row(3).querySelector('.shop-row__title').click(); shut(); });
    const calm = await look();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    assert.notStrictEqual(lively.anim, 'none');
    assert.deepStrictEqual([calm.anim, calm.outline, calm.width], ['none', 'solid', '3px']);
  });

  test('vuelve a destellar si lo abrís y cerrás dos veces seguidas, y también en un disco marcado de tu presupuesto', async () => {
    const r = await page.evaluate(async () => {
      const flash = () => row(6).getAnimations().find(a => a.animationName === 'vsmHere');
      const see = () => { row(6).querySelector('.shop-row__title').click(); shut(); return flash(); };
      dark(); const first = see(); await new Promise(r => setTimeout(r, 300)); const again = see();
      const fresh = Boolean(first) && Boolean(again) && again !== first;
      dark(); row(6).classList.add('is-budget-pick', 'is-arriving'); const picked = Boolean(see());
      row(6).classList.remove('is-budget-pick', 'is-arriving');
      return { fresh, picked };
    });
    assert.deepStrictEqual(r, { fresh: true, picked: true });
  });

  test('si la lista se redibuja o mirás otra copia con el detalle abierto, igual vuelve al lugar', async () => {
    const r = await page.evaluate(async () => {
      dark(); goToSellerPage('una', 2, false);
      row(12).querySelector('.shop-row__title').click(); renderResults(); flushSellerCards(); shut();
      const redrawn = [lit().map(titleOf), document.activeElement.dataset.releaseId, lit()[0]?.checkVisibility()];
      dark(); goToSellerPage('una', 1, false);
      row(1).querySelector('.shop-row__title').click();
      openQuickInspector('otras', 1, '501'); document.activeElement.blur(); openQuickInspector('una', 1, '301'); shut();
      return { redrawn, other: lit().map(titleOf) };
    });
    assert.deepStrictEqual(r, { redrawn: [['Disco 12'], '12', true], other: ['Disco 1'] });
  });

  test('Escape y tocar afuera también; "Ver la tienda" te lleva a otro lado y no señala nada', async () => {
    const r = await page.evaluate(() => {
      const via = (close) => { dark(); row(4).querySelector('.shop-row__title').click(); close(); return [isOpen(), lit().map(titleOf)]; };
      const out = { escape: via(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))), outside: via(() => document.getElementById('quick-inspector-modal').click()) };
      dark(); row(1).querySelector('.shop-row__title').click();
      document.querySelector('#quick-inspector-modal [data-inspector-shop="otras"]').click();
      out.shop = [isOpen(), lit().length];
      closeAllModals(); out.nothingOpen = lit().length;
      return out;
    });
    assert.deepStrictEqual(r, { escape: [false, ['Disco 4']], outside: [false, ['Disco 4']], shop: [false, 0], nothingOpen: 0 });
  });

  test('si quedó fuera de la pantalla, la trae', async () => {
    const r = await page.evaluate(async () => {
      dark(); expandSellerCard('una'); row(2).querySelector('.shop-row__title').click();
      const list = document.getElementById('results-grid'); list.style.paddingTop = '3000px';
      const away = row(2).getBoundingClientRect().top > innerHeight; shut();
      await new Promise(r => setTimeout(r, 900));
      const b = row(2).getBoundingClientRect(); list.style.paddingTop = '';
      return { away, seen: b.top >= 0 && b.bottom <= innerHeight };
    });
    assert.deepStrictEqual(r, { away: true, seen: true });
  });

  test('en "Para vos", en Estadísticas y en las novedades: la tarjeta o el renglón', async () => {
    const r = await page.evaluate(() => {
      const out = {}; const see = (el, change) => { dark(); el.focus(); el.click(); // un clic de verdad también le da el foco al botón
        if (change) change(); shut(); return lit().map(e => [e.className.replace(/ ?is-here/, '').split(' ')[0], titleOf(e)]); };
      document.getElementById('tab-btn-recos').click();
      out.recos = see(document.querySelector('.reco__open[data-inspect-release="121"]'), renderRecos);
      switchTab('stats'); calculateAndRenderStats();
      const fav = () => [...document.querySelectorAll('[data-disc-pages="favorites"] .st-open')], single = () => [...document.querySelectorAll('[data-disc-pages="single"] .st-open')];
      out.stats = see(fav()[2], calculateAndRenderStats); out.which = Boolean(document.querySelector('[data-disc-pages="favorites"] .is-here'));
      out.single = see(single()[0]); out.whichSingle = Boolean(document.querySelector('[data-disc-pages="single"] .is-here'));
      const l = state.allListings[0]; window.currentScanChanges = () => ({ since: Date.now() - 1000, appeared: [], drops: [], added: [l], gone: [], skipped: 0 });
      switchTab('sellers'); scanChangesView.open = 'added'; renderScanChanges();
      out.changes = see(document.querySelector('#scan-changes .scan-change'), renderScanChanges);
      return out;
    });
    assert.deepStrictEqual(r.recos, [['reco', 'Nuevo 121']]);
    assert.deepStrictEqual([r.stats.length, r.stats[0]?.[0], r.which], [1, 'st-disc', true]);
    assert.deepStrictEqual([r.single.length, r.whichSingle], [1, true]);
    assert.strictEqual(r.changes.length, 1);
    assert.strictEqual(r.changes[0][0], 'scan-change');
  });
});
