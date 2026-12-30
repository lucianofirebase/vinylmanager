/**
 * Calificación de las tiendas. Si no se podía leer, la app ponía 100%: una tienda sin calificaciones pasaba el filtro
 * "≥ 99%" y ganaba el orden "Mejor calificación". Ahora dice que no tiene o que no se pudo leer, y avisa cuántas tiendas
 * quedan ocultas por eso. Datos simulados.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const row = (id, rating, shop = 'tienda') => `<tr class="shortcut_navigable" data-seller-id="51">
  <td class="item_description"><a href="/sell/item/${id}">Disco</a><p class="item_condition">Media: Mint (M) Sleeve: Mint (M)</p></td>
  <td class="seller_info"><ul><li><a href="/seller/${shop}/profile">${decodeURIComponent(shop)}</a></li>\n<li>${rating}</li>\n<li>Ships From:Japan</li></ul></td>
  <td><span class="price">€20.00</span><span class="item_shipping">+€10.00 shipping</span></td></tr>`;
const page = (...rows) => `<html><body><table>${rows.join('')}</table></body></html>`;

describe('calificación de las tiendas', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      document.getElementById('buyer-country').value = 'Uruguay';
      window.loadSellerShippingPolicies = async () => {};
      window.offer = (sellerName, releaseId, rating, ratingCount) => ({ releaseId, sellerName, sellerId: 7, listingId: sellerName + releaseId, priceVal: 10 + releaseId, shippingVal: 5, currency: 'EUR',
        shipsFrom: 'Japan', mediaCondition: 'M', sleeveCondition: 'M', rating, ratingCount, thresholds: {} });
      // Cada tienda: [nombre, calificación, cantidad, cuántos discos].
      window.show = (shops, { minRating = '99', minMatches = '2' } = {}) => {
        state.wants = [1, 2].map(id => ({ id, title: 'Disco ' + id, artist: 'Banda', totalWorldListings: 9 }));
        state.allListings = shops.flatMap(([name, rating, count, n = 2]) => [1, 2].slice(0, n).map(id => offer(name, id, rating, count)));
        filterMinMatches.value = minMatches; filterRating.value = minRating; filterMinCondition.value = 'any'; filterHasShipping.checked = false; sortBy.value = 'rating-desc';
        groupListingsBySeller();
        state.groupedSellers.forEach(s => { s.aspChecked = true; });
        navigateToView('results-sellers', false);
        renderResults();
        return state.visibleSellers.map(s => s.name);
      };
      window.notice = () => { const el = document.getElementById('rating-notice'); return !el || el.hidden || !el.offsetHeight ? null : el.textContent.replace(/\s+/g, ' ').trim(); };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });
  const run = (fn, arg) => ctx.page.evaluate(fn, arg);
  const SHOPS = [['diez', 100, 40], ['ilegible', null, null], ['nueva', null, 0], ['unsolo', null, null, 1], ['baja', 97, 30]];

  test('lo que no se lee queda sin dato; "no tiene" es otra cosa', async () => {
    const got = await run(html => parseReleaseHTML(html, 1, 'Uruguay').listings.map(l => [l.rating, l.ratingCount]),
      page(row(1, '99.6%, 120 ratings'), row(2, '99,5%, 1,204 ratings'), row(3, '97.1%'), row(4, 'New Seller'), row(5, '100%, 0 ratings'), row(6, ''), row(7, '', '100%25vinilo'), row(8, '98.0%, 31 ratings', '100%25vinilo'), row(9, 'Sin calificaciones'), row(10, '100,0%, 0 Bewertungen')));
    assert.deepStrictEqual(got, [[99.6, 120], [99.5, 1204], [97.1, null], [null, 0], [null, 0], [null, null], [null, null], [98, 31], [null, 0], [null, 0]]);
  });

  test('una tienda toma la calificación de la primera oferta que la trae', async () => {
    const got = await run(() => {
      state.allListings = [offer('a', 1, null, null), offer('a', 2, 99.6, 120), offer('b', 1, undefined, undefined), offer('b', 2, null, 0)];
      groupListingsBySeller();
      return Object.fromEntries(state.groupedSellers.map(s => [s.name, [s.rating, s.ratingCount]]));
    });
    assert.deepStrictEqual(got, { a: [99.6, 120], b: [null, 0] });
  });

  test('no pasan un mínimo y quedan al final del orden; con "Cualquiera" se ven', async () => {
    assert.deepStrictEqual(await run(s => show(s), SHOPS), ['diez']);
    const all = await run(s => show(s, { minRating: '0' }), SHOPS);
    assert.deepStrictEqual([all.slice(0, 2), all.slice(2).sort()], [['diez', 'baja'], ['ilegible', 'nueva']]);
  });

  test('avisa cuántas oculta por eso, sin contar las que otro filtro ya saca, y el botón las muestra', async () => {
    const r = await run(async (shops) => {
      show(shops);
      const before = notice();
      document.querySelector('#rating-notice button').click();
      return { before, filter: filterRating.value, saved: localStorage.getItem('filter_min_rating'), after: notice(), shown: state.visibleSellers.length };
    }, SHOPS);
    assert.match(r.before, /^2 tiendas no aparecen porque no tienen calificación o no pudimos leerla\. Ver tiendas con cualquier reputación$/);
    assert.deepStrictEqual([r.filter, r.saved, r.after, r.shown], ['0', '0', null, 4]);
  });

  test('el aviso también se ve si no queda ninguna tienda, y no aparece si no oculta ninguna', async () => {
    const r = await run(() => [show([['nueva', null, 0]]).length, notice(), show([['diez', 100, 40], ['baja', 97, 30]]).length, notice()]);
    assert.strictEqual(r[0], 0);
    assert.match(r[1], /^1 tienda no aparece porque no tiene calificación/);
    assert.deepStrictEqual(r.slice(2), [1, null]);
  });

  test('ningún lugar muestra un porcentaje que no se leyó', async () => {
    const r = await run(async () => {
      const text = (sel) => [...document.querySelectorAll(sel)].map(x => x.textContent.replace(/\s+/g, ' ').trim()).join(' | ');
      const look = (rating, count) => {
        show([['tienda', rating, count]], { minRating: '0' });
        openQuickInspector('tienda', 1, 'tienda1');
        const out = { card: text('#results-grid .shop-meta'), smart: text('#smart-purchase-card .shop-meta'), tab: text('[data-sort-tab="rating-desc"] strong'), detail: text('#inspector-seller-meta') };
        document.querySelector('#quick-inspector-modal .modal-close, #quick-inspector-modal [data-close], #close-quick-inspector')?.click();
        return { ...out, csv: offerExportRows().rows[0][2] };
      };
      const out = { unread: look(null, null), none: look(null, 0), pct: look(97.1, null), full: look(99.6, 120) };
      I18n.setLanguage('en');
      const en = { unread: look(null, null), none: look(null, 0), notice: (show([['nueva', null, 0]]), notice()) };
      I18n.setLanguage('es');
      return { ...out, en };
    });
    for (const k of ['card', 'smart', 'tab', 'detail']) {
      assert.match(r.unread[k], /Calificación sin dato/i, k);
      assert.match(r.none[k], /Sin calificaciones/i, k);
      assert.match(r.pct[k], /97\.1%/, k);
      assert.match(r.full[k], /99\.6%/, k);
      assert.match(r.en.unread[k], /No rating data/i, k);
      assert.match(r.en.none[k], /No ratings yet/i, k);
    }
    assert.deepStrictEqual([r.unread.csv, r.none.csv, r.pct.csv, r.full.csv], ['', 'Sin calificaciones', '97.1%', '99.6%']);
    assert.match(r.en.notice, /^1 shop isn't shown because it has no rating or we couldn't read it\. Show shops with any rating$/);
    assert.doesNotMatch(JSON.stringify([r.unread, r.none, r.en]), /null|undefined|NaN|\d%/);
    assert.deepStrictEqual(ctx.errors, []);
  });
});
