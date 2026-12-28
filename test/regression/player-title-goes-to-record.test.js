/**
 * El nombre del tema en el reproductor lleva al disco que suena, en la tienda donde le diste ▶: abre la tienda en la
 * página de ese disco y lo señala, desde cualquier pestaña. YouTube y Discogs se simulan: sin red.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('del reproductor al disco en su tienda', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      const el = document.getElementById('display-currency'); el.value = 'USD'; el.dispatchEvent(new Event('change', { bubbles: true }));
      window.syncCartOnce = () => {};
      window.getReleaseDetails = async (id) => ({ videos: [{ uri: 'https://youtu.be/AAAAAAAAA' + String(id).padStart(2, '0'), title: 'A2 Unreleased' }] });
      state.wants = Array.from({ length: 25 }, (_, i) => ({ id: i + 1, title: 'Disco ' + (i + 1), artist: 'A' }));
      const L = (releaseId, sellerName) => ({ releaseId, sellerName, listingId: sellerName + releaseId, priceVal: 10 + releaseId, shippingVal: 5, shipsFrom: 'Germany', currency: 'USD',
        mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 10, thresholds: {} });
      state.allListings = [...Array.from({ length: 25 }, (_, i) => L(i + 1, 'una')), L(23, 'otra'), L(24, 'otra')];
      filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = false;
      groupListingsBySeller();
      navigateToView('results-sellers', false);
      switchTab('sellers');
      renderResults();
      window.play = (shop, id) => { expandSellerCard(shop); document.querySelector(`#seller-card-${shop} [data-preview-release="${id}"]`).click(); };
      window.title = () => document.querySelector('.preview-player__title');
      window.where = () => {
        const here = [...document.querySelectorAll('.seller-listing-row.is-here')];
        return { view: currentAppView, here: here.map(r => r.dataset.seller + r.querySelector('[data-release-id]').dataset.releaseId), visible: here.every(r => r.offsetParent !== null),
          page: here[0] && here[0].dataset.page, toast: [...document.querySelectorAll('.toast-item')].pop()?.textContent.trim() || '' };
      };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('desde otra pestaña, abre la tienda en la página del disco y lo señala', async () => {
    await ctx.page.evaluate(() => { play('una', 23); collapseSellerCard('una'); goToSellerPage('una', 1); switchTab('stats'); });
    await ctx.page.waitForFunction(() => title().textContent === 'A2 Unreleased');
    await ctx.page.click('.preview-player__title');
    const r = await ctx.page.evaluate(() => ({ ...where(), open: document.getElementById('seller-card-una').classList.contains('is-expanded'), playing: PreviewPlayer.disc.releaseId }));
    assert.deepStrictEqual(r, { view: 'results-sellers', here: ['una23'], visible: true, page: '3', toast: '', open: true, playing: '23' });
  });

  test('si le das ▶ al mismo disco en otra tienda, lleva a esa', async () => {
    const r = await ctx.page.evaluate(() => { play('otra', 23); title().click(); return where().here; });
    assert.deepStrictEqual(r, ['otra23']);
  });

  test('con el teclado también, y el nombre se sigue leyendo como el del tema', async () => {
    const r = await ctx.page.evaluate(() => { const el = title(); el.focus(); return { focused: document.activeElement === el, tag: el.tagName, text: el.textContent }; });
    assert.deepStrictEqual(r, { focused: true, tag: 'BUTTON', text: 'A2 Unreleased' });
  });

  test('desde la compra del presupuesto lleva al disco en esa tienda', async () => {
    const r = await ctx.page.evaluate(() => {
      saveBudgetSettings({ amount: 40, currency: 'USD', stores: 1, priority: 'count' }); renderResults();
      const list = document.querySelector('.budget-swap');
      list.open = true;
      const btn = list.querySelector('[data-preview-release]'), shop = list.dataset.swapStore, id = btn.dataset.previewRelease;
      btn.click(); title().click();
      return { expected: [shop + id], here: where().here };
    });
    assert.deepStrictEqual(r.here, r.expected);
  });

  test('si la tienda tiene dos copias, lleva a la de la compra', async () => {
    const r = await ctx.page.evaluate(() => {
      const cheap = state.allListings.find(l => l.listingId === 'una1');
      state.allListings.unshift({ ...cheap, listingId: 'una1cara', priceVal: 30 });
      groupListingsBySeller(); renderResults();
      handleSellerColumnSort('una', 'price'); handleSellerColumnSort('una', 'price'); // la cara, primero
      document.querySelector('.budget-swap').open = true;
      document.querySelector('.budget-swap [data-preview-release="1"]').click(); title().click();
      const id = document.querySelector('.seller-listing-row.is-here [data-listing-id]').dataset.listingId;
      state.sellerSort.clear(); renderResults();
      return id;
    });
    assert.strictEqual(r, 'una1');
  });

  test('si el listado se redibuja, seguís en la página de ese disco; al buscar, va a la primera', async () => {
    const r = await ctx.page.evaluate(() => {
      const page = () => document.querySelector('.seller-pagination[data-seller="una"]').dataset.currentPage;
      play('una', 23); title().click();
      const pages = [page()];
      renderResults(); pages.push(page());
      filterSearchRelease.value = 'Disco 2'; renderResults(); pages.push(page());
      filterSearchRelease.value = ''; renderResults();
      return pages;
    });
    assert.deepStrictEqual(r, ['3', '3', '1']);
  });

  test('si tus filtros esconden la tienda o el disco, lo dice', async () => {
    const shop = await ctx.page.evaluate(() => {
      play('otra', 24);
      filterMinMatches.value = '5'; renderResults(); title().click();
      return where();
    });
    assert.deepStrictEqual(shop.here, []);
    assert.strictEqual(shop.toast, 'otra no pasa tus filtros, por eso no está en el listado.');
    const record = await ctx.page.evaluate(() => {
      play('una', 2);
      state.allListings = state.allListings.filter(l => l.listingId !== 'una2');
      groupListingsBySeller(); renderResults(); title().click();
      return where();
    });
    assert.deepStrictEqual(record.here, []);
    assert.strictEqual(record.toast, 'Ese disco de una ya no está en el listado: se vendió o no pasa tus filtros.');
  });

  test('al desconectar la cuenta se cierra: sus tiendas ya no están', async () => {
    const r = await ctx.page.evaluate(() => { play('una', 3); const before = PreviewPlayer.disc.releaseId; disconnectUserSession(false); return [before, PreviewPlayer.disc]; });
    assert.deepStrictEqual(r, ['3', null]);
  });
});
