/**
 * "Datos provistos por Discogs" al lado de los datos, con link a la página de Discogs de esos datos: lo piden los términos de
 * la API. Va en cada tienda abierta, en el detalle de un disco, en Estadísticas y en la lista de deseos; en los dos idiomas, en
 * pantalla ancha y de celular. No va donde no hay datos de Discogs a la vista.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard, ORIGIN } = require('../helpers/load-dashboard');
const { prepare } = require('../helpers/app-screens');

const TEXT = { es: 'Datos provistos por Discogs', en: 'Data provided by Discogs' };
const USER = 'Coleccionista & Cía';
const WANTLIST = 'https://www.discogs.com/wantlist?user=Coleccionista%20%26%20C%C3%ADa';
const shopPage = (name) => `https://www.discogs.com/seller/${encodeURIComponent(name)}/mywants`;

// Los avisos a la vista dentro de `root`: a dónde van, cómo se leen y, llevándolos a la vista, si algo los tapa.
const READ = ([root, text]) => [...document.querySelectorAll(root + ' a')]
  .filter(a => a.textContent.trim() === text && a.checkVisibility({ visibilityProperty: true }))
  .map(a => {
    a.scrollIntoView({ block: 'center', behavior: 'instant' });
    const range = document.createRange(); range.selectNodeContents(a);
    const points = [...range.getClientRects()].flatMap(r => [[r.left + 1, r.top + 1], [r.right - 1, r.bottom - 1]]);
    return {
      href: a.getAttribute('href'), target: a.target, rel: a.rel.split(' ').sort().join(' '), size: parseFloat(getComputedStyle(a).fontSize),
      onTop: points.length > 0 && points.every(([x, y]) => a.contains(document.elementFromPoint(x, y))),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });

describe('de dónde salen los datos', () => {
  let ctx, lang;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  const open = async (l, width) => {
    lang = l;
    await ctx.page.setViewportSize({ width, height: 844 });
    await ctx.page.evaluate((l) => localStorage.setItem('ui_lang', l), l);
    await ctx.page.goto(`${ORIGIN}/dashboard.html`);
    await prepare(ctx.page);
    await ctx.page.evaluate((user) => { state.username = user; }, USER);
  };
  const credits = (root) => ctx.page.evaluate(READ, [root, TEXT[lang]]);
  const check = async (root, pages) => {
    const found = await credits(root);
    assert.deepStrictEqual(found.map(c => c.href), pages, `avisos en ${root}`);
    for (const c of found) {
      assert.deepStrictEqual([c.target, c.rel], ['_blank', 'noopener noreferrer'], 'se abre aparte y sin nofollow');
      assert.ok(c.size >= 14, `letra de ${c.size} px`);
      assert.ok(c.onTop, `algo tapa el aviso de ${root}`);
      assert.strictEqual(c.overflow, 0, 'la página no se corre hacia el costado');
    }
  };

  for (const l of ['es', 'en']) for (const width of [1280, 390]) {
    test(`tiendas · ${l} · ${width} px`, async () => {
      await open(l, width);
      // Con una tienda elegida está a la vista la barra fija con el total de la compra (en pantalla angosta).
      const names = await ctx.page.evaluate(() => { showShops(); togglePurchaseShop(state.groupedSellers[0].name); return state.groupedSellers.map(s => s.name); });
      await check('#results-grid', []);
      await ctx.page.evaluate((two) => two.forEach(n => expandSellerCard(n)), names.slice(0, 2));
      await check('#results-grid', names.slice(0, 2).map(shopPage));
      for (const name of names.slice(0, 2)) await check(`[id="seller-card-${name}"]`, [shopPage(name)]);
    });

    test(`detalle de un disco · ${l} · ${width} px`, async () => {
      await open(l, width);
      await ctx.page.evaluate(() => { showShops(); openQuickInspector(state.groupedSellers[0].name, 1); });
      await check('#quick-inspector-modal', ['https://www.discogs.com/release/1']);
      await ctx.page.evaluate(() => openQuickInspector(state.groupedSellers[0].name, 2));
      await check('#quick-inspector-modal', ['https://www.discogs.com/release/2']);
      await ctx.page.evaluate(() => openQuickInspector(null, 16)); // nadie lo vende
      await check('#quick-inspector-modal', ['https://www.discogs.com/release/16']);
    });

    test(`estadísticas y lista de deseos · ${l} · ${width} px`, async () => {
      await open(l, width);
      await ctx.page.evaluate(() => { showShops(); switchTab('stats'); });
      await check('#stats-view', [WANTLIST]);
      await ctx.page.evaluate(() => showWantlistManager(false));
      await check('#wantlist-manager', [WANTLIST]);
    });
  }

  test('sin saber el usuario, va a la lista de deseos de quien esté conectado en discogs.com', async () => {
    await open('es', 1280);
    await ctx.page.evaluate(() => { state.username = ''; localStorage.removeItem('discogs_username'); showShops(); switchTab('stats'); });
    await check('#stats-view', ['https://www.discogs.com/wantlist']);
    await ctx.page.evaluate(() => showWantlistManager(false));
    await check('#wantlist-manager', ['https://www.discogs.com/wantlist']);
  });

  test('sin datos de Discogs a la vista no aparece', async () => {
    await open('es', 1280);
    const search = (q) => ctx.page.evaluate((q) => { wantsSearchInput.value = q; renderWantsListInManager(true); }, q);
    await ctx.page.evaluate(() => showWantlistManager(false));
    await search('nada que se llame así');
    await check('#wantlist-manager', []);
    await search('');
    await check('#wantlist-manager', [WANTLIST]);
    await ctx.page.evaluate(() => { state.wants = []; state.allListings = []; state.groupedSellers = []; showWantlistManager(false); });
    await check('#wantlist-manager', []);
    await ctx.page.evaluate(() => switchTab('stats'));
    await check('#stats-view', []);
  });

  test('al cambiar de idioma cambia sin recargar', async () => {
    await open('es', 1280);
    await ctx.page.evaluate(() => { showShops(); expandSellerCard(state.groupedSellers[0].name); });
    const change = (l) => { lang = l; return ctx.page.evaluate((l) => I18n.setLanguage(l), l); };
    await change('en');
    assert.strictEqual((await credits('#results-grid')).length, 1);
    await ctx.page.evaluate(() => switchTab('stats'));
    await change('es');
    assert.strictEqual((await credits('#stats-view')).length, 1);
    await ctx.page.evaluate(() => showWantlistManager(false));
    await change('en');
    assert.strictEqual((await credits('#wantlist-manager')).length, 1);
  });

  test('se abre en otra pestaña y la tienda sigue abierta', async () => {
    await open('es', 390);
    const name = await ctx.page.evaluate(() => {
      window.opened = []; chrome.tabs.create = (o) => { window.opened.push(o.url); };
      showShops(); expandSellerCard(state.groupedSellers[0].name);
      return state.groupedSellers[0].name;
    });
    await ctx.page.click(`#results-grid a:text-is("${TEXT.es}"):visible`, { timeout: 5000 });
    assert.deepStrictEqual(await ctx.page.evaluate(() => window.opened), [shopPage(name)]);
    assert.strictEqual((await credits('#results-grid')).length, 1);
    assert.strictEqual(new URL(ctx.page.url()).pathname, '/dashboard.html');
  });

  test('un nombre de tienda con comillas y < > no se sale del link', async () => {
    await open('es', 1280);
    const bad = `Tienda "x"> <img src=x data-pwn="1"> 'y'`;
    const r = await ctx.page.evaluate(([bad, text]) => {
      showShops();
      state.allListings.forEach(l => { if (l.sellerName === 'Surco Lento') l.sellerName = bad; });
      groupListingsBySeller(); renderResults(); flushSellerCards();
      const found = [...document.getElementById('seller-card-' + bad).querySelectorAll('a')].filter(a => a.textContent.trim() === text);
      const box = document.createElement('div');
      box.innerHTML = dataCreditHTML(`https://www.discogs.com/seller/${bad}`);
      return { links: found.map(a => [a.getAttribute('href'), a.children.length]), loose: [box.children.length, box.querySelectorAll('[data-pwn]').length, box.firstElementChild.getAttribute('href')] };
    }, [bad, TEXT.es]);
    assert.deepStrictEqual(r.links, [[shopPage(bad), 0]]);
    assert.deepStrictEqual(r.loose, [1, 0, `https://www.discogs.com/seller/${bad}`]);
  });
});
