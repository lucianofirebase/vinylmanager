/**
 * Tiendas con caracteres raros en el nombre (comillas, <, &, #, corchetes, o directamente HTML): se abren, se cierran, se
 * paginan, se filtran y se suman a la compra como cualquier otra. El nombre iba sin escapar en los id de la tarjeta
 * ("details-…" y "rows-…"): se cortaba el atributo, se metía HTML ajeno en la página y la tienda no se podía abrir.
 * Cada vista tiene que quedar con los mismos elementos y atributos que la de una tienda de nombre común.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const ODD = ['Discos "El <Sur>"', "O'Neil & Hijos", 'a"><img src=x onerror=window.__pwned=1>', 'tienda.con:puntos #1 [x]', 'back\\slash `${1}` $&',
  'constructor', 'toString', '__proto__']; // palabras que ya existen en cualquier objeto: rompían toda la lista de tiendas
const SHOPS = [...ODD, 'normal'];

describe('tiendas con caracteres raros en el nombre', () => {
  let ctx, page;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    page = ctx.page;
    await page.evaluate(() => {
      for (const f of ['verifyDisplayedSellersAsp', 'syncCartOnce', 'showToast']) window[f] = () => {};
      window.loadSellerShippingPolicies = async () => {};
      window.getReleaseDetails = async () => null;
      document.getElementById('buyer-country').value = state.buyerCountry = 'Uruguay';
      state.displayCurrency = 'USD'; appStore.setState({ displayCurrency: 'USD' });
      state.wants = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, title: 'Disco ' + (i + 1), artist: 'Artista', isPriority: i === 0 }));
      // Los mismos 12 discos (dos páginas) en cada tienda.
      window.reset = (names) => {
        document.getElementById('results-grid').innerHTML = ''; // lo que esté abierto se recuerda al redibujar
        purchasePicked.clear(); excludedRecords.clear(); state.expandedSellers = new Set(); state.sellerCurrentPages = new Map(); state.sellerSort = new Map();
        filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = false;
        state.allListings = names.flatMap((sellerName, s) => state.wants.map(w => ({ releaseId: w.id, listingId: `${s + 1}${w.id}00`, sellerName, sellerId: s + 1, shipsFrom: 'Germany', currency: 'USD',
          priceVal: 10 + w.id, shippingVal: 8, mediaCondition: w.id > 11 ? 'Very Good (VG)' : 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 99, ratingCount: 50, thresholds: {} })));
        groupListingsBySeller(); navigateToView('results-sellers', false); renderResults(); flushSellerCards();
      };
      window.cards = (name) => [...document.querySelectorAll('.seller-card')].filter(c => c.querySelector('.shop-name').textContent === name);
      // Qué se ve de la tienda: abierta o cerrada, qué filas y en qué página.
      window.look = (name) => {
        const card = cards(name)[0], rows = [...card.querySelectorAll('.seller-listing-row')];
        return { open: card.querySelector('.listings-details').checkVisibility(), arrow: card.querySelector('.btn-collapse').getAttribute('aria-expanded'),
          rows: rows.length, seen: rows.filter(r => r.checkVisibility()).length, page: card.querySelector('.seller-page-current, [aria-current="page"]')?.textContent };
      };
      // Los elementos con los nombres de sus atributos, sin los valores: un nombre raro no puede agregar ni sacar ninguno.
      // Menos style, que las animaciones de entrada ponen y sacan.
      window.bones = (root) => [root, ...root.querySelectorAll('*')].map(e => [e.tagName, ...[...e.attributes].map(a => a.name).filter(n => n !== 'style').sort()].join(' '));
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('una sola tarjeta por tienda, con su nombre exacto y los mismos elementos que cualquiera', async () => {
    const r = await page.evaluate((names) => {
      reset(names);
      return { names: [...document.querySelectorAll('.seller-card .shop-name')].map(e => e.textContent).sort(), total: document.querySelectorAll('.seller-card').length,
        same: names.map(n => String(bones(cards(n)[0])) === String(bones(cards('normal')[0]))) };
    }, SHOPS);
    assert.deepStrictEqual(r, { names: [...SHOPS].sort(), total: SHOPS.length, same: SHOPS.map(() => true) });
  });

  for (const name of SHOPS) {
    test(`se usa como cualquier otra: ${name}`, async () => {
      const r = await page.evaluate((name) => {
        reset([name, 'otra']);
        const out = { closed: look(name) }, click = (sel) => cards(name)[0].querySelector(sel).click();
        click('.shop-name'); out.open = look(name);
        click('.btn-seller-next'); out.next = look(name);
        renderResults(); out.redrawn = look(name);
        filterMinCondition.value = 'NM'; renderResults(); out.filtered = look(name); filterMinCondition.value = 'any';
        reset([name, 'otra']); click('.shop-name');
        click('.btn-sort-col[data-col="price"]'); click('.btn-sort-col[data-col="price"]'); // de mayor a menor
        out.first = cards(name)[0].querySelector('.shop-row__price').textContent;
        const subtotal = () => cards(name)[0].querySelector('.shop-foot > b').textContent;
        out.all = subtotal();
        click('.seller-listing-row input'); out.less = subtotal(); // sin el de $22
        click('.seller-listing-row input'); out.again = subtotal();
        click('[data-pick-shop]');
        out.picked = [...document.querySelectorAll('#purchase-panel .buy-line__name')].map(e => e.textContent);
        out.marked = cards(name)[0].classList.contains('is-picked');
        document.querySelector('#purchase-panel [data-buy-out]').click();
        out.removed = document.querySelectorAll('#purchase-panel .buy-line').length;
        click('.btn-collapse'); out.end = look(name);
        scrollToSellerCard(name); out.sent = look(name).open; // "Ver la tienda", desde la compra y el presupuesto
        return out;
      }, name);
      const open = { open: true, arrow: 'true', rows: 12, seen: 10, page: '1' }, second = { ...open, seen: 2, page: '2' }, closed = { ...open, open: false, arrow: 'false', seen: 0 };
      assert.deepStrictEqual(r, { closed, open, next: second, redrawn: second, filtered: { ...second, rows: 11, seen: 1 }, first: '$22.00', all: '$198.00', less: '$176.00', again: '$198.00',
        picked: [name], marked: true, removed: 0, end: closed, sent: true });
    });
  }

  test('compra, presupuesto, detalle y estadísticas: el nombre exacto y nada de más', async () => {
    const views = (name) => page.evaluate(async (name) => {
      localStorage.setItem(BUDGET_STORAGE_KEY, JSON.stringify({ amount: 500, currency: 'USD' }));
      reset([name]); togglePurchaseShop(name);
      const $ = (sel) => document.querySelector(sel), text = (sel) => $(sel)?.textContent, out = { bones: {}, names: {} };
      const keep = (key, sel, nameSel) => { out.bones[key] = bones($(sel)).join('\n'); out.names[key] = text(`${sel} ${nameSel}`); };
      keep('tarjeta', '.seller-card', '.shop-name');
      keep('compra', '#purchase-panel', '.buy-line__name');
      keep('conviene', '#smart-purchase-card', '.shop-name');
      keep('presupuesto', '#budget-planner', '.budget-store__name strong');
      $('.seller-card .shop-row__title').click();
      await new Promise(r => setTimeout(r, 300));
      keep('quién lo vende', '#inspector-sellers', '[data-inspector-shop]');
      out.names.detalle = text('#inspector-seller-name');
      $('[data-inspector-shop]').click(); // "Ver la tienda"
      out.back = look(name).open && $('#quick-inspector-modal').style.display === 'none';
      switchTab('stats');
      keep('estadísticas', '#stats-view', '[data-kpi="seller"] .st-kpi__note');
      out.names.estadísticas = out.names.estadísticas.includes(name);
      return out;
    }, name);
    const common = await views('normal');
    for (const name of SHOPS) {
      const r = await views(name);
      assert.deepStrictEqual(r.names, { tarjeta: name, compra: name, conviene: name, presupuesto: name, 'quién lo vende': name, detalle: name, estadísticas: true });
      assert.strictEqual(r.back, true, `del detalle se vuelve a ${name}`);
      for (const [view, bones] of Object.entries(r.bones)) assert.strictEqual(bones, common.bones[view], `${view}: ${name}`);
    }
  });

  test('nada de lo que trae el nombre se ejecuta', async () => {
    assert.strictEqual(await page.evaluate(() => window.__pwned), undefined);
    assert.deepStrictEqual(ctx.errors, []);
  });
});
