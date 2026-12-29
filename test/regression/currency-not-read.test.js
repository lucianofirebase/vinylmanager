/**
 * Moneda de cada oferta. Si no se reconocía, la app suponía dólares; y un precio de menos de 100 yenes pasaba a dólares y
 * arrastraba a toda la tienda: ¥90 más ¥3.000 daban US$3.090. Ahora sin moneda reconocida es como sin precio, y los yenes
 * siguen siendo yenes. Datos simulados.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const row = (id, price) => `<tr class="shortcut_navigable" data-seller-id="51">
  <td class="item_description"><a href="/sell/item/${id}">Disco</a><p class="item_condition">Media: Near Mint (NM or M-) Sleeve: Very Good Plus (VG+)</p></td>
  <td class="seller_info"><ul><li><a href="/seller/tienda/profile">tienda</a></li><li>99.6%, 120 ratings</li><li>Ships From:Japan</li></ul></td>
  <td><span class="price">${price}</span><span class="item_shipping">+ shipping</span></td></tr>`;

describe('moneda de las ofertas', () => {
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
        return state.groupedSellers.map(s => ({ currency: s.currency, subtotal: s.subtotal, records: s.listings.length }));
      };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  const page = (prices) => `<html><body><table>${prices.map((p, i) => row(900 + i, p)).join('')}</table></body></html>`;

  test('sin una moneda reconocida no se supone dólares', async () => {
    const cases = { '20.00': null, 'HK$20.00': null, 'AR$20.00': null, 'kr20.00': null,
      '$20.00': 'USD', 'US$20.00': 'USD', '$1,017.19': 'USD', 'A$20.00': 'AUD', 'AU$20.00': 'AUD', 'CA$20.00': 'CAD', 'NZ$20.00': 'NZD', 'R$20.00': 'BRL', 'MX$20.00': 'MXN', 'SEK20.00': 'SEK', '£20.00': 'GBP', '€20.00': 'EUR', '¥90': 'JPY' };
    const got = await ctx.page.evaluate(html => read(html).map(l => l.currency), page(Object.keys(cases)));
    assert.deepStrictEqual(Object.fromEntries(Object.keys(cases).map((k, i) => [k, got[i]])), cases);
  });

  test('una oferta sin moneda reconocida no entra en las tiendas, y su disco queda sin verificar', async () => {
    const r = await ctx.page.evaluate(html => {
      const list = shops(read(html));
      const c = classifyWantlistAvailability(state.wants, state.allListings, 'Uruguay');
      return { list, kept: state.allListings.length, pending: c.wantsUnverified.map(w => w.id) };
    }, page(['20.00', '$15.00']));
    assert.deepStrictEqual(r, { list: [{ currency: 'USD', subtotal: 15, records: 1 }], kept: 2, pending: [1] });
  });

  test('un disco de menos de 100 yenes sigue en yenes, con toda su tienda', async () => {
    assert.deepStrictEqual(await ctx.page.evaluate(html => shops(read(html)), page(['¥90', '¥3,000'])), [{ currency: 'JPY', subtotal: 3090, records: 2 }]);
  });

  test('en Estadísticas, ¥90 vale menos de un dólar', async () => {
    const total = await ctx.page.evaluate(html => {
      shops(read(html));
      const compute = WantlistStats.compute;
      let price = null;
      WantlistStats.compute = (input) => { const s = compute(input); price = s.price; return s; };
      calculateAndRenderStats();
      WantlistStats.compute = compute;
      return price.totalUSD;
    }, page(['¥90']));
    assert.ok(total > 0 && total < 1, 'US$' + total);
    assert.deepStrictEqual(ctx.errors, []);
  });
});
