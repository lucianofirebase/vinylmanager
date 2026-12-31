/**
 * Regresión: el aviso de Discogs "no hay copias que se envíen a tu país" se buscaba en toda la página, con las notas de
 * los vendedores incluidas. Una nota que decía algo parecido hacía creer que el disco entero estaba bloqueado: no se
 * leían las páginas siguientes y las copias contaban como no enviables.
 * HTML sintético con la forma de una página real (la nota va dentro de la fila de la oferta).
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const row = (id, note = '') => `
<tr class="shortcut_navigable">
  <td class="item_description"><strong><a href="/sell/item/${id}">Artista - Disco</a></strong>
    <p class="item_condition">Mint (M)</p><p class="hide_mobile">${note}</p></td>
  <td class="seller_info"><ul><li><a href="/seller/tienda_${id}/profile">tienda_${id}</a></li><li>99.5% , <a href="#">1,000 ratings</a></li><li>Ships From:Germany</li></ul></td>
  <td class="price_cell"><span class="price" data-pricevalue="10">€10.00</span><span class="item_shipping">+€10.00 shipping</span></td>
</tr>`;
const release = (rows, { total = rows.length, notice = '' } = {}) => `<!DOCTYPE html><html><head></head><body><p>${notice}</p>
<table class="mpitems"><tbody>${rows.join('')}</tbody></table>
<div class="pagination"><strong class="pagination_total"> 1 – ${Math.min(250, total)} of ${total} </strong></div></body></html>`;

describe('una nota de un vendedor no es un aviso de Discogs', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  const read = (html) => ctx.page.evaluate((h) => {
    const r = window.parseReleaseHTML(h, 1, 'Uruguay', 0);
    return { listings: r.listings.length, total: r.totalWorldListings, unshippable: r.unshippableCount, notice: r.hasShippingBlockNotice, blocked: r.isBlockedByShipping, next: ScanPlan.remainingReleasePages(r) };
  }, html);

  test('se siguen leyendo las páginas que faltan', async () => {
    const r = await read(release([row(1), row(2, 'If this seller does not ship to your country, ask me first')], { total: 260 }));
    assert.deepStrictEqual([r.notice, r.blocked, r.next], [false, false, [2]]);
    assert.strictEqual(r.listings, 2);
  });

  test('las copias no pasan a contar como no enviables', async () => {
    for (const note of ['More items available from other countries', 'Más copias disponibles de otros países en mi tienda']) {
      assert.deepStrictEqual(await read(release([row(1), row(2, note), row(3)])), { listings: 3, total: 3, unshippable: 0, notice: false, blocked: false, next: [] }, note);
    }
  });

  test('el aviso de Discogs, fuera de las ofertas, se sigue reconociendo', async () => {
    const notice = 'No hay artículos disponibles a la venta que se envíen a Uruguay.';
    const r = await read(release([], { total: 4, notice }));
    assert.deepStrictEqual(r, { listings: 0, total: 4, unshippable: 4, notice: true, blocked: true, next: [] });
    assert.strictEqual((await read(release([row(1)], { total: 260, notice }))).notice, true);
    assert.deepStrictEqual(ctx.errors, []);
  });
});
