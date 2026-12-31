/**
 * Estado del disco y de la funda. Si no se podía leer, la app decía VG+ y VG: una copia sin estado pasaba el filtro "VG+ o
 * superior" como si lo tuviera. Ahora dice "Sin dato" en todos lados y no pasa ningún mínimo. Datos simulados.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const row = (id, condition, price) => `<tr class="shortcut_navigable" data-seller-id="51">
  <td class="item_description"><a href="/sell/item/${id}">Disco</a><p class="item_condition">${condition}</p></td>
  <td class="seller_info"><ul><li><a href="/seller/tienda/profile">tienda</a></li><li>99.6%, 120 ratings</li><li>Ships From:Japan</li></ul></td>
  <td><span class="price">€${price}.00</span><span class="item_shipping">+€10.00 shipping</span></td></tr>`;
const page = (...rows) => `<html><body><table>${rows.join('')}</table></body></html>`;
const NM = 'Media: Near Mint (NM or M-) Sleeve: Very Good Plus (VG+)';

describe('estado de las copias', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      document.getElementById('buyer-country').value = 'Uruguay';
      window.read = (html, id = 1) => parseReleaseHTML(html, id, 'Uruguay').listings;
      // Muestra los resultados con ese estado mínimo; devuelve los precios de las copias que se ven.
      window.show = (listings, minCondition) => {
        state.wants = [1, 2].map(id => ({ id, title: 'Disco ' + id, artist: 'Banda', totalWorldListings: 1 }));
        state.allListings = listings;
        filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = minCondition; filterHasShipping.checked = false;
        groupListingsBySeller();
        state.groupedSellers.forEach(s => { s.aspChecked = true; });
        navigateToView('results-sellers', false);
        renderResults();
        return state.visibleSellers.flatMap(s => s.displayListings.map(l => l.priceVal));
      };
      window.tags = (html) => { const d = document.createElement('div'); d.innerHTML = html; return [...d.querySelectorAll('.cursor-help')].map(x => x.textContent.trim()); };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('lo que no se lee queda sin dato; sin funda y no calificada son datos distintos de genérica', async () => {
    const got = await ctx.page.evaluate(html => read(html).map(l => [l.mediaCondition, l.sleeveCondition]),
      page(row(1, '', 5), row(2, 'Media: Mint (M)', 5), row(3, 'Media: Mint (M) Sleeve: No Cover', 5), row(4, 'Media: Mint (M) Sleeve: Not Graded', 5), row(5, 'Media: Mint (M) Sleeve: Generic', 5), row(6, NM, 5)));
    assert.deepStrictEqual(got, [[null, null], ['M', null], ['M', 'No Cover'], ['M', 'Not Graded'], ['M', 'Generic'], ['NM', 'VG+']]);
  });

  test('con "VG+ o superior" no aparece, aunque sea la más barata; con "Cualquiera", sí', async () => {
    const r = await ctx.page.evaluate(([both, alone]) => ({ both: show(read(both), 'VG+'), alone: show(read(alone), 'VG+'), any: show(read(alone), 'any') }), [page(row(1, '', 5), row(2, NM, 9)), page(row(1, '', 5))]);
    assert.deepStrictEqual(r, { both: [9], alone: [], any: [5] });
  });

  test('al ordenar por estado va al final en los dos sentidos', async () => {
    const r = await ctx.page.evaluate(() => ['asc', 'desc'].map(dir => sortSellerListings([{ mediaCondition: 'VG' }, { mediaCondition: null }, { mediaCondition: 'NM' }], 'condition', dir).map(l => l.mediaCondition)));
    assert.deepStrictEqual(r, [['NM', 'VG', null], ['VG', 'NM', null]]);
  });

  for (const [lang, noData, media, stats] of [['es', 'Sin dato', /no pudimos leer el estado del disco/, /1 copia sin dato de estado/], ['en', 'No data', /couldn't read the record's condition/, /1 copy with no condition data/]]) {
    test(`lo dice en la tienda, la compra, el detalle, "quién lo vende", los cambios y Estadísticas (${lang})`, async () => {
      const r = await ctx.page.evaluate(async ([html, lang]) => {
        I18n.setLanguage(lang);
        show(read(html), 'any');
        const listing = state.allListings[0];
        const seller = state.groupedSellers[0];
        const row = document.createElement('div');
        row.innerHTML = buildSellerListingRowsHtml(seller.listings, seller, [], '');
        const gallery = document.createElement('div');
        gallery.innerHTML = buildSmartPurchaseGalleryHtml(seller, { coverHover: '', overflowBox: '' });
        openQuickInspector('tienda', 1);
        const text = (id) => document.getElementById(id).textContent.trim();
        const inspector = { media: text('inspector-media-grade'), sleeve: text('inspector-sleeve-grade'), desc: text('inspector-media-desc'), sellers: [...document.querySelectorAll('.sellers-box__grades .cursor-help')].map(x => x.textContent.trim()) };
        closeAllModals();
        const change = document.createElement('div');
        change.innerHTML = scanChangeItemHTML({ listing, want: state.wants[0] }, 'added');
        navigateToView('statistics', false);
        calculateAndRenderStats();
        return { row: [...row.querySelectorAll('.shop-row__grades > span')].map(x => x.textContent.trim()), gallery: gallery.querySelector('span.absolute').textContent.trim(), inspector, change: change.querySelector('.scan-change__text span:last-child').textContent, stats: document.querySelector('[data-chart="conditions"]').textContent.replace(/\s+/g, ' ') };
      }, [page(row(1, '', 5)), lang]);
      assert.deepStrictEqual(r.row, lang === 'es' ? ['Disco sin dato', 'Funda sin dato'] : ['Record no data', 'Sleeve no data']);
      assert.strictEqual(r.gallery.toLowerCase(), noData.toLowerCase());
      assert.deepStrictEqual([r.inspector.media, r.inspector.sleeve, r.inspector.sellers], [noData, noData, [noData, noData]]);
      assert.match(r.inspector.desc, media);
      assert.match(r.change, lang === 'es' ? /tienda · Estado sin dato/ : /tienda · No condition data/);
      assert.match(r.stats, stats);
      assert.doesNotMatch(r.stats, /NaN|0 de 0|0 of 0/);
      assert.deepStrictEqual(ctx.errors, []);
    });
  }

  test('sin funda y no calificada se dicen con su nombre, y la exportación deja vacío lo que no se leyó', async () => {
    const r = await ctx.page.evaluate(html => {
      I18n.setLanguage('es');
      const list = read(html);
      state.allListings = list;
      return { tags: list.map(l => tags(renderGoldmineTag(l.sleeveCondition, true))[0]), csv: offerExportRows(list).rows.map(x => [x[5], x[6]]) };
    }, page(row(1, 'Media: Mint (M) Sleeve: No Cover', 5), row(2, 'Media: Mint (M) Sleeve: Not Graded', 5), row(3, 'Media: Mint (M) Sleeve: Generic', 5), row(4, '', 5)));
    assert.deepStrictEqual(r, { tags: ['Sin funda', 'No calificada', 'Genérica', 'Sin dato'], csv: [['M', 'No Cover'], ['M', 'Not Graded'], ['M', 'Generic'], ['', '']] });
  });
});
