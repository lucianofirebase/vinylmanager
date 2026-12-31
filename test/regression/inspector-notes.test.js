/**
 * Notas del vendedor en el detalle: la app no las lee, así que no puede decir que no hay. Lo dice y manda a verlas a la
 * oferta en Discogs.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('notas del vendedor en el detalle', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      window.getReleaseDetails = async () => ({ videos: [], tracklist: [] });
      window.showInspectorSalesHistory = () => {};
      state.wants = [{ id: 1, title: 'Uno', artist: 'A' }];
      window.notes = (extra) => {
        state.allListings = [{ releaseId: 1, sellerName: 'una', shipsFrom: 'Germany', currency: 'USD', priceVal: 10, shippingVal: 5, mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 10, thresholds: {}, ...extra }];
        groupListingsBySeller();
        openQuickInspector('una', '1', extra.listingId || null);
        const box = document.getElementById('inspector-comments-box');
        const link = box.querySelector('a');
        const out = { text: box.textContent.replace(/\s+/g, ' ').trim(), href: link && link.href, blank: link && link.target, markup: Boolean(box.querySelector('b')) };
        closeQuickInspector();
        return out;
      };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });
  const notes = (extra) => ctx.page.evaluate((extra) => notes(extra), extra);

  test('dice que no las leímos y lleva a esa oferta', async () => {
    assert.deepStrictEqual(await notes({ listingId: '11' }), {
      text: 'No leímos las notas del vendedor. Miralas en Discogs antes de comprar.', href: 'https://www.discogs.com/sell/item/11', blank: '_blank', markup: false });
  });

  test('sin el número de la oferta, lleva al disco; un enlace raro no se usa', async () => {
    assert.strictEqual((await notes({})).href, 'https://www.discogs.com/release/1');
    assert.match((await notes({ listingId: '11', listingUrl: 'javascript:alert(1)' })).href, /^https:\/\/www\.discogs\.com\//);
  });

  test('si algún día vienen leídas, se muestran tal cual', async () => {
    const r = await notes({ listingId: '11', comments: 'Tapa <b>con marcas</b>' });
    assert.deepStrictEqual(r, { text: '“Tapa <b>con marcas</b>”', href: null, blank: null, markup: false });
  });

  test('en inglés también', async () => {
    const en = await ctx.page.evaluate(() => { I18n.setLanguage('en'); const { text } = notes({ listingId: '11' }); I18n.setLanguage('es'); return text; });
    assert.strictEqual(en, "We didn't read the seller's notes. Check them on Discogs before you buy.");
    assert.deepStrictEqual(ctx.errors, []);
  });
});
