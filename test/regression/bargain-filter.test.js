/**
 * Filtro "Gangas": solo los discos que cuestan menos que la mediana de sus ventas. La mediana viene en la página de
 * ofertas que el análisis ya lee, así que no hace falta consultar nada más. Un disco sin ventas no se sabe si es ganga:
 * no pasa, y se avisa cuántos son. Datos simulados con la forma de la página real.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const stats = (last, low, median, high) => `<div id="statistics"><ul><li><span>Lo tienen:</span> <a class="coll_num">42</a></li><li><span>Valoración media:</span> 3.88 / 5</li></ul>
  <ul class="last"><li><span>Último vendido:</span> ${last}</li><li><span>precio más bajo:</span> ${low}</li><li><span>Precio medio:</span> ${median}</li><li><span>precio más alto:</span> ${high}</li></ul></div>`;
const page = (statistics) => `<html><body>${statistics}<table><tr class="shortcut_navigable" data-seller-id="51">
  <td class="item_description"><a href="/sell/item/900">Disco</a><p class="item_condition">Media: Mint (M) Sleeve: Mint (M)</p></td>
  <td class="seller_info"><ul><li><a href="/seller/tienda/profile">tienda</a></li>\n<li>99.6%, 120 ratings</li>\n<li>Ships From:Japan</li></ul></td>
  <td><span class="price">€20.00</span><span class="item_shipping">+€10.00 shipping</span></td></tr></table></body></html>`;

describe('filtro "Gangas"', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      document.getElementById('buyer-country').value = 'Uruguay';
      window.loadSellerShippingPolicies = async () => {};
      CURRENCY_MAP.EUR.rate = 1.2;
      // Cada tienda: { nombre: [[disco, precio, mediana, moneda de la mediana, estado], …] }
      window.show = (shops, { bargains = true, minMatches = '1', grade = 'any' } = {}) => {
        state.wants = [1, 2, 3, 4].map(id => ({ id, title: 'Disco ' + id, artist: 'Banda', totalWorldListings: 9 }));
        state.allListings = Object.entries(shops).flatMap(([sellerName, records]) => records.map(([releaseId, priceVal, median, currency = 'EUR', mediaCondition = 'M'], i) => ({
          releaseId, sellerName, sellerId: 7, listingId: `${sellerName}${releaseId}-${i}`, priceVal, shippingVal: 5, currency: 'EUR', shipsFrom: 'Japan',
          mediaCondition, sleeveCondition: 'M', rating: 100, ratingCount: 50, thresholds: {}, ...(median ? { soldMedian: { value: median, currency } } : {})
        })));
        filterMinMatches.value = minMatches; filterRating.value = '0'; filterMinCondition.value = grade; filterHasShipping.checked = false; sortBy.value = 'matches-desc';
        groupListingsBySeller();
        state.groupedSellers.forEach(s => { s.aspChecked = true; });
        navigateToView('results-sellers', false);
        const box = document.getElementById('filter-bargains');
        renderResults(); // recién con resultados se habilitan los filtros
        if (box.checked !== bargains) box.click();
        return state.visibleSellers.map(s => [s.name, s.displayListings.map(l => l.releaseId)]);
      };
      window.notice = (id) => { const el = document.getElementById(id); return !el || el.hidden || !el.offsetHeight ? null : el.textContent.replace(/\s+/g, ' ').trim(); };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });
  const run = (fn, arg) => ctx.page.evaluate(fn, arg);

  test('lee la mediana de la página de ofertas, en cualquier idioma y moneda', async () => {
    const read = (statistics) => run(html => parseReleaseHTML(html, 1, 'Uruguay').listings[0].soldMedian || null, page(statistics));
    assert.deepStrictEqual(await read(stats('27 Dec 26', '€0,42', '€2,34', '€8,33')), { value: 2.34, currency: 'EUR' });
    assert.deepStrictEqual(await read(stats('27 Dec 26', '$1.00', '$1,234.56', '$9,000.00')), { value: 1234.56, currency: 'USD' });
    assert.deepStrictEqual(await read(stats('27 Dec 26', '¥900', '¥2.300', '¥9.000')), { value: 2300, currency: 'JPY' });
    assert.strictEqual(await read(stats('Nunca', '--', '--', '--')), null, 'nunca se vendió: no hay mediana');
    assert.strictEqual(await read(''), null, 'la página no trae el cuadro');
  });

  test('muestra solo los discos más baratos que su mediana, y las tiendas que tienen alguno', async () => {
    const shops = { una: [[1, 10, 20], [2, 30, 20], [3, 20, 20]], cara: [[1, 25, 20]], dolares: [[4, 10, 15, 'USD']] };
    assert.deepStrictEqual((await run(s => show(s), shops)).sort(), [['dolares', [4]], ['una', [1]]], '€10 son US$12: menos que US$15');
    assert.deepStrictEqual((await run(s => show(s, { bargains: false }), shops)).length, 3);
  });

  test('una diferencia de menos de 1 % no es una ganga: puede ser solo el cambio de moneda', async () => {
    assert.deepStrictEqual(await run(s => show(s), { una: [[1, 19.95, 20], [2, 19.7, 20]] }), [['una', [2]]]);
  });

  test('con un estado mínimo, compara la copia que lo cumple y no una más barata en peor estado', async () => {
    const shops = { una: [[1, 5, 20, 'EUR', 'G'], [1, 25, 20, 'EUR', 'NM'], [2, 5, 20, 'EUR', 'G'], [2, 15, 20, 'EUR', 'NM']] };
    assert.deepStrictEqual(await run(s => show(s, { grade: 'VG+' }), shops), [['una', [2]]]);
  });

  test('el total de la tienda es el de las gangas, y cada una dice cuánto menos cuesta', async () => {
    const r = await run(s => {
      show(s);
      flushSellerCards();
      expandSellerCard('una');
      const row = document.querySelector('#seller-card-una .seller-listing-row');
      const badge = row.querySelector('.sales-badge');
      return { total: state.visibleSellers[0].buyListings.length, rows: document.querySelectorAll('#seller-card-una .seller-listing-row').length, badge: badge.textContent.trim(), tip: badge.dataset.tooltip, median: formatPrice(20, 'EUR') };
    }, { una: [[1, 13.6, 20], [2, 30, 20]] });
    assert.deepStrictEqual([r.total, r.rows, r.badge], [1, 1, '−32% vs ventas']);
    assert.strictEqual(r.tip, `Mediana de ventas en Discogs: ${r.median}, sin envío y con discos en cualquier estado.`);
  });

  test('los discos sin ventas no se muestran y se avisa cuántos son; sin el filtro, no hay aviso', async () => {
    const shops = { una: [[1, 10, 20], [2, 10, null]], otra: [[2, 12, null], [3, 9, null]] };
    const r = await run(s => ({ shown: show(s), on: notice('bargain-notice'), off: (show(s, { bargains: false }), notice('bargain-notice')) }), shops);
    assert.deepStrictEqual(r.shown, [['una', [1]]]);
    assert.match(r.on, /^2 discos no aparecen porque no tienen ventas registradas en Discogs o no pudimos leerlas\.$/);
    assert.strictEqual(r.off, null);
  });

  test('si "Lote" esconde tiendas con gangas, lo dice y las muestra', async () => {
    const r = await run(s => {
      const shown = show(s, { minMatches: '2' });
      const text = notice('lot-notice');
      document.querySelector('#lot-notice [data-show-lot]').click();
      return { shown, text, after: state.visibleSellers.length };
    }, { dos: [[1, 10, 20], [2, 10, 20]], una: [[1, 10, 20], [2, 30, 20]] });
    assert.deepStrictEqual(r.shown, [['dos', [1, 2]]]);
    assert.match(r.text, /^1 tienda más tiene gangas, pero menos de 2\. Mostrarla$/);
    assert.strictEqual(r.after, 2);
  });

  test('"Restablecer filtros" y "Mostrar todos los vendedores" lo apagan', async () => {
    const shops = { cara: [[1, 25, 20]] };
    const r = await run(s => {
      const box = document.getElementById('filter-bargains'), out = [];
      out.push(show(s).length);
      document.getElementById('btn-show-all-sellers').click();
      out.push(box.checked, state.visibleSellers.length);
      show(s);
      document.getElementById('btn-reset-filters').click();
      return [...out, box.checked];
    }, shops);
    assert.deepStrictEqual(r, [0, false, 1, false]);
  });
});
