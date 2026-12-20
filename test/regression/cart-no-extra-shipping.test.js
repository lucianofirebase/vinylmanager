/**
 * Regresión: con discos de una tienda en el carrito, Discogs muestra en sus otras ofertas
 * "+sin gastos de envío adicionales" en vez del envío. La app lo tomaba como envío desconocido, marcaba la
 * tienda entera como estimada y el filtro "Envía a mi país" la sacaba de los resultados (pasó con hhv y las
 * demás tiendas del carrito). HTML sintético con la estructura de las páginas de ofertas (sin datos reales).
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const row = (listingId, seller, shipping) => `
<tr class="shortcut_navigable" data-seller-id="${listingId}">
  <td class="item_description"><a href="/es/sell/item/${listingId}">Artista - Disco</a>
    <p class="item_condition">Estado del soporte: Mint (M)</p></td>
  <td class="seller_info"><ul>
    <li><a href="/seller/${seller}/profile">${seller}</a></li>
    <li>99.5% , <a href="/sell/seller_feedback/${seller}">1,000 ratings</a></li>
    <li>Envía desde:Germany</li></ul></td>
  <td class="price_cell"><span class="price" data-pricevalue="12.99">€12,99</span>
    <span class="item_shipping">${shipping}</span></td>
</tr>`;
const html = `<!DOCTYPE html><html><head></head><body><table class="mpitems"><tbody>
${row(101, 'tiendaCarrito', '+sin gastos de envío adicionales')}
${row(102, 'tiendaSinDato', '')}
${row(103, 'tiendaNormal', '+€10,99 envío')}
</tbody></table></body></html>`;

describe('"sin gastos de envío adicionales" (tienda con pedido en el carrito)', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('la tienda envía: no queda como envío desconocido; su envío no se inventa', async () => {
    const r = await ctx.page.evaluate((h) => {
      const res = parseReleaseHTML(h, 42, 'Uruguay');
      const by = Object.fromEntries((res.listings || res).map(l => [l.sellerName, l]));
      return Object.fromEntries(Object.entries(by).map(([k, l]) => [k, { est: l.isShippingEstimated, cart: !!l.shipsWithCartOrder, val: l.shippingVal, free: l.isDirectFree }]));
    }, html);
    assert.deepStrictEqual(r.tiendaCarrito, { est: false, cart: true, val: 0, free: false });
    assert.strictEqual(r.tiendaSinDato.est, true, 'sin texto de envío sigue siendo desconocido');
    assert.deepStrictEqual(r.tiendaNormal, { est: false, cart: false, val: 10.99, free: false });
  });
});

describe('tienda con algunas ofertas sin monto de envío ("+envío")', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('si alguna oferta muestra el envío, la tienda envía: no queda como estimada', async () => {
    const r = await ctx.page.evaluate(() => {
      const base = { rating: 99.5, ratingCount: 1000, shipsFrom: 'Germany', currency: 'EUR', priceVal: 14.99, mediaCondition: 'M' };
      state.allListings = [
        { ...base, releaseId: 1, sellerName: 'mixta', shippingVal: 30, isShippingEstimated: false },
        { ...base, releaseId: 2, sellerName: 'mixta', shippingVal: 0, isShippingEstimated: true },
        { ...base, releaseId: 3, sellerName: 'sinDato', shippingVal: 0, isShippingEstimated: true }
      ];
      groupListingsBySeller();
      return Object.fromEntries(state.groupedSellers.map(s => [s.name, s.isShippingEstimated]));
    });
    assert.deepStrictEqual(r, { mixta: false, sinDato: true });
  });
});
