/**
 * Pantalla de tiendas del rediseño: "Tu compra" (sumar y sacar tiendas, total con envío, presupuesto), pestañas de
 * orden y ubicación de los filtros y de la compra según el ancho.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('tu compra y pestañas de orden', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.setViewportSize({ width: 1440, height: 900 });
    await ctx.page.evaluate(() => {
      const L = (releaseId, sellerName, priceVal, rating) => ({ releaseId, sellerName, shipsFrom: 'Germany', currency: 'USD', priceVal, shippingVal: 10,
        mediaCondition: 'Near Mint (NM or M-)', sleeveCondition: 'Mint (M)', rating, ratingCount: 500, thresholds: {}, listingId: sellerName + releaseId });
      setDisplayCurrencyForTest();
      function setDisplayCurrencyForTest() { const el = document.getElementById('display-currency'); el.value = 'USD'; el.dispatchEvent(new Event('change', { bubbles: true })); }
      state.wants = [1, 2, 3, 4, 5].map(id => ({ id, title: 'Disco ' + id, artist: 'A', isPriority: id === 1 }));
      state.allListings = [L(1, 'grande', 40, 99.1), L(2, 'grande', 40, 99.1), L(3, 'grande', 40, 99.1), L(3, 'barata & co', 5, 99.9), L(4, 'barata & co', 5, 99.9)];
      filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = false;
      groupListingsBySeller();
      navigateToView('results-sellers', false);
      renderResults();
      flushSellerCards();
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  const read = () => ctx.page.evaluate(() => {
    const text = (s) => [...document.querySelectorAll(s)].map(e => e.textContent.replace(/\s+/g, ' ').trim());
    return { lines: text('#purchase-panel .buy-line__who > span:first-of-type'), total: text('#purchase-panel .buy-total strong')[0], left: text('#purchase-panel .buy-total__left')[0],
      have: text('#purchase-panel .wants-bar__label')[0], picked: document.querySelectorAll('.seller-card.is-picked').length, all: text('#purchase-panel [data-buy-all]')[0], notes: text('#purchase-panel .buy-line__note') };
  });
  const pick = (name) => ctx.page.evaluate(n => document.querySelector(`[data-pick-shop="${CSS.escape(n)}"]`).click(), name);

  test('sumar dos tiendas no repite discos y el total es discos + envío de cada una', async () => {
    assert.strictEqual((await read()).total, undefined);
    await pick('grande');
    await pick('barata & co');
    const r = await read();
    const expected = await ctx.page.evaluate(() => {
      const [g, b] = ['grande', 'barata & co'].map(n => state.groupedSellers.find(s => s.name === n));
      const only4 = b.listings.filter(l => l.releaseId === 4);
      return CurrencyService.formatEstimate(120 + calculateSellerShipping(g, g.listings) + 5 + calculateSellerShipping(b, only4), 'USD');
    });
    assert.strictEqual(r.total, expected.replace('\u00a0', ' '));
    assert.match(r.lines[0], /^3 discos/);
    assert.match(r.lines[1], /^1 disco,/);
    assert.strictEqual(r.have, '4 de tus 5 discos, 1 favorito');
    assert.strictEqual(r.picked, 2);
    assert.strictEqual(r.all, 'Llevar los 4 discos al carrito', 'un solo botón principal');
  });

  test('las cifras del total giran, pero el texto es el valor nuevo desde el principio', async () => {
    const r = await ctx.page.evaluate(async () => {
      const el = document.createElement('strong');
      el.textContent = '$303.31';
      document.body.append(el);
      MotionPolish.rollNumber(el, '$257.31');
      const out = { during: el.textContent, reels: el.querySelectorAll('.odo').length };
      for (let i = 0; i < 100 && el.querySelector('.odo'); i++) await new Promise(res => setTimeout(res, 50));
      Object.assign(out, { after: el.innerHTML });
      el.remove();
      return out;
    });
    assert.deepStrictEqual(r, { during: '$303.31', reels: 3, after: '$303.31' });
  });

  // Sin redibujar nada más: solo se cambia el presupuesto.
  test('con presupuesto dice cuánto sobra o por cuánto te pasás, y cambia al escribirlo o borrarlo', async () => {
    const type = async (v) => { await ctx.page.fill('#budget-amount', v); await ctx.page.waitForTimeout(500); };
    await type('1000');
    assert.match((await read()).left || '', /^Te sobran/);
    await type('50');
    assert.match((await read()).left || '', /^Te pasás/);
    await type('');
    assert.strictEqual((await read()).left, undefined);
    await ctx.page.fill('#budget-amount', '2000');
    await ctx.page.press('#budget-amount', 'Enter');
    assert.match((await read()).left || '', /^Te sobran/, 'con Enter, sin esperar');
    assert.strictEqual(await ctx.page.evaluate(() => document.activeElement.id), 'budget-amount', 'se puede seguir escribiendo');
    await ctx.page.click('[data-budget-clear]');
    assert.strictEqual((await read()).left, undefined, 'con la cruz');
  });

  test('lo elegido sigue al redibujar, se saca de a una y se vacía', async () => {
    await ctx.page.evaluate(() => { renderResults(); flushSellerCards(); });
    assert.strictEqual((await read()).picked, 2);
    await ctx.page.click('[data-buy-out="grande"]');
    const folding = await ctx.page.evaluate(() => ({ n: document.querySelectorAll('.buy-line').length, inert: document.querySelector('.buy-line').inert }));
    assert.deepStrictEqual(folding, { n: 2, inert: true }, 'la fila sacada se pliega y no se puede tocar');
    await ctx.page.waitForTimeout(450);
    let r = await read();
    assert.match(r.lines[0], /^2 discos/, 'al sacar la primera, la segunda aporta también el disco compartido');
    await ctx.page.click('[data-buy-clear]');
    r = await read();
    assert.deepStrictEqual([r.total, r.picked], [undefined, 0]);
  });

  test('un enlace a tu carrito siempre a la vista, con tiendas elegidas o sin ninguna', async () => {
    const look = () => ctx.page.evaluate(() => {
      const links = [...document.querySelectorAll('#purchase-panel a[href]')].filter(a => /carrito|cart/i.test(a.textContent)), a = links[0], box = a?.getBoundingClientRect(), title = document.querySelector('.buy-title').getBoundingClientRect();
      return a && { n: links.length, text: a.textContent.trim(), href: a.href, seen: box.height > 0 && box.bottom > title.top && box.top < title.bottom, fits: box.right <= document.querySelector('#purchase-panel').getBoundingClientRect().right };
    });
    const want = { n: 1, text: 'Ver mi carrito', href: 'https://www.discogs.com/sell/cart/', seen: true, fits: true };
    assert.deepStrictEqual(await look(), want, 'sin nada elegido');
    await pick('grande');
    assert.deepStrictEqual(await look(), want, 'con una tienda, en el mismo lugar');
    // Un clic va a la pestaña del carrito si ya está abierta; con Ctrl, la abre el navegador como cualquier enlace.
    const r = await ctx.page.evaluate(async () => {
      const real = { ...chrome.tabs }; let opened = 0; Object.assign(chrome.tabs, { query: async () => [], create: () => { opened++; } });
      const click = async (over) => { const e = new MouseEvent('click', { bubbles: true, cancelable: true, ...over }); let stopped; const see = (x) => { stopped = x.defaultPrevented; x.preventDefault(); };
        window.addEventListener('click', see, { once: true }); document.querySelector('#purchase-panel a[href]').dispatchEvent(e); await new Promise(res => setTimeout(res, 20)); return [stopped, opened]; };
      const out = [await click(), await click({ ctrlKey: true })]; Object.assign(chrome.tabs, real);
      I18n.setLanguage('en'); out.push(document.querySelector('#purchase-panel a[href]').textContent.trim()); I18n.setLanguage('es'); return out;
    });
    assert.deepStrictEqual(r, [[true, 1], [false, 1], 'See my cart'], 'una sola pestaña');
    await ctx.page.click('[data-buy-clear]');
  });

  test('las pestañas de orden cambian #sort-by y el listado', async () => {
    const order = () => ctx.page.evaluate(() => ({ sort: sortBy.value, first: document.querySelector('.seller-card .shop-name').textContent.trim(), pressed: document.querySelector('.sort-tab[aria-pressed="true"]').dataset.sortTab }));
    assert.deepStrictEqual(await order(), { sort: 'matches-desc', first: 'grande', pressed: 'matches-desc' });
    await ctx.page.click('[data-sort-tab="price-asc"]');
    assert.deepStrictEqual(await order(), { sort: 'price-asc', first: 'barata & co', pressed: 'price-asc' });
    await ctx.page.click('[data-sort-tab="matches-desc"]');
  });

  test('ancha: filtros a la izquierda, compra a la derecha; angosta: una columna sin desborde', async () => {
    const at = async (width) => {
      await ctx.page.setViewportSize({ width, height: 900 });
      return ctx.page.evaluate(() => {
        const box = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: Math.round(r.left), right: Math.round(r.right), y: Math.round(r.top) }; };
        return { f: box('#filter-toolbar'), list: box('.shop-list'), buy: box('.buy-col'), over: document.documentElement.scrollWidth - innerWidth };
      });
    };
    const wide = await at(1440);
    assert.ok(wide.f.right <= wide.list.x && wide.list.right <= wide.buy.x, JSON.stringify(wide));
    for (const w of [390, 768, 1100]) {
      const r = await at(w);
      assert.ok(r.over <= 0, `${w}: desborda ${r.over}`);
      assert.ok(r.list.y - r.buy.y < 90, `${w}: la compra va plegada en un renglón y el listado queda arriba (${r.list.y - r.buy.y})`);
    }
    await ctx.page.click('#buy-toggle');
    assert.ok(await ctx.page.isVisible('#budget-planner'), 'se abre con un toque');
    await ctx.page.click('#buy-toggle');
    assert.ok(!await ctx.page.isVisible('#budget-planner'));
  });
});
