/**
 * Lista de tiendas: un renglón por tienda (quién es, cuántos discos de tu lista tiene y el total con envío). Lo que se hace
 * con la tienda está al abrirla, con su nombre escrito. Avisa solo lo que cambia la decisión. Datos simulados.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('lista de tiendas', () => {
  let ctx, page;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    page = ctx.page;
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.evaluate(() => {
      window.verifyDisplayedSellersAsp = () => {}; window.realLoadPolicies = window.loadSellerShippingPolicies; window.loadSellerShippingPolicies = async () => {}; window.syncCartOnce = () => {};
      window.showToast = () => {};
      document.getElementById('buyer-country').value = 'Uruguay';
      const L = (over) => ({ sellerName: 'una', shipsFrom: 'Germany', currency: 'USD', priceVal: 30, shippingVal: 12, mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 99.5, ratingCount: 1210, thresholds: {}, ...over });
      window.offers = [L({ releaseId: 1, listingId: '11' }), L({ releaseId: 2, listingId: '21', priceVal: 10 }), L({ releaseId: 3, listingId: '31', priceVal: 20 }),
        L({ sellerName: 'dos', releaseId: 2, listingId: '22', priceVal: 40, shipsFrom: 'France', rating: null, ratingCount: 0 }),
        L({ sellerName: 'tres', releaseId: 2, listingId: '23', priceVal: 50, shipsFrom: 'Japan', rating: null, ratingCount: null })];
      state.wants = [{ id: 1, title: 'Uno', artist: 'A', year: 1971 }, { id: 2, title: 'Dos', artist: 'B', isPriority: true }, { id: 3, title: 'Tres', artist: 'C' }, { id: 4, title: 'Cuatro', artist: 'D' }];
      window.realPolicy = window.resolveSellerShippingPolicy;
      window.reset = (list = offers, { policy = null, currency = 'USD' } = {}) => {
        state.displayCurrency = currency; appStore.setState({ displayCurrency: currency });
        window.resolveSellerShippingPolicy = policy ? (s) => s.name === 'una' ? policy : realPolicy(s, 'Uruguay') : realPolicy;
        document.getElementById('results-grid').innerHTML = ''; // antes que nada: lo que esté abierto se recuerda al redibujar
        purchasePicked.clear(); excludedRecords.clear(); state.expandedSellers = new Set(); CartExact.setOrders([], 'Uruguay'); localStorage.removeItem(DiscogsCart.CART_MEMORY_KEY);
        filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = false; filterSearchRelease.value = '';
        state.allListings = list; groupListingsBySeller(); navigateToView('results-sellers', false); renderResults(); flushSellerCards();
      };
      window.card = (name = 'una') => document.getElementById('seller-card-' + name);
      window.clean = (el) => el ? el.textContent.replace(/\s+/g, ' ').trim() : null;
      window.seen = (el) => Boolean(el && el.offsetParent && el.getBoundingClientRect().height > 0);
      window.part = (sel, name) => clean(card(name).querySelector(sel));
      window.notes = (name) => [...card(name).querySelectorAll('.shop-notes *')].filter(e => seen(e) && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())).map(clean).filter(x => !/^[✓✗?]$/.test(x));
      window.cost = (name) => [...card(name).querySelectorAll('.shop-cost > *')].map(clean);
      window.usd = (n) => formatPrice(n, 'USD');
      window.wait = (ms) => new Promise(r => setTimeout(r, ms));
      reset();
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('cerrada: un renglón con la tienda, los discos y el total con envío', async () => {
    const r = await page.evaluate(() => {
      const s = state.groupedSellers.find(x => x.name === 'una'), total = 60 + calculateSellerShipping(s, s.listings), head = card().querySelector('.shop-head');
      const mid = (sel) => { const b = card().querySelector(sel).getBoundingClientRect(); return (b.top + b.bottom) / 2; };
      return { name: part('.shop-name'), meta: ['una', 'dos', 'tres'].map(n => part('.shop-meta', n)), have: ['una', 'dos'].map(n => part('.shop-have', n)), cost: cost(), want: ['≈ $' + Math.round(total), '≈ $' + Math.round(total / 3) + ' por disco'],
        height: card().offsetHeight, oneRow: Math.abs(mid('.shop-who') - mid('.shop-cost')) < 8 && Math.abs(mid('.shop-have') - mid('.shop-cost')) < 8, notes: notes(),
        band: getComputedStyle(head, '::before').content, heads: [...document.querySelectorAll('.shop-cols span')].filter(seen).map(clean) };
    });
    assert.strictEqual(r.name, 'una');
    assert.deepStrictEqual(r.meta, ['Alemania, 99.5% (1.210)', 'Francia, sin calificaciones', 'Japón, calificación sin dato']);
    assert.deepStrictEqual(r.have, ['3 discos, 1 favorito', '1 disco, 1 favorito']);
    assert.deepStrictEqual(r.cost, r.want);
    assert.ok(r.height <= 90, String(r.height));
    assert.strictEqual(r.oneRow, true);
    assert.deepStrictEqual(r.notes, [], 'sin nada que avisar no hay segundo renglón');
    assert.strictEqual(r.band, 'none', 'sin franja de color');
    assert.deepStrictEqual(r.heads, ['Tienda', 'Discos de tu lista', 'Total con envío']);
  });

  test('lo que se hace con la tienda está al abrirla, con su nombre escrito', async () => {
    const r = await page.evaluate(() => {
      reset();
      const acts = () => [...card().querySelectorAll('.shop-acts > *')].filter(seen).map(e => clean(e).replace(/^(add|check|add_shopping_cart|refresh|open_in_new) /, ''));
      const arrow = () => { const b = card().querySelector('.btn-collapse'); return [b.getAttribute('aria-expanded'), b.getAttribute('aria-label')]; };
      const out = { closed: acts(), before: arrow() };
      card().querySelector('.btn-collapse').click();
      out.open = acts(); out.after = arrow(); out.link = card().querySelector('.shop-acts a').href;
      card().querySelector('.shop-have').click(); out.again = acts(); out.end = arrow();
      return out;
    });
    assert.deepStrictEqual(r.closed, []);
    assert.deepStrictEqual(r.open, ['Sumar a mi compra', 'Agregar al carrito', 'Actualizar', 'Ver en Discogs']);
    assert.match(r.link, /discogs\.com\/seller\/una\/mywants$/);
    assert.deepStrictEqual([r.before, r.after, r.end], [['false', 'Ver los discos de una'], ['true', 'Ver los discos de una'], ['false', 'Ver los discos de una']]);
    assert.deepStrictEqual(r.again, []);
  });

  test('sumada a tu compra se reconoce cerrada; "Actualizar" relee solo esa tienda y avisa mientras tanto', async () => {
    const r = await page.evaluate(async () => {
      reset(); expandSellerCard('una');
      card().querySelector('[data-pick-shop]').click();
      const out = { open: [part('.shop-pick .label') || part('.shop-pick'), notes().includes('En tu compra')] };
      collapseSellerCard('una'); out.closed = [card().classList.contains('is-picked'), notes()];
      togglePurchaseShop('una'); out.off = [card().classList.contains('is-picked'), notes()];
      const real = window.rescanReleases, asked = []; let release;
      window.rescanReleases = (items) => { asked.push(items.map(w => w.id)); return new Promise(res => { release = () => res(items.length); }); };
      expandSellerCard('una'); card().querySelector('.btn-rescan-seller').click(); await wait(30);
      out.busy = part('.btn-rescan-seller'); release(); await wait(60); window.rescanReleases = real; out.asked = asked;
      return out;
    });
    assert.match(r.open[0], /En mi compra$/);
    assert.strictEqual(r.open[1], false, 'abierta ya lo dice el botón');
    assert.deepStrictEqual(r.closed, [true, ['En tu compra']]);
    assert.deepStrictEqual(r.off, [false, []]);
    assert.match(r.busy, /Actualizando/);
    assert.deepStrictEqual(r.asked, [[1, 2, 3]]);
  });

  test('avisa si no te envía, sin un total con un envío que no existe; que sí envía se ve al abrirla', async () => {
    const r = await page.evaluate(() => {
      const P = (over) => ({ status: 'success', country: 'Uruguay', shipsToCountry: true, currency: 'USD', methods: [], ...over });
      const see = (policy) => { reset(offers, { policy }); const closed = [cost(), notes()]; expandSellerCard('una'); return [...closed, notes()]; };
      const out = { no: see(P({ status: 'not_shippable', shipsToCountry: false })), yes: see(P()), failed: see(P({ status: 'error', shipsToCountry: false })), loading: see({ status: 'loading' }) };
      reset(); return out;
    });
    assert.deepStrictEqual(r.no[0], ['No te envía', '$60.00 en discos']);
    assert.deepStrictEqual(r.no[1], [], 'ya lo dice donde iría el total');
    assert.deepStrictEqual(r.yes.slice(1), [[], ['Envía a Uruguay']]);
    assert.deepStrictEqual(r.failed[1], ['Envío a Uruguay: no se pudo consultar']);
    assert.deepStrictEqual(r.loading.slice(1), [[], ['Consultando envío a Uruguay…']]);
  });

  test('si la respuesta de envío llega tarde, el renglón y la cuenta cambian juntos y en el momento', async () => {
    const r = await page.evaluate(async () => {
      const P = (over) => ({ status: 'success', country: 'Uruguay', shipsToCountry: true, currency: 'USD', methods: [], ...over });
      const late = async (policy) => {
        reset(offers.map(l => ({ ...l, sellerId: 7 }))); expandSellerCard('una');
        const redraw = window.renderResults, service = window.getShippingPolicyService; let read = null;
        window.renderResults = () => {}; // lo que se ve antes de que la app vuelva a dibujar todo
        window.getShippingPolicyService = () => ({ getFromCache: () => read, getSellerShippingPolicy: async () => (read = policy) });
        card().querySelector('.btn-collapse').focus();
        await realLoadPolicies([state.visibleSellers.find(s => s.name === 'una')], 'Uruguay');
        const out = [cost()[0], part('.shop-foot'), document.activeElement.className]; collapseSellerCard('una'); out.push(notes());
        window.getShippingPolicyService = service; window.renderResults = redraw; return out;
      };
      const out = { no: await late(P({ status: 'not_shippable', shipsToCountry: false })), free: await late(P({ freeShipping: true, freeShippingMinimum: 50, freeShippingCurrency: 'USD' })), gap: await late(P({ freeShipping: true, freeShippingMinimum: 100, freeShippingCurrency: 'USD' })) };
      reset(); return out;
    });
    assert.deepStrictEqual([r.no[0], r.no[2], r.no[3]], ['No te envía', 'btn-collapse', []]);
    assert.match(r.no[1], /No envía a Uruguay/);
    assert.deepStrictEqual([r.free[0], r.free[3]], ['$60.00', ['Envío gratis: pasaste los $50.00']]);
    assert.match(r.free[1], /Gratis/i);
    assert.deepStrictEqual(r.gap[3], ['Envío gratis desde $100.00, te faltan $40.00 en discos']);
  });

  test('el total lleva "≈" solo si el envío es estimado; envío gratis y cuánto falta', async () => {
    const r = await page.evaluate(() => {
      const from = (amount) => offers.map(l => ({ ...l, thresholds: { aspBannerThreshold: { amount, currency: 'USD' } } }));
      const see = (list) => { reset(list); return [cost()[0], notes()]; };
      const out = { single: (reset([offers[0]]), cost()[0]), gap: see(from(100)), reached: see(from(50)), direct: see(offers.map(l => ({ ...l, isDirectFree: true, shippingVal: 0 }))) };
      reset();
      CartExact.setOrders([{ seller: 'una', items: ['11', '21', '31'].map((id, i) => ({ id, listingId: id, price: [30, 10, 20][i] })), currency: 'USD', subtotal: 60, shipping: 23.4, tax: 0, total: 83.4, method: 'Correo', methods: [{ amount: 23.4, selected: true }] }], 'Uruguay');
      renderResults(); flushSellerCards(); out.exact = cost()[0];
      reset(); return out;
    });
    assert.strictEqual(r.single, '$42.00');
    assert.match(r.gap[0], /^≈ /);
    assert.deepStrictEqual(r.gap[1], ['Envío gratis desde $100.00, te faltan $40.00 en discos']);
    assert.deepStrictEqual(r.reached, ['$60.00', ['Envío gratis: pasaste los $50.00']]);
    assert.deepStrictEqual(r.direct, ['$60.00', ['Envío gratis']]);
    assert.strictEqual(r.exact, '$83.40');
  });

  test('dice qué hay en tu carrito, también si el carrito se lee después', async () => {
    const r = await page.evaluate(() => {
      reset(); const out = [notes()];
      DiscogsCart.rememberAdded(['11', '21']); refreshCartButtons(); out.push(notes(), notes('dos'), part('.btn-add-to-cart__label'));
      DiscogsCart.rememberAdded(['31']); refreshCartButtons(); out.push(part('.btn-add-to-cart__label'));
      localStorage.removeItem(DiscogsCart.CART_MEMORY_KEY); refreshCartButtons(); out.push(notes());
      return out;
    });
    assert.deepStrictEqual(r, [[], ['En tu carrito: 2 discos'], [], 'Agregar el que falta', 'Ya en el carrito', []]);
  });

  test('un disco sin marcar se avisa con la tienda cerrada; sin ninguno marcado no hay total', async () => {
    const r = await page.evaluate(() => {
      reset(); expandSellerCard('una');
      const box = (id) => card().querySelector(`[data-include-record="${id}"]`).click();
      box(1); const open = notes(); collapseSellerCard('una'); const one = [part('.shop-have'), notes()];
      box(2); box(3); const none = [part('.shop-have'), cost(), notes()];
      reset(offers, { policy: { status: 'not_shippable', country: 'Uruguay', shipsToCountry: false } }); expandSellerCard('una'); [1, 2, 3].forEach(box); collapseSellerCard('una');
      const noShips = [cost(), notes()];
      reset(); return { open, one, none, noShips };
    });
    assert.ok(!r.open.some(x => /sin marcar/.test(x)), 'abierta se ve al pie');
    assert.deepStrictEqual(r.one, ['2 discos, 1 favorito', ['1 disco sin marcar']]);
    assert.deepStrictEqual(r.none, ['0 discos', [], ['3 discos sin marcar']]);
    assert.deepStrictEqual(r.noShips, [[], ['No envía a Uruguay', '3 discos sin marcar']]);
  });

  test('nombres y montos largos: nada se corta ni se sale, y todo va en 14 px o más, también en angosto', async () => {
    const name = 'discos_de_la_estacion_central_y_compania';
    await page.evaluate((name) => reset(offers.map(l => l.sellerName === 'una' ? { ...l, sellerName: name, priceVal: l.priceVal * 400, shipsFrom: 'United States', thresholds: { aspBannerThreshold: { amount: 90000, currency: 'USD' } } } : l), { currency: 'UYU' }), name);
    const look = () => page.evaluate((name) => {
      const c = card(name), box = c.getBoundingClientRect(), title = c.querySelector('.shop-name'), small = new Set(), w = document.createTreeWalker(c.querySelector('.shop-head'), NodeFilter.SHOW_TEXT);
      while (w.nextNode()) { const e = w.currentNode.parentElement; if (w.currentNode.textContent.trim() && seen(e) && !e.closest('.material-symbols-outlined, .shop-mark') && parseFloat(getComputedStyle(e).fontSize) < 14) small.add(e.className || e.tagName); }
      const r = (sel) => c.querySelector(sel).getBoundingClientRect(), cost = c.querySelector('.shop-cost');
      return { small: [...small], full: clean(title) === name && getComputedStyle(title).textOverflow !== 'ellipsis' && title.scrollWidth <= title.clientWidth + 1, out: [...c.querySelectorAll('.shop-head *')].filter(e => seen(e) && !e.closest('.shop-mark') && e.getBoundingClientRect().right > box.right).length,
        whole: cost.querySelector('strong').offsetHeight < 30, apart: r('.shop-who').right <= r('.shop-cost').left && cost.scrollWidth <= cost.clientWidth + 1 && r('.shop-cost').right <= r('.btn-collapse').left + 1, heads: seen(document.querySelector('.shop-cols')) };
    }, name);
    const wide = await look();
    await page.setViewportSize({ width: 390, height: 844 });
    const narrow = await look();
    await page.evaluate((name) => expandSellerCard(name), name);
    const open = await look();
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.evaluate(() => reset());
    const ok = { small: [], full: true, out: 0, whole: true, apart: true, heads: false };
    assert.deepStrictEqual([wide, narrow, open], [{ ...ok, heads: true }, ok, ok]);
  });

  test('en inglés también', async () => {
    const r = await page.evaluate(async () => {
      I18n.setLanguage('en'); await wait(50); reset();
      const out = { meta: part('.shop-meta'), have: part('.shop-have'), cost: cost()[1], heads: [...document.querySelectorAll('.shop-cols span')].map(clean) };
      expandSellerCard('una'); out.acts = [...card().querySelectorAll('.shop-acts > *')].map(e => clean(e).replace(/^\S*_\S* |^(add|refresh) /, ''));
      I18n.setLanguage('es'); await wait(50); reset();
      return out;
    });
    assert.deepStrictEqual([r.meta, r.have], ['Germany, 99.5% (1,210)', '3 records, 1 favorite']);
    assert.match(r.cost, /per record$/);
    assert.deepStrictEqual(r.heads, ['Shop', 'Records from your list', 'Total with shipping']);
    assert.deepStrictEqual(r.acts, ['Add to my order', 'Add to cart', 'Update', 'See on Discogs']);
    assert.deepStrictEqual(ctx.errors, []);
  });
});
