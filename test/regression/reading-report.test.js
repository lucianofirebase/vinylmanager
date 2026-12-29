/**
 * Contador de lectura: por cada oferta de Discogs, qué dato no se pudo leer ANTES de que la app ponga un valor
 * supuesto (VG+, 100%, USD, 0…). Solo cuenta: lo que muestra la app no cambia. HTML sintético, sin datos reales.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const GOOD = { shop: 'tienda', condition: 'Media: Near Mint (NM or M-) Sleeve: Very Good Plus (VG+)', rating: '99.6%, 120 ratings', from: 'Ships From:Germany',
  price: '<span class="price" data-pricevalue="20.00">€20.00</span>', shipping: '+€10.00 shipping' };
const row = (id, over = {}) => {
  const o = { ...GOOD, ...over };
  const name = o.shop.includes('%E0') ? o.shop : decodeURIComponent(o.shop);
  return `<tr class="shortcut_navigable" data-seller-id="${id}">
  <td class="item_description"><a href="/sell/item/${id}">Disco</a><p class="item_condition">${o.condition}</p></td>
  <td class="seller_info"><ul>${o.shop ? `<li><a href="/seller/${o.shop}/profile">${name}</a></li>\n` : ''}<li>${o.rating}</li>\n<li>${o.from}</li></ul></td>
  <td>${o.price}<span class="item_shipping">${o.shipping}</span></td></tr>`;
};
const page = (rows, total = rows.length) => `<html><body><strong class="pagination_total">1 – ${rows.length} of ${total}</strong><table>${rows.join('')}</table></body></html>`;

describe('contador de lectura de las páginas de Discogs', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      document.getElementById('buyer-country').value = 'Uruguay';
      window.count = (html) => { const report = ReadingReport.newReport(); const r = parseReleaseHTML(html, 1, 'Uruguay'); ReadingReport.addRecord(report, r); return { report, listings: r.listings }; };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  const count = (rows) => ctx.page.evaluate(html => window.count(html), page(rows));
  const statusesOf = async (over) => {
    const { report } = await count([row(1, over)]);
    return Object.fromEntries(Object.entries(report.fields).flatMap(([field, f]) => ['none', 'empty', 'unknown'].filter(s => f[s]).map(s => [field, s])));
  };

  test('una oferta completa no tiene nada sin leer', async () => {
    assert.deepStrictEqual(await statusesOf({}), {});
  });

  test('cada dato que falta se cuenta, aunque la app muestre un valor supuesto', async () => {
    const { report, listings } = await count([row(1, { condition: '', rating: '', from: '', price: '', shipping: '' })]);
    assert.deepStrictEqual(Object.fromEntries(Object.entries(report.fields).map(([k, f]) => [k, f.empty])),
      { media: 1, sleeve: 1, rating: 1, price: 1, currency: 1, shipping: 1, country: 1 });
    // El precio, la moneda y el envío ya quedan sin dato; los demás siguen con un valor supuesto: se corrigen en las tareas siguientes.
    const { mediaCondition, sleeveCondition, rating, priceVal, currency, shippingVal } = listings[0];
    assert.deepStrictEqual({ mediaCondition, sleeveCondition, rating, priceVal, currency, shippingVal },
      { mediaCondition: 'VG+', sleeveCondition: 'VG', rating: 100, priceVal: null, currency: null, shippingVal: null });
  });

  test('"Discogs dice que no tiene" va aparte de "no se pudo leer"', async () => {
    assert.deepStrictEqual(await statusesOf({ condition: 'Media: Mint (M) Sleeve: Not Graded' }), { sleeve: 'none' });
    assert.deepStrictEqual(await statusesOf({ condition: 'Media: Mint (M)' }), { sleeve: 'empty' });
    assert.deepStrictEqual(await statusesOf({ rating: 'New Seller' }), { rating: 'none' });
    assert.deepStrictEqual(await statusesOf({ shipping: '+ shipping' }), { shipping: 'none' });
  });

  test('un texto que la app lee mal cuenta como no leído y deja una muestra, sin el nombre de la tienda', async () => {
    assert.deepStrictEqual(await statusesOf({ rating: '99,5%, 120 ratings' }), { rating: 'unknown' }); // hoy se lee "5%"
    assert.deepStrictEqual(await statusesOf({ price: '<span class="price">20.00</span>' }), { currency: 'unknown' });
    assert.deepStrictEqual(await statusesOf({ price: '<span class="price">€ --</span>' }), { price: 'unknown' });
    assert.deepStrictEqual(await statusesOf({ shipping: 'Envío gratis en pedidos de más de €50' }), { shipping: 'unknown' });
    const { report } = await count([row(1, { shop: 'mi_tienda', rating: 'algo raro' })]);
    assert.deepStrictEqual(report.fields.rating.samples.unknown, ['algo raro']);
  });

  test('un "%" en el nombre de la tienda no es su calificación', async () => {
    assert.deepStrictEqual(await statusesOf({ shop: '100%25vinilo', rating: '' }), { rating: 'empty' });
    assert.deepStrictEqual(await statusesOf({ shop: '100%25vinilo' }), { rating: 'unknown' }); // hoy se lee "100%"
    assert.deepStrictEqual(await statusesOf({ shop: '9' }), {}); // un nombre corto no borra parte del número
  });

  test('lo que sí se lee: envío gratis, sin envío adicional, yenes y Discogs en español', async () => {
    for (const over of [{ shipping: 'Free shipping' }, { shipping: '+sin gastos de envío adicionales' }, { shipping: '+€0.00' },
      { price: '<span class="price">¥3,000</span>', shipping: '+¥2,500' }, { from: 'Desde:Alemania', condition: 'Soporte: Very Good (VG) Condición de la funda: Generic' }]) {
      assert.deepStrictEqual(await statusesOf(over), {}, JSON.stringify(over));
    }
  });

  test('ninguna fila se pierde en silencio: las que fallan, las que no envían y las que no tienen tienda', async () => {
    const { report, listings } = await count([row(1), row(2, { shop: '%E0%A4%A' }), row(3, { from: 'No disponible en Uruguay' }), row(4, { shop: '' })]);
    assert.deepStrictEqual({ rows: report.rows, offers: report.offers, failed: report.failed, unshippable: report.unshippable, noShop: report.noShop, shown: listings.length },
      { rows: 4, offers: 1, failed: 1, unshippable: 1, noShop: 1, shown: 1 });
  });

  test('análisis completo: suma los discos leídos, junta las páginas sin repetir y no guarda el conteo', async () => {
    const pages = { 11: [page([row(1), row(2, { condition: '' })], 260), page([row(2, { condition: '' }), row(3)], 260)], 12: [page([row(4, { price: '' })])] };
    const r = await ctx.page.evaluate(async (pages) => {
      DiscogsOAuth.isConnected = () => true;
      window.adoptDiscogsAccountCountry = async () => {};
      window.loadSellerShippingPolicies = async () => {};
      window.fetchThroughTab = async (url) => {
        const id = (url.match(/release\/(\d+)/) || [])[1], n = Number((url.match(/[?&]page=(\d+)/) || [0, 1])[1]);
        if (id === '13') throw new Error('HTTP Error 500');
        return pages[id][n - 1];
      };
      state.wants = [11, 12, 13, 14].map(id => ({ id, title: 'D' + id, artist: 'A', forSaleCount: 1 }));
      const scanSingle = window.scanSingleRelease;
      window.scanSingleRelease = (item, ...rest) => item.id === 14 ? Promise.resolve({ isFromCache: true, listings: [] }) : scanSingle(item, ...rest);
      await startMarketplaceScan(0);
      window.scanSingleRelease = scanSingle;
      const saved = JSON.stringify(await new Promise(res => chrome.storage.local.get(null, res))) + JSON.stringify(localStorage);
      const { records, cached, unread, rows, offers, repeated, fields } = state.readingReport;
      return { records, cached, unread, rows, offers, repeated, media: fields.media.empty, price: fields.price.empty, shown: state.allListings.length, savedIt: /"(?:reading|readingReport)":/.test(saved) };
    }, pages);
    assert.deepStrictEqual(r, { records: 2, cached: 1, unread: 1, rows: 5, offers: 4, repeated: 1, media: 1, price: 1, shown: 4, savedIt: false });
  });

  test('si se cancela y vuelven los resultados anteriores, vuelve también su conteo', async () => {
    const r = await ctx.page.evaluate(async () => {
      const before = state.readingReport;
      const scanSingle = window.scanSingleRelease;
      window.scanSingleRelease = async () => { state.cancelRequested = true; return { listings: [] }; };
      await startMarketplaceScan(0);
      window.scanSingleRelease = scanSingle;
      return { same: state.readingReport === before, offers: state.readingReport.offers };
    });
    assert.deepStrictEqual(r, { same: true, offers: 4 });
  });
});
