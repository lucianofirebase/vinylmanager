/**
 * Volver a leer (↻) no puede hacer perder ofertas: antes se borraban las de todos los discos pedidos y recién después
 * se leía, así que con Discogs caído el disco quedaba sin ofertas, en pantalla y en lo guardado, y la app decía
 * "actualizado". Un disco que no se pudo leer queda como estaba y se avisa. Páginas de Discogs simuladas.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('volver a leer un disco conserva sus ofertas si falla', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      window.syncCartOnce = () => {};
      window.loadSellerShippingPolicies = async () => {};
      window.checkSalesHistory = async () => { salesAsked++; return { status: 'ok' }; };
      window.saveCompletedScanResults = () => { saves++; };
      window.toasts = [];
      window.showToast = (msg, type) => { toasts.push(type + ': ' + msg); };
      window.pageOf = (id, price, total = '1 – 1 of 1') => `<html><body><strong class="pagination_total">${total}</strong><table><tr class="shortcut_navigable" data-seller-id="7">
        <td class="item_description"><a href="/sell/item/9${id}">Disco</a><p class="item_condition"><span>Mint (M)</span></p></td>
        <td class="seller_info"><ul><li><a href="/seller/tienda/profile">tienda</a></li>\n<li>99.6%, 120 ratings</li>\n<li>Ships From:Germany</li></ul></td>
        <td><span class="price" data-pricevalue="${price}">€${price}</span><span class="item_shipping">+€10.00 shipping</span></td></tr></table></body></html>`;
      const fail = (extra) => { throw Object.assign(new Error('HTTP Error 500'), extra); };
      // answers: { id: precio nuevo | 'falla' | 'pagina2' (falla la segunda página) | 'sesion' }. Precio de antes: 20.
      window.setup = (answers, { withOffers = Object.keys(answers) } = {}) => {
        toasts.length = 0; window.saves = 0; window.salesAsked = 0;
        window.fetchThroughTab = window.fetchDirect = async (url) => {
          const id = (String(url).match(/release\/(\d+)/) || [])[1];
          const a = answers[id];
          if (a === 'sesion') fail({ isSessionExpired: true });
          if (a === 'pagina2') return /page=2/.test(url) ? fail() : pageOf(id, '55.00', '1 – 250 of 300');
          return a === 'falla' || !a ? fail() : pageOf(id, a);
        };
        state.wants = Object.keys(answers).map(id => ({ id: Number(id), title: 'D' + id, artist: 'A', totalWorldListings: 1, forSaleCount: 1 }));
        state.allListings = withOffers.map(id => ({ releaseId: Number(id), sellerName: 'tienda', sellerId: 7, listingId: 'v' + id, priceVal: 20, shippingVal: 10, shipsFrom: 'Germany',
          currency: 'EUR', mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 99.6, ratingCount: 120, thresholds: {} }));
        filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = false;
        groupListingsBySeller(); navigateToView('results-sellers', false); switchTab('sellers'); renderResults();
      };
      window.prices = () => Object.fromEntries(state.allListings.map(l => [l.releaseId, l.priceVal]));
      window.shopPrices = () => Object.fromEntries((state.groupedSellers[0]?.listings || []).map(l => [l.releaseId, l.priceVal]));
      window.reread = async () => { const btn = document.createElement('button'); await runRescanFromButton(btn, state.wants, (n) => n + ' actualizados'); };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });
  const run = (fn) => ctx.page.evaluate(fn);

  test('si no se pudo leer ninguno, no cambia nada y lo dice', async () => {
    const r = await run(async () => {
      setup({ 1: 'falla', 2: 'falla' });
      state.readingReport = ReadingReport.newReport();
      await reread();
      return { prices: prices(), shop: shopPrices(), failed: state.wants.map(w => !!w.scanFailed), saves, salesAsked, report: !!state.readingReport, toasts };
    });
    assert.deepStrictEqual(r, { prices: { 1: 20, 2: 20 }, shop: { 1: 20, 2: 20 }, failed: [false, false], saves: 0, salesAsked: 0, report: true,
      toasts: ['warning: No se pudieron volver a leer 2 discos: dejamos lo que había.'] });
  });

  test('si falla uno, se actualiza el resto y ese queda como estaba', async () => {
    const r = await run(async () => {
      setup({ 1: '33.00', 2: 'falla' });
      await reread();
      return { prices: prices(), shop: shopPrices(), saves, toasts };
    });
    assert.deepStrictEqual(r, { prices: { 1: 33, 2: 20 }, shop: { 1: 33, 2: 20 }, saves: 1,
      toasts: ['warning: 1 actualizados. No se pudo volver a leer 1 disco: dejamos lo que había.'] });
  });

  test('si se leyó una parte de las copias, manda lo que había; si no había nada, se muestra lo leído', async () => {
    const r = await run(async () => {
      setup({ 1: 'pagina2', 2: '33.00' }); await reread();
      const had = prices();
      setup({ 1: 'pagina2' }, { withOffers: [] }); await reread();
      return { had, none: prices() };
    });
    assert.deepStrictEqual(r, { had: { 1: 20, 2: 33 }, none: { 1: 55 } });
  });

  test('si la sesión vence en el medio, queda lo leído hasta ahí y el resto como estaba', async () => {
    const r = await run(async () => {
      const n = ScanPlan.DEFAULT_BATCH_SIZE;
      const answers = Object.fromEntries(Array.from({ length: n + 1 }, (_, i) => [i + 1, i < n ? '33.00' : 'sesion']));
      setup(answers);
      await reread();
      const all = prices();
      return { first: all[1], last: all[n + 1], count: Object.keys(all).length === n + 1, shop: shopPrices()[1], saves, scanning: state.isScanning, said: toasts.map(x => x.split('. ').slice(0, 2).join('. ').split(': ').slice(0, 2).join(': ')) };
    });
    assert.deepStrictEqual(r, { first: 33, last: 20, count: true, shop: 33, saves: 1, scanning: false,
      said: ['error: 3 actualizados. El resto quedó como estaba'] });
  });

  test('si se cancela, lo que faltaba leer queda como estaba y no se cuenta como falla', async () => {
    const r = await run(async () => {
      const n = ScanPlan.DEFAULT_BATCH_SIZE;
      setup(Object.fromEntries(Array.from({ length: n + 1 }, (_, i) => [i + 1, '33.00'])));
      const done = await rescanReleases(state.wants, () => { state.cancelRequested = true; });
      const all = prices();
      state.cancelRequested = false;
      return { done: done === n, first: all[1], last: all[n + 1] };
    });
    assert.deepStrictEqual(r, { done: true, first: 33, last: 20 });
    assert.deepStrictEqual(ctx.errors, []);
  });
});
