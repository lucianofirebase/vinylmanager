/**
 * Costo de envío de cada oferta. Un texto como "Gratis en pedidos de más de €50" tiene un número que no es el costo, y la app
 * cobraba €50 (o daba el envío por leído sin tener un monto). Ahora queda sin dato: se usa el estimado, marcado. Datos simulados.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const row = (id, shipping, shop = 'tienda') => `<tr class="shortcut_navigable" data-seller-id="51">
  <td class="item_description"><a href="/sell/item/${id}">Disco</a><p class="item_condition">Media: Near Mint (NM or M-) Sleeve: Very Good Plus (VG+)</p></td>
  <td class="seller_info"><ul><li><a href="/seller/${shop}/profile">${shop}</a></li><li>99.6%, 120 ratings</li><li>Ships From:Japan</li></ul></td>
  <td><span class="price">${shipping.includes('¥') ? '¥3,000' : '€20.00'}</span><span class="item_shipping">${shipping}</span></td></tr>`;
const page = (rows) => `<html><body><table>${rows.join('')}</table></body></html>`;

describe('costo de envío de las ofertas', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      document.getElementById('buyer-country').value = 'Uruguay';
      window.read = (html) => parseReleaseHTML(html, 1, 'Uruguay').listings;
      window.shops = (listings) => {
        state.wants = [1, 2].map(id => ({ id, title: 'Disco ' + id, artist: 'Banda', totalWorldListings: 1 }));
        state.allListings = listings.map((l, i) => ({ ...l, releaseId: i + 1 }));
        groupListingsBySeller();
        return Object.fromEntries(state.groupedSellers.map(s => [s.name, { shipping: s.estimatedShipping, estimated: s.isShippingEstimated }]));
      };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('solo es un costo lo que Discogs publica como costo; lo demás queda sin dato', async () => {
    const none = [null, true, false];
    const cases = {
      'Gratis en pedidos de más de €50': none, 'Envío gratis en pedidos de más de €50': none, 'Free shipping on orders over €50': none, 'Free on orders over €50': none,
      'Gratis Versand ab €50': none, 'Versandkostenfrei ab €50': none, 'Livraison gratuite dès 50 €': none, 'Free for purchases above €50': none, 'Spedizione gratuita da €50': none,
      'Shipping: €10.00': none, '+ shipping': none, '': none,
      'Free shipping': [0, false, true], '+€0.00': [0, false, false], '+sin gastos de envío adicionales': [0, false, false],
      '+€10,99 envío': [10.99, false, false], '+€10.99 shipping': [10.99, false, false], '+€10.99 shipping (free from €50)': [10.99, false, false], '+€5,00 Versand': [5, false, false], '+5,00 € de frais de port': [5, false, false], '+¥2,500': [2500, false, false]
    };
    const got = await ctx.page.evaluate(html => read(html).map(l => [l.shippingVal, l.isShippingEstimated, l.isDirectFree]), page(Object.keys(cases).map((s, i) => row(900 + i, s))));
    assert.deepStrictEqual(Object.fromEntries(Object.keys(cases).map((k, i) => [k, got[i]])), cases);
  });

  test('la tienda usa el envío estimado, igual que si no publicara nada, y no los €50', async () => {
    const r = await ctx.page.evaluate(([a, b]) => [shops(read(a)).tienda, shops(read(b)).tienda],
      [page([row(1, 'Gratis en pedidos de más de €50')]), page([row(1, '+ shipping')])]);
    assert.deepStrictEqual(r[0], r[1]);
    assert.strictEqual(r[0].estimated, true);
    assert.ok(r[0].shipping > 0 && r[0].shipping !== 50, String(r[0].shipping));
  });

  test('si otra oferta de la tienda publica su envío, vale ese', async () => {
    const r = await ctx.page.evaluate(([a, b]) => [shops(read(a)).tienda, shops(read(b)).tienda],
      [page([row(1, '+€10.00 shipping'), row(2, 'Gratis en pedidos de más de €50')]), page([row(1, '+€10.00 shipping'), row(2, '+ shipping')])]);
    assert.deepStrictEqual(r[0], r[1]);
    assert.strictEqual(r[0].estimated, false);
  });

  test('en la tienda se ve como estimado, el filtro "Envía a mi país" la saca y en la exportación la celda queda vacía', async () => {
    const r = await ctx.page.evaluate(html => {
      shops(read(html));
      state.groupedSellers.forEach(s => { s.aspChecked = true; });
      filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = false;
      navigateToView('results-sellers', false);
      renderResults();
      const card = document.querySelector('#results-grid > .seller-card');
      const text = card.textContent;
      filterHasShipping.checked = true;
      renderResults();
      return { warned: !!card.querySelector('.shipping-estimate-warning'), approx: text.includes('≈'), fifty: /50[.,]00/.test(text),
        hiddenByFilter: state.visibleSellers.length === 0, csv: offerExportRows(state.allListings).rows.map(x => x[8]) };
    }, page([row(1, 'Gratis en pedidos de más de €50')]));
    assert.deepStrictEqual(r, { warned: true, approx: true, fifty: false, hiddenByFilter: true, csv: [''] });
    assert.deepStrictEqual(ctx.errors, []);
  });
});
