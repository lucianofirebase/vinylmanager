/**
 * Lo que dice la pestaña de orden, la tarjeta, "Tu compra" y el carrito tiene que ser lo mismo: con filtros, con discos
 * desmarcados y con copias del mismo disco en distinto estado.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('los precios coinciden en toda la pantalla', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.setViewportSize({ width: 1440, height: 900 });
    await ctx.page.evaluate(() => {
      const L = (releaseId, sellerName, priceVal, mediaCondition, n = '') => ({ releaseId, sellerName, shipsFrom: 'Germany', currency: 'USD', priceVal, shippingVal: 10,
        mediaCondition, sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 500, thresholds: {}, listingId: `${sellerName.length}${releaseId}${n}` });
      const el = document.getElementById('display-currency'); el.value = 'USD'; el.dispatchEvent(new Event('change', { bubbles: true }));
      const M = 'Mint (M)', NM = 'Near Mint (NM or M-)', G = 'Good (G)', VGP = 'Very Good Plus (VG+)';
      state.wants = [1, 2, 3, 4, 5].map(id => ({ id, title: 'Disco ' + id, artist: id === 5 ? 'Único' : 'Banda' }));
      state.allListings = [
        // "mixta" vende dos discos caros en mal estado y, del disco 1, una copia barata en mal estado y otra en Mint.
        L(1, 'mixta', 5, G, '9'), L(1, 'mixta', 20, M), L(2, 'mixta', 22, NM), L(3, 'mixta', 300, G), L(4, 'mixta', 300, G),
        L(1, 'pareja!', 40, M), L(2, 'pareja!', 40, VGP), L(3, 'pareja!', 40, M),
        L(5, 'sola', 30, M)];
      filterMinMatches.value = '2'; filterRating.value = '0'; filterMinCondition.value = 'VG+'; filterHasShipping.checked = false;
      groupListingsBySeller(); navigateToView('results-sellers', false); renderResults(); flushSellerCards();
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  const tabs = () => ctx.page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-sort-tab]')].map(b => [b.dataset.sortTab, b.querySelector('strong').textContent])));
  const card = (name) => ctx.page.evaluate(n => { const c = document.getElementById('seller-card-' + n); return { total: c.querySelector('.shop-cost strong').textContent.replace('≈ ', ''), each: c.querySelector('.shop-cost span').textContent }; }, name);
  const setCond = (v) => ctx.page.evaluate(x => { filterMinCondition.value = x; filterMinCondition.dispatchEvent(new Event('change', { bubbles: true })); flushSellerCards(); }, v);

  test('las pestañas dicen el precio de la tarjeta aunque el filtro deje copias afuera', async () => {
    const t = await tabs();
    assert.strictEqual(t['matches-desc'], `3 por ${(await card('pareja!')).total}`);
    // Sumando los discos de 300 en mal estado, "mixta" parecía la más cara por disco.
    assert.strictEqual(t['price-asc'].replace(' cada uno', ''), (await card('mixta')).each.replace(' por disco', ''));
  });

  test('"Al carrito" lleva la copia que se muestra, no otra más barata que no cumple el estado', async () => {
    const asked = await ctx.page.evaluate(async () => {
      const asked = [];
      window.fetchThroughTab = async (u) => { const m = String(u).match(/[?&]add=(\d+)/); if (m) asked.push(m[1]); return `<a href="/sell/cart/?remove=${m ? m[1] : 0}">x</a>`; };
      const btn = document.querySelector('#seller-card-mixta [data-action="add-to-cart"]');
      await addSellerToCart(btn);
      localStorage.removeItem(DiscogsCart.CART_MEMORY_KEY);
      document.querySelectorAll('.cart-panel').forEach(p => p.remove());
      refreshCartButtons();
      return asked;
    });
    assert.deepStrictEqual(asked.sort(), ['51', '52']);
  });

  test('desmarcar un disco lo saca del total, de la pestaña, de "Tu compra" y del carrito; marcarlo lo devuelve', async () => {
    const read = () => ctx.page.evaluate(() => ({
      total: document.querySelector('#seller-card-pareja\\! .shop-cost strong').textContent.replace('≈ ', ''),
      cart: document.querySelector('#seller-card-pareja\\! [data-action="add-to-cart"]').dataset.cartReleases,
      buy: document.querySelector('#purchase-panel .buy-total strong').textContent.replace('≈ ', ''),
      tab: document.querySelector('[data-sort-tab="matches-desc"] strong').textContent,
      note: document.querySelector('#seller-card-pareja\\! .shop-excluded')?.textContent || '',
      checked: document.activeElement.dataset.includeRecord
    }));
    await ctx.page.evaluate(() => { expandSellerCard('pareja!'); togglePurchaseShop('pareja!'); });
    const before = await read();
    const box = ctx.page.locator('#seller-card-pareja\\! [data-include-record="2"]');
    await box.click();
    const out = await read();
    const expected = await ctx.page.evaluate(() => { const s = state.groupedSellers.find(x => x.name === 'pareja!'); const l = s.displayListings.filter(x => x.releaseId !== 2); return formatPrice(80 + calculateSellerShipping(s, l), 'USD'); });
    assert.deepStrictEqual([out.total, out.buy, out.cart, out.note], [expected, expected, '1,3', '1 disco sin marcar']);
    assert.match(out.tab, /^2 por /);
    assert.strictEqual(out.checked, '2', 'el foco sigue en la casilla');
    await ctx.page.evaluate(() => { renderResults(); flushSellerCards(); });
    assert.strictEqual(await box.isChecked(), false, 'sigue desmarcado al redibujar');
    await box.click();
    assert.deepStrictEqual({ ...(await read()), checked: null }, { ...before, checked: null });
  });

  test('sin ningún disco marcado, la tienda no pasa a ser "la más barata"', async () => {
    await ctx.page.evaluate(() => { document.querySelectorAll('#seller-card-mixta [data-include-record]').forEach(b => b.click()); });
    assert.strictEqual((await tabs())['price-asc'].replace(' cada uno', ''), (await card('pareja!')).each.replace(' por disco', ''));
    await ctx.page.evaluate(() => { document.querySelectorAll('#seller-card-mixta [data-include-record]').forEach(b => b.click()); });
  });

  test('los filtros no cambian "Tu compra" sin aviso', async () => {
    const read = () => ctx.page.evaluate(() => ({ line: document.querySelector('.buy-line__who > span')?.textContent.match(/^\d+/)?.[0], note: document.querySelector('.buy-line__note')?.textContent.trim() || '', total: document.querySelector('.buy-total strong')?.textContent }));
    const start = await read();
    await setCond('M');
    const strict = await read();
    assert.deepStrictEqual([strict.line, strict.total], ['3', start.total]);
    assert.strictEqual(strict.note, '1 no pasa tus filtros. Usar estos filtros');
    await ctx.page.click('[data-buy-refilter]');
    assert.deepStrictEqual([(await read()).line, (await read()).note], ['2', '']);
    await setCond('VG+');
    assert.match((await read()).note, /^Con tus filtros hay 1 más/);
    await ctx.page.click('[data-buy-refilter]');
    await ctx.page.evaluate(() => { filterMinMatches.value = '3'; togglePurchaseShop('mixta'); filterMinMatches.dispatchEvent(new Event('change', { bubbles: true })); });
    assert.match(await ctx.page.textContent('#purchase-panel'), /mixta[\s\S]*Esta tienda no pasa tus filtros/, 'la tienda que queda afuera no desaparece');
    await ctx.page.evaluate(() => { filterMinMatches.value = '2'; filterMinMatches.dispatchEvent(new Event('change', { bubbles: true })); flushSellerCards(); });
  });

  test('"Llevar todo" agrega los discos de todas las tiendas elegidas', async () => {
    const r = await ctx.page.evaluate(async () => {
      const asked = [];
      window.fetchThroughTab = async (u) => { const m = String(u).match(/[?&]add=(\d+)/); if (m) asked.push(m[1]); return '<html>' + ' '.repeat(2500) + asked.map(id => `<a href="/sell/cart/?remove=${id}">x</a>`).join('') + '</html>'; };
      togglePurchaseShop('pareja!'); togglePurchaseShop('pareja!'); // primero "mixta" (discos 1 y 2); "pareja!" suma el 3
      const lines = document.querySelectorAll('.buy-line').length;
      await addPurchaseToCart();
      const toast = [...document.querySelectorAll('.toast-item')].pop().textContent.trim();
      const button = document.querySelector('.buy-all');
      const out = { lines, asked: asked.length, toast, text: button.textContent, opensCart: button.matches('[data-open-cart]:not(:disabled)') };
      localStorage.removeItem(DiscogsCart.CART_MEMORY_KEY);
      return out;
    });
    assert.deepStrictEqual(r, { lines: 2, asked: 3, toast: '3 discos quedaron en tu carrito de Discogs.', text: 'Ya en el carrito', opensCart: true });
  });

  test('buscar un disco avisa cuántas tiendas esconde "Lote", y las muestra', async () => {
    const search = (q) => ctx.page.evaluate(v => { filterSearchRelease.value = v; renderResults(); }, q);
    await search('único');
    assert.match(await ctx.page.textContent('#lot-notice'), /^1 tienda más lo tiene, pero con menos de 2 discos/);
    assert.ok(await ctx.page.isVisible('#lot-notice'), 'también cuando no queda ninguna');
    await ctx.page.click('[data-show-lot]');
    assert.ok(await ctx.page.isVisible('#seller-card-sola'));
    assert.strictEqual(await ctx.page.textContent('#ticker-matches-count'), '1', 'solo las ofertas de lo buscado');
    assert.ok(!await ctx.page.isVisible('#lot-notice'));
    await search('');
  });

  test('un monto que no es un número se avisa y no se adivina', async () => {
    for (const bad of ['-500', '1e9', 'abc']) {
      await ctx.page.fill('#budget-amount', bad);
      await ctx.page.press('#budget-amount', 'Enter');
      assert.match(await ctx.page.textContent('.budget-results'), /en números/, bad);
      assert.strictEqual(await ctx.page.inputValue('#budget-amount'), bad);
    }
    await ctx.page.click('[data-budget-clear]');
  });

  test('cada pestaña muestra sus filtros; los países van en español; exportar trae marcadas las ofertas', async () => {
    const chips = () => ctx.page.evaluate(() => [...document.querySelectorAll('#filter-toolbar .hdr-chip')].filter(c => c.offsetParent).map(c => c.htmlFor || c.id || 'toggle'));
    assert.ok((await chips()).length > 5);
    await ctx.page.click('#tab-btn-stats');
    assert.deepStrictEqual(await chips(), ['filter-min-condition']);
    await ctx.page.click('#tab-btn-local');
    assert.deepStrictEqual(await chips(), []);
    await ctx.page.click('#tab-btn-sellers');
    assert.match(await ctx.page.textContent('#seller-card-mixta .shop-meta'), /^\s*Alemania/);
    await ctx.page.click('#btn-export-results-csv');
    assert.strictEqual(await ctx.page.evaluate(() => document.querySelector('input[name="export-scope"]:checked').value), 'offers');
  });
});
