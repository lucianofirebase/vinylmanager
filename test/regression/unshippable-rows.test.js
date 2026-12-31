/**
 * Regresión: qué copias no llegan a tu país se decidía por una frase en español o inglés en cualquier parte de la fila.
 * La nota de un vendedor con esa frase escondía una copia que sí se envía, y con Discogs en otro idioma pasaban como
 * comprables las que no. Discogs marca esas filas con la clase "unavailable" en todos los idiomas.
 * HTML sintético con la forma y los avisos de una página real (leída el 2026-12-30).
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

// Lo que dice Discogs en cada idioma: el aviso y desde dónde envía la tienda.
const NOTICES = [['No disponible en Uruguay', 'Enviado desde'], ['Unavailable in Uruguay', 'Ships From'], ['In Uruguay nicht erhältlich', 'Versand aus'],
  ['Indisponible en Uruguay', 'Expédie depuis'], ['Non disponibile in Uruguay', 'Spedisce da'], ['Uruguayでは利用不可', '出荷元'], ['Indisponível em: Uruguay', 'Ships From']];
const row = (id, { cls = '', notice = '', from = 'Ships From', note = '', shipping = '+€10.00 shipping' } = {}) => `
<tr class="shortcut_navigable ${cls}">
  <td class="item_description"><strong><a href="/sell/item/${id}">Artista - Disco</a></strong><p class="hide-desktop muted">${notice}</p>
    <p class="item_condition">Mint (M)</p><p class="hide_mobile">${note}</p></td>
  <td class="seller_info"><ul><li><a href="/seller/tienda_${id}/profile">tienda_${id}</a></li><li>99.5% , <a href="#">1,000 ratings</a></li><li><span>${from}:</span>Germany</li></ul></td>
  <td class="item_price hide_mobile"><span class="price" data-pricevalue="10">€10.00</span><span class="item_shipping">${shipping}</span></td>
  ${notice ? `<td class="item_add_to_cart hide_mobile cart_button_substitute_text muted">${notice}</td>` : '<td class="item_add_to_cart hide_mobile"><a href="#">Añadir al carrito</a></td>'}
</tr>`;
const page = (rows) => `<!DOCTYPE html><html><head></head><body><table class="mpitems"><tbody>${rows.join('')}</tbody></table>
<div class="pagination"><strong class="pagination_total"> 1 – ${rows.length} of ${rows.length} </strong></div></body></html>`;

describe('copias que no llegan a tu país', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  const read = (rows) => ctx.page.evaluate((h) => {
    const r = window.parseReleaseHTML(h, 1, 'Uruguay', 0);
    return { shops: r.listings.map(l => l.sellerName), unshippable: r.unshippableCount, from: r.unshippableLocations, blocked: r.isBlockedByShipping };
  }, page(rows));

  test('se reconocen con Discogs en cualquier idioma', async () => {
    for (const [notice, from] of NOTICES) {
      assert.deepStrictEqual(await read([row(1), row(2, { cls: 'unavailable', notice, from })]), { shops: ['tienda_1'], unshippable: 1, from: ['Germany'], blocked: false }, notice);
    }
  });

  test('la nota de un vendedor no esconde su copia', async () => {
    for (const note of ['No disponible en plataformas digitales', 'Not available in stores', 'This shop does not ship to Brazil', 'No hace envíos los lunes', 'No envía a Chile', 'No envia a Chile']) {
      assert.deepStrictEqual(await read([row(1, { note })]), { shops: ['tienda_1'], unshippable: 0, from: [], blocked: false }, note);
    }
  });

  test('si ninguna llega, el disco queda como bloqueado', async () => {
    const rows = [1, 2].map(id => row(id, { cls: 'unavailable', notice: NOTICES[1][0] }));
    assert.deepStrictEqual(await read(rows), { shops: [], unshippable: 2, from: ['Germany'], blocked: true });
  });

  test('si Discogs deja de poner la marca, el aviso fuera de la nota alcanza', async () => {
    assert.deepStrictEqual(await read([row(1), row(2, { notice: NOTICES[0][0] })]), { shops: ['tienda_1'], unshippable: 1, from: ['Germany'], blocked: false });
  });

  test('una copia sin costo de envío publicado no se descarta', async () => {
    assert.deepStrictEqual((await read([row(1, { shipping: '+shipping' })])).shops, ['tienda_1']);
    assert.deepStrictEqual(ctx.errors, []);
  });
});
