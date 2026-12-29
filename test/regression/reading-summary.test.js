/**
 * Resumen de lectura arriba del listado: cuántas ofertas leyó el último análisis y qué dato faltó en cuántas.
 * Solo dice lo que se midió: sin medición (todo guardado, o un análisis restaurado) no aparece. Datos inventados.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('resumen de lectura del último análisis', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      window.readingLine = () => { const el = [...document.querySelectorAll('.reading-summary')].find(x => x.offsetParent); return el ? el.textContent.trim() : null; };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  // Dibuja los resultados con esa medición y devuelve lo que se lee en pantalla (null si no se ve).
  // wants: cuántos discos tiene la lista (por defecto, los que cuenta la medición).
  const show = (change, wants) => ctx.page.evaluate(({ change, wants }) => {
    const L = (id) => ({ releaseId: id, sellerName: 'tienda', shipsFrom: 'France', currency: 'EUR', priceVal: 20, shippingVal: 8,
      mediaCondition: 'M', sleeveCondition: 'M', rating: 100, ratingCount: 10, thresholds: {}, listingId: String(id) });
    document.getElementById('buyer-country').value = 'Uruguay';
    state.buyerCountry = 'Uruguay';
    state.wants = Array.from({ length: wants }, (_, i) => ({ id: i + 1, title: 'Disco ' + (i + 1), artist: 'A' }));
    state.allListings = [L(1), L(2)];
    state.readingReport = change && ReadingReport.newReport();
    const { fields = {}, ...totals } = change || {};
    Object.assign(state.readingReport || {}, totals);
    Object.entries(fields).forEach(([field, counts]) => Object.assign(state.readingReport.fields[field], counts));
    groupListingsBySeller();
    navigateToView('results-sellers', false);
    renderResults();
    return window.readingLine();
  }, { change, wants: wants || Math.max(2, ['records', 'unread', 'cached'].reduce((n, k) => n + ((change || {})[k] || 0), 0)) });

  test('dice cuántas ofertas leyó y qué dato faltó en cuántas', async () => {
    assert.strictEqual(await show({ records: 880, offers: 5400, fields: { media: { empty: 30, unknown: 2 }, price: { empty: 4 } } }),
      'Último análisis: 5.400 ofertas leídas. 32 sin estado, 4 sin precio.');
    assert.strictEqual(await show({ records: 2, offers: 1, fields: { shipping: { unknown: 1 } } }),
      'Último análisis: 1 oferta leída. 1 sin dato de envío.');
  });

  test('si Discogs dice que no tiene el dato, no es un dato que faltó leer', async () => {
    assert.strictEqual(await show({ records: 2, offers: 60, fields: { sleeve: { none: 5 }, rating: { none: 3 } } }),
      'Último análisis: 60 ofertas leídas. Se leyeron todos sus datos.');
  });

  test('las ofertas y los discos que no se pudieron leer también se dicen', async () => {
    assert.strictEqual(await show({ records: 10, offers: 60, failed: 2, noShop: 3, unread: 1, incomplete: 2 }),
      'Último análisis: 60 ofertas leídas. Se leyeron todos sus datos. 5 ofertas no se pudieron leer. 1 disco no se pudo leer. De 2 discos no se leyeron todas las ofertas.');
    assert.strictEqual(await show({ records: 2, noShop: 40 }),
      'Último análisis: no se leyó ninguna oferta. 40 ofertas no se pudieron leer.');
  });

  test('los discos que quedaron fuera de los números se dicen: guardados, o sin mirar por cancelar o retomar', async () => {
    assert.strictEqual(await show({ records: 10, offers: 60, cached: 120 }),
      'Último análisis: 60 ofertas leídas. Se leyeron todos sus datos. 120 discos ya estaban guardados y no están en estos números.');
    assert.strictEqual(await show({ records: 50, offers: 300 }, 880),
      'Último análisis: 300 ofertas leídas. Se leyeron todos sus datos. Otros 830 discos de tu lista no están en estos números.');
  });

  test('si ninguna tienda pasa los filtros también se ve: puede ser por lo que no se leyó', async () => {
    await show({ records: 2, offers: 60, fields: { media: { empty: 60 } } });
    const r = await ctx.page.evaluate(() => {
      state.allListings.forEach(l => { l.mediaCondition = null; });
      groupListingsBySeller();
      filterMinCondition.value = 'VG+';
      renderResults();
      return { empty: !!document.getElementById('no-results-state').offsetParent, line: window.readingLine() };
    });
    assert.deepStrictEqual(r, { empty: true, line: 'Último análisis: 60 ofertas leídas. 60 sin estado.' });
  });

  test('sin nada medido no aparece', async () => {
    assert.strictEqual(await show(null), null);
    assert.strictEqual(await show({ cached: 2 }), null);
  });

  test('sigue el idioma elegido', async () => {
    await show({ records: 878, offers: 5400, unread: 1, cached: 1, fields: { media: { empty: 32 }, price: { empty: 4 } } });
    const text = await ctx.page.evaluate(() => {
      I18n.setLanguage('en');
      const said = window.readingLine();
      I18n.setLanguage('es');
      return said;
    });
    assert.strictEqual(text, 'Last scan: 5,400 listings read. 32 with no condition, 4 with no price. 1 record could not be read. 1 record was already saved and is not in these numbers.');
  });

  test('un análisis de verdad la muestra; si después se releen discos, deja de mostrarse: los números ya son otros', async () => {
    const r = await ctx.page.evaluate(async () => {
      DiscogsOAuth.isConnected = () => true;
      window.adoptDiscogsAccountCountry = async () => {};
      window.loadSellerShippingPolicies = async () => {};
      window.fetchThroughTab = async (url) => {
        const id = (url.match(/release\/(\d+)/) || [])[1];
        if (id === '3') throw new Error('HTTP Error 500');
        return `<html><body><strong class="pagination_total">1 – 1 of 1</strong><table><tr class="shortcut_navigable" data-seller-id="${id}">
          <td class="item_description"><a href="/sell/item/${id}">Disco</a><p class="item_condition"></p></td>
          <td class="seller_info"><ul><li><a href="/seller/tienda/profile">tienda</a></li>\n<li>99.6%, 120 ratings</li>\n<li>Ships From:Germany</li></ul></td>
          <td><span class="price" data-pricevalue="20.00">€20.00</span><span class="item_shipping">+€10.00 shipping</span></td></tr></table></body></html>`;
      };
      state.wants = [1, 2, 3].map(id => ({ id, title: 'D' + id, artist: 'A', forSaleCount: 1 }));
      await startMarketplaceScan(0);
      await new Promise(resolve => { const wait = () => document.body.classList.contains('is-finishing-scan') ? setTimeout(wait, 50) : resolve(); wait(); });
      const scanned = window.readingLine();
      await rescanReleases([state.wants[0]]);
      return { scanned, reread: window.readingLine(), stillShops: state.groupedSellers.length };
    });
    assert.deepStrictEqual(r, { scanned: 'Último análisis: 2 ofertas leídas. 2 sin estado, 2 sin estado de la funda. 1 disco no se pudo leer.', reread: null, stillShops: 1 });
  });

  test('al actualizar la lista, si entran o salen discos, tampoco se muestra', async () => {
    const refresh = (ids) => ctx.page.evaluate(async (ids) => {
      window.fetchDirect = async () => JSON.stringify({ pagination: { pages: 1, items: ids.length },
        wants: ids.map(id => ({ id, basic_information: { id, title: 'D' + id, artists: [{ name: 'A' }], labels: [], formats: [{ name: 'Vinyl' }] } })) });
      state.username = 'tester';
      await refreshWantlistIncremental();
      return !!state.readingReport;
    }, ids);
    await show({ records: 2, offers: 60 });
    assert.strictEqual(await refresh([1, 2]), true, 'la lista no cambió: los números siguen valiendo');
    assert.strictEqual(await refresh([1]), false);
  });

  test('un análisis guardado que se restaura no hereda la cuenta de otro', async () => {
    await show({ records: 2, offers: 60 });
    const text = await ctx.page.evaluate(async () => {
      const { allListings, wants } = state;
      const seller = JSON.parse(JSON.stringify(state.groupedSellers));
      await restoreCompletedScanIfAvailable('tester', { timestamp: Date.now(), username: 'tester', buyerCountry: 'Uruguay', allListings, wants, groupedSellers: seller });
      const list = document.getElementById('results-grid');
      return { listShown: !!list.offsetParent, shops: state.groupedSellers.length, line: window.readingLine() };
    });
    assert.deepStrictEqual(text, { listShown: true, shops: 1, line: null });
  });
});
