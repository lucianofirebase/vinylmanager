/**
 * Regresión: el escaneo leía solo la primera página de copias de cada disco (100), así que en un disco
 * con más copias en venta los vendedores de las páginas siguientes no aparecían. Ahora pide 250 por
 * página (lo máximo que muestra Discogs) y lee las siguientes (page=2, 3, …) hasta el total informado.
 * HTML sintético con la estructura de with-listings.html (sin datos reales).
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const ScanPlan = require('../../discogs-match-extension/js/domain/scan-plan.js');
const { openDashboard } = require('../helpers/load-dashboard');

const row = (listingId, seller, price, shipsFrom = 'Germany', shipping = '+€10.00 shipping') => `
<tr class="shortcut_navigable" data-seller-id="${listingId}">
  <td class="item_description"><a href="/sell/item/${listingId}">Artista - Disco</a>
    <p class="item_condition">Mint (M)</p></td>
  <td class="seller_info"><ul>
    <li><a href="/seller/${seller}/profile">${seller}</a></li>
    <li>99.5% , <a href="/sell/seller_feedback/${seller}">1,000 ratings</a></li>
    <li>Ships From:${shipsFrom}</li></ul></td>
  <td class="price_cell"><span class="price" data-pricevalue="${price}">€${price}</span>
    <span class="item_shipping">${shipping}</span></td>
</tr>`;
const page = (from, to, total, rows) => `<!DOCTYPE html><html><head></head><body>
<table class="mpitems"><tbody>${rows.join('')}</tbody></table>
<div class="pagination"><strong class="pagination_total"> ${from} – ${to} de ${total} </strong></div>
</body></html>`;

describe('ScanPlan: páginas de copias de un disco', () => {
  test('URL: 250 por página; page=N desde la segunda', () => {
    assert.strictEqual(ScanPlan.releasePageUrl(42), 'https://www.discogs.com/sell/release/42?limit=250');
    assert.strictEqual(ScanPlan.releasePageUrl(42, 3), 'https://www.discogs.com/sell/release/42?limit=250&page=3');
  });

  test('páginas que faltan: según el total exacto, con tope', () => {
    assert.deepStrictEqual(ScanPlan.remainingReleasePages({ worldCountExact: true, totalWorldListings: 250 }), []);
    assert.deepStrictEqual(ScanPlan.remainingReleasePages({ worldCountExact: true, totalWorldListings: 251 }), [2]);
    assert.deepStrictEqual(ScanPlan.remainingReleasePages({ worldCountExact: true, totalWorldListings: 760 }), [2, 3, 4]);
    assert.strictEqual(ScanPlan.remainingReleasePages({ worldCountExact: true, totalWorldListings: 99999 }).length, ScanPlan.MAX_RELEASE_PAGES - 1);
    // Sin total exacto (no se sabe cuántas hay) o con el aviso "no se envía a tu país": no se pagina.
    assert.deepStrictEqual(ScanPlan.remainingReleasePages({ worldCountExact: false, totalWorldListings: 900 }), []);
    assert.deepStrictEqual(ScanPlan.remainingReleasePages({ worldCountExact: true, totalWorldListings: 900, hasShippingBlockNotice: true }), []);
  });

  test('juntar: copias sin repetir, no enviables sumadas (sin pasar el total), datos de la primera', () => {
    const first = { listings: [{ listingId: '1' }, { listingId: '2' }], totalWorldListings: 300, worldCountExact: true,
      unshippableCount: 1, unshippableLocations: ['Japan'], isBlockedByShipping: false, communityStats: { wantCount: 5 } };
    const second = { listings: [{ listingId: '2' }, { listingId: '3' }], unshippableCount: 2, unshippableLocations: ['Japan', 'Brazil'] };
    const merged = ScanPlan.mergeReleasePages(first, [second]);
    assert.deepStrictEqual(merged.listings.map(l => l.listingId), ['1', '2', '3']);
    assert.strictEqual(merged.unshippableCount, 3);
    assert.deepStrictEqual(merged.unshippableLocations, ['Japan', 'Brazil']);
    assert.strictEqual(merged.totalWorldListings, 300);
    assert.deepStrictEqual(merged.communityStats, { wantCount: 5 });
    // La primera página sin copias enviables pero la segunda con una: ya no está bloqueado.
    const blockedFirst = { listings: [], totalWorldListings: 300, unshippableCount: 300, isBlockedByShipping: true };
    const m2 = ScanPlan.mergeReleasePages(blockedFirst, [{ listings: [{ listingId: '9' }], unshippableCount: 0 }]);
    assert.strictEqual(m2.isBlockedByShipping, false);
    assert.strictEqual(m2.unshippableCount, 300);
  });
});

describe('scanSingleRelease lee todas las páginas de copias', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      const sel = document.getElementById('buyer-country');
      if (sel) {
        if (![...sel.options].some(o => o.value === 'Uruguay')) sel.add(new Option('Uruguay', 'Uruguay'));
        sel.value = 'Uruguay';
      }
      state.buyerCountry = 'Uruguay';
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  const scan = (pages, opts = {}) => ctx.page.evaluate(async ([pages, opts]) => {
    const urls = [];
    window.fetchThroughTab = async (url) => {
      urls.push(url);
      const n = Number((url.match(/[?&]page=(\d+)/) || [0, 1])[1]);
      if (opts.failPage === n) throw new Error('HTTP 500');
      return pages[n - 1] || '';
    };
    const r = await scanSingleRelease({ id: 777, artist: 'Artista', title: 'Disco', forSaleCount: 0 }, 0, 1, '', { forceLive: true });
    return { urls, sellers: r.listings.map(l => l.sellerName), total: r.totalWorldListings, failed: !!r.scanFailed };
  }, [pages, opts]);

  test('un disco con 260 copias: pide la página 2 y suma sus vendedores', async () => {
    const p1 = page(1, 250, 260, [row(5001, 'primera_tienda', '20.00'), row(5002, 'otra_tienda', '22.00')]);
    const p2 = page(251, 260, 260, [row(5003, 'www.hhv.de', '25.00'), row(5002, 'otra_tienda', '22.00')]);
    const r = await scan([p1, p2]);
    assert.deepStrictEqual(r.urls, [
      'https://www.discogs.com/sell/release/777?limit=250',
      'https://www.discogs.com/sell/release/777?limit=250&page=2'
    ]);
    assert.deepStrictEqual(r.sellers, ['primera_tienda', 'otra_tienda', 'www.hhv.de']);
    assert.strictEqual(r.total, 260);
  });

  test('un disco que entra en una página: un solo pedido, como antes', async () => {
    const r = await scan([page(1, 2, 2, [row(6001, 'tienda_a', '10.00'), row(6002, 'tienda_b', '12.00')])]);
    assert.strictEqual(r.urls.length, 1);
    assert.deepStrictEqual(r.sellers, ['tienda_a', 'tienda_b']);
  });

  test('si falla una página siguiente, se queda con lo leído (el disco no queda como fallido)', async () => {
    const p1 = page(1, 250, 600, [row(7001, 'tienda_a', '10.00')]);
    const r = await scan([p1, 'x', 'x'], { failPage: 2 });
    assert.strictEqual(r.urls.length, 2);
    assert.deepStrictEqual(r.sellers, ['tienda_a']);
    assert.strictEqual(r.failed, false);
    assert.strictEqual(r.total, 600);
  });
});
