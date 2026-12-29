/**
 * Una oferta cuyo precio no se pudo leer valía 0: pasaba por la copia más barata de esa tienda, sumaba 0 en los totales y
 * el presupuesto la ofrecía gratis. Ahora no tiene precio, y sin precio no entra en ninguna cuenta. Datos simulados.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const row = (id, price) => `<tr class="shortcut_navigable" data-seller-id="51">
  <td class="item_description"><a href="/sell/item/${id}">Disco</a><p class="item_condition">Media: Near Mint (NM or M-) Sleeve: Very Good Plus (VG+)</p></td>
  <td class="seller_info"><ul><li><a href="/seller/tienda/profile">tienda</a></li><li>99.6%, 120 ratings</li><li>Ships From:Germany</li></ul></td>
  <td>${price}<span class="item_shipping">+€10.00 shipping</span></td></tr>`;

describe('ofertas cuyo precio no se pudo leer', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      document.getElementById('buyer-country').value = 'Uruguay';
      const L = (releaseId, listingId, priceVal, sellerName = 'tienda') => ({ releaseId, listingId, sellerName, sellerId: 51, shipsFrom: 'Germany', currency: 'EUR', priceVal, shippingVal: 10,
        mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 500, thresholds: {} });
      window.show = (minCondition = 'any') => {
        state.wants = [1, 2, 3].map(id => ({ id, title: 'Disco ' + id, artist: 'Banda', totalWorldListings: 2 }));
        // Disco 1: una copia a €15 y otra sin precio en la misma tienda. Disco 2: solo copias sin precio (0: así quedó en análisis guardados).
        state.allListings = [L(1, '102', null), L(1, '101', 15), L(2, '201', 0), L(2, '202', null, 'sin_precios'), L(3, '301', 40)];
        filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = minCondition; filterHasShipping.checked = false; filterCountry.value = 'all';
        groupListingsBySeller(); navigateToView('results-sellers', false); renderResults();
      };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('sin precio, "--" o 0.00 no es un precio de 0', async () => {
    const prices = ['', '<span class="price">€ --</span>', '<span class="price" data-pricevalue="0.00">€0.00</span>', '<span class="price">¥ --</span>', '<span class="price" data-pricevalue="15.00">€15.00</span>'];
    const html = `<html><body><table>${prices.map((p, i) => row(900 + i, p)).join('')}</table></body></html>`;
    assert.deepStrictEqual(await ctx.page.evaluate(html => parseReleaseHTML(html, 1, 'Uruguay').listings.map(l => l.priceVal), html), [null, null, null, null, 15]);
  });

  test('no es la copia más barata ni suma en la tienda, el presupuesto ni el carrito', async () => {
    for (const condition of ['any', 'VG+']) {
      const r = await ctx.page.evaluate((condition) => {
        show(condition);
        const card = document.querySelector('#seller-card-tienda');
        const ids = (ls) => ls.map(l => l.listingId);
        const plans = BudgetPlanner.plan({ sellers: state.visibleSellers, budgetUSD: 500, rateOf: () => 1, shippingOf: () => 10, dealOf: () => null });
        return { shops: state.groupedSellers.map(s => s.name), listings: ids(state.groupedSellers[0].listings), copies: ids(state.groupedSellers[0].allCopies), subtotal: state.groupedSellers[0].subtotal,
          cart: card.querySelector('[data-cart-ids]').dataset.cartIds, plans: JSON.stringify(plans).match(/"listingId":"\d+"/g), kept: state.allListings.length, zero: /[€$]\s?0([.,]00)?(?!\d|[.,])/.test(card.innerText) };
      }, condition);
      assert.deepStrictEqual({ ...r, plans: [...new Set(r.plans)].sort() }, { shops: ['tienda'], listings: ['101', '301'], copies: ['101', '301'], subtotal: 55, cart: '1:101,3:301',
        plans: ['"listingId":"101"', '"listingId":"301"'], kept: 5, zero: false }, condition);
    }
  });

  test('un disco con solo copias sin precio queda sin verificar: ni agotado ni "no envía"', async () => {
    const r = await ctx.page.evaluate(() => {
      show();
      const c = classifyWantlistAvailability(state.wants, state.allListings, 'Uruguay');
      const ids = (ws) => ws.map(w => w.id);
      return { sale: ids(c.wantsForSale), pending: ids(c.wantsUnverified), blocked: ids(c.wantsBlockedByShipping), gone: ids(c.wantsTrulyUnavailable) };
    });
    assert.deepStrictEqual(r, { sale: [1, 3], pending: [2], blocked: [], gone: [] });
  });

  test('el detalle dice que hay copias pero no se leyó el precio, y "Quién lo vende" muestra solo las que lo tienen', async () => {
    const r = await ctx.page.evaluate(() => {
      show();
      openQuickInspector(null, 2);
      const text = document.getElementById('inspector-no-copy-text').textContent;
      const hidden = document.getElementById('inspector-no-copy').hidden;
      openQuickInspector(null, 1);
      return { text, hidden, sellers: document.querySelectorAll('#inspector-sellers .sellers-box__row').length,
        count: document.querySelector('#inspector-sellers .sellers-box__count').textContent };
    });
    assert.deepStrictEqual(r, { text: 'Hay copias a la venta, pero no se pudo saber su precio. Miralas en Discogs.', hidden: false, sellers: 1, count: '1 copia, más 1 de precio desconocido' });
  });

  test('si no se leyó el precio de ninguna oferta, lo dice al terminar en vez de "no hay copias"', async () => {
    const r = await ctx.page.evaluate(async () => {
      show();
      DiscogsOAuth.isConnected = () => true;
      window.adoptDiscogsAccountCountry = async () => {};
      const toasts = [], toast = window.showToast, scanSingle = window.scanSingleRelease;
      window.showToast = (msg) => { toasts.push(msg); };
      const unread = state.allListings.filter(l => l.releaseId === 2);
      window.scanSingleRelease = async (item) => ({ listings: item.id === 2 ? unread.map(l => ({ ...l })) : [], totalWorldListings: 2 });
      await startMarketplaceScan(0);
      Object.assign(window, { showToast: toast, scanSingleRelease: scanSingle });
      return { toasts, shops: state.groupedSellers.length, view: currentAppView };
    });
    assert.deepStrictEqual(r, { toasts: ['Encontramos copias a la venta, pero no pudimos saber sus precios. Miralas en Discogs.'], shops: 0, view: 'wantlist' });
  });

  test('en la planilla exportada la celda del precio queda vacía, no en 0.00', async () => {
    const r = await ctx.page.evaluate(() => { show(); const { headers, rows } = offerExportRows(); const i = headers.indexOf(t('csv.price')); return rows.map(row => row[i]); });
    assert.deepStrictEqual(r, ['', '15.00', '', '', '40.00']);
    assert.deepStrictEqual(ctx.errors, []);
  });
});
