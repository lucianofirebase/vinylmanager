/**
 * El detalle de un disco que nadie vende mostraba "VG+", "100% positivo", una tienda llamada "Tienda" y el precio
 * del último disco mirado. Solo se muestra lo que se leyó de Discogs.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('detalle de un disco sin copias', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      const L = (over) => ({ releaseId: 1, sellerName: 'cara', shipsFrom: 'Germany', currency: 'USD', priceVal: 90, shippingVal: 5, mediaCondition: 'Mint (M)', sleeveCondition: 'Generic', rating: 97, ratingCount: 10, thresholds: {}, listingId: '11', ...over });
      window.sample = [L(), L({ sellerName: 'barata', priceVal: 20, listingId: '12', mediaCondition: 'Good (G)', sleeveCondition: '', rating: null, ratingCount: 0 })];
      state.wants = [{ id: 1, title: 'Con copias', artist: 'A' }, { id: 2, title: 'Sin copias', artist: 'B' }];
      window.look = (listings, ...args) => {
        state.allListings = listings; groupListingsBySeller(); openQuickInspector(...args);
        return { copy: !document.getElementById('inspector-copy').hidden, sellers: !document.getElementById('inspector-sellers').hidden,
          text: document.querySelector('#quick-inspector-modal .modal-content').innerText, price: document.getElementById('inspector-item-price').textContent,
          link: document.getElementById('inspector-no-copy-link').href };
      };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('después de ver otro disco no queda ningún dato de copia, tienda ni precio', async () => {
    const r = await ctx.page.evaluate(() => { look(sample, 'cara', 1, '11'); return look(sample, null, 2); });
    assert.deepStrictEqual([r.copy, r.sellers], [false, false]);
    assert.match(r.text, /no encontró copias/);
    assert.doesNotMatch(r.text, /VG\+|calificaci|Tienda|Marketplace|Verificado/);
    assert.match(r.link, /discogs\.com\/.*2/);
  });

  test('sin haber analizado, lo dice en vez de afirmar que nadie lo vende', async () => {
    const r = await ctx.page.evaluate(() => look([], null, 1));
    assert.strictEqual(r.copy, false);
    assert.match(r.text, /Todavía no analizaste/);
  });

  test('desde la lista de deseos muestra la copia más barata, y lo que la tienda no informó se dice', async () => {
    const r = await ctx.page.evaluate(() => look(sample, null, 1));
    assert.strictEqual(r.copy, true);
    assert.match(r.text, /barata/);
    assert.match(r.text, /Sin calificaciones/);
    assert.match(r.text, /no pudimos leer el estado de la funda/);
    assert.strictEqual(r.price, await ctx.page.evaluate(() => formatPrice(20, 'USD')));
  });

  test('la copia tocada es la que se muestra, con su tienda', async () => {
    const r = await ctx.page.evaluate(() => look(sample, 'cara', 1, '11'));
    assert.match(r.text, /cara, Alemania\. 97% de 10 calificaciones/);
    assert.strictEqual(r.price, await ctx.page.evaluate(() => formatPrice(90, 'USD')));
  });
});
