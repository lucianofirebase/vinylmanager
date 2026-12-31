/**
 * Tres pedidos del usuario: ver el carrito usa la pestaña que ya está abierta (y la vuelve a cargar), cada tienda de
 * la compra dice cuánto falta para su envío gratis, y el detalle de un disco muestra todas las tiendas que lo venden.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('pestaña del carrito, envío gratis y quién vende el disco', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.setViewportSize({ width: 1440, height: 900 });
    await ctx.page.evaluate(() => {
      const el = document.getElementById('display-currency'); el.value = 'USD'; el.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('buyer-country').value = 'Uruguay';
      const L = (releaseId, sellerName, listingId, priceVal, shippingVal = 20) => ({ releaseId, sellerName, listingId, priceVal, shippingVal, shipsFrom: 'Germany', currency: 'USD',
        mediaCondition: 'Near Mint (NM or M-)', sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 500, thresholds: {} });
      state.wants = [1, 2, 3].map(id => ({ id, title: 'Disco ' + id, artist: 'A' }));
      state.allListings = [L(1, 'cerca', '11', 50), L(2, 'cerca', '12', 45), L(1, 'barata', '21', 10, 5), L(2, 'barata', '22', 10, 5),
        L(1, 'lejos', '31', 5, 5), L(3, 'lejos', '33', 5, 5)];
      filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = false;
      // Políticas ya leídas: 'cerca' envía gratis desde 100 y 'barata' desde 200; 'lejos' no se sabe.
      const free = { 1: 100, 2: 200 };
      const policies = { getFromCache: (id, country) => free[id] ? { status: 'success', country, shipsToCountry: true, currency: 'USD', freeShipping: true, freeShippingMinimum: free[id], methods: [] } : null,
        getSellerShippingPolicy: async () => ({ status: 'error' }) };
      Object.assign(discogsShippingService, policies);
      state.allListings.forEach(l => { l.sellerId = { cerca: 1, barata: 2, lejos: 3 }[l.sellerName]; });
      groupListingsBySeller();
      navigateToView('results-sellers', false);
      renderResults();
      flushSellerCards();
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  const openCart = (tabs) => ctx.page.evaluate(async (tabs) => {
    const calls = [];
    Object.assign(chrome.tabs, { query: async () => tabs, create: (o) => calls.push(['create', o.url]), update: async (id, o) => calls.push(['update', id, o]) });
    chrome.windows = { update: (id, o) => calls.push(['window', id, o]) };
    await openDiscogsCart();
    return calls;
  }, tabs);

  test('con el carrito abierto va a esa pestaña y la recarga, sin repetir un "?add="', async () => {
    assert.deepStrictEqual(await openCart([{ id: 7, windowId: 2, url: 'https://www.discogs.com/es/sell/cart/?add=123' }]),
      [['update', 7, { active: true, url: 'https://www.discogs.com/es/sell/cart/' }], ['window', 2, { focused: true }]]);
  });

  test('sin el carrito abierto, o con otro paso de la compra, abre una pestaña', async () => {
    const created = [['create', 'https://www.discogs.com/sell/cart/']];
    assert.deepStrictEqual(await openCart([]), created);
    assert.deepStrictEqual(await openCart([{ id: 8, windowId: 2, url: 'https://www.discogs.com/sell/cart/checkout' }]), created);
  });

  test('"Tu compra" dice cuánto falta para el envío gratis, y lo resalta si es menos que el envío', async () => {
    const gap = (name) => ctx.page.evaluate((name) => {
      const seller = state.groupedSellers.find(s => s.name === name);
      const div = document.createElement('div');
      div.innerHTML = freeShippingGapHTML(seller, seller.listings);
      const p = div.firstElementChild;
      return p && { text: p.textContent, worth: p.classList.contains('is-worth') };
    }, name);
    const near = await gap('cerca');
    assert.match(near.text, /^Envío gratis desde \$100\.00 en discos: llevás \$95\.00, te faltan \$5\.00\. Es menos que los/);
    assert.strictEqual(near.worth, true);
    const far = await gap('barata');
    assert.match(far.text, /llevás \$20\.00, te faltan \$180\.00/);
    assert.strictEqual(far.worth, false);
    assert.strictEqual(await gap('lejos'), null, 'sin un monto conocido no se dice nada');

    const panel = await ctx.page.evaluate(() => { togglePurchaseShop('cerca'); return document.querySelector('#purchase-panel .ship-gap')?.textContent; });
    assert.match(panel, /\$5\.00/);
    const reached = await ctx.page.evaluate(() => {
      const s = state.groupedSellers.find(x => x.name === 'cerca');
      return freeShippingGapHTML(s, [...s.listings, { ...s.listings[0], priceVal: 5 }]);
    });
    assert.strictEqual(reached, '', 'al llegar al monto deja de avisar');
  });

  test('en el presupuesto dice con qué disco se llega, cuánto sale todo y cuánto más es', async () => {
    const r = await ctx.page.evaluate(() => {
      const s = state.groupedSellers.find(x => x.name === 'cerca');
      const now = s.listings.filter(l => l.releaseId === 1); // 50 en discos; con el otro (45) no se llega a 100
      const text = (seller, taken) => { const d = document.createElement('div'); d.innerHTML = freeShippingGapHTML(seller, now, taken); return d.textContent; };
      const more = { ...s, listings: [...s.listings, { ...s.listings[0], releaseId: 3, priceVal: 60 }] };
      const shipping = calculateSellerShipping(s, now);
      return { none: text(s, ['1']), fill: text(more, ['1']), taken: text(more, ['1', '3']), extra: formatPrice(60 - shipping, 'USD') };
    });
    assert.doesNotMatch(r.none, /Si sumás/);
    assert.ok(r.fill.includes(`Si sumás Disco 3 llegás: 2 discos por $110.00, `) && r.fill.includes(`${r.extra} más que ahora.`), r.fill);
    assert.doesNotMatch(r.taken, /Si sumás Disco 3/, 'no propone un disco que ya viene de otra tienda');
  });

  test('lo que ya está en el carrito de esa tienda también dice cuánto le falta', async () => {
    const text = await ctx.page.evaluate(() => {
      CartExact.setOrders([{ seller: 'cerca', currency: 'USD', items: [{ listingId: '99', price: 70 }], subtotal: 70, shipping: 20, method: 'X', tax: 0, total: 90 }], 'Uruguay');
      const s = state.groupedSellers.find(x => x.name === 'cerca');
      const html = cartOrderLineHTML(s, s.listings);
      CartExact.setOrders([], 'Uruguay');
      return html;
    });
    assert.match(text, /Le faltan \$30\.00 en discos para el envío gratis/);
  });

  test('el detalle muestra todas las copias, de la más barata a la más cara con envío', async () => {
    const r = await ctx.page.evaluate(() => {
      openQuickInspector('cerca', 1, '11');
      const box = document.getElementById('inspector-sellers');
      return { hidden: box.hidden, count: box.querySelector('.sellers-box__count').textContent, shops: [...box.querySelectorAll('[data-inspector-shop]')].map(b => b.textContent),
        costs: [...box.querySelectorAll('.sellers-box__cost strong')].map(b => b.textContent), current: box.querySelector('.shop-tag').closest('li').querySelector('button').textContent,
        links: [...box.querySelectorAll('a.shop-act')].map(a => a.href), carts: [...box.querySelectorAll('[data-action="add-to-cart"]')].map(b => b.dataset.cartIds) };
    });
    assert.deepStrictEqual(r, { hidden: false, count: '3 copias en 3 tiendas', shops: ['lejos', 'barata', 'cerca'], costs: ['$10.00', '$15.00', '$70.00'], current: 'cerca',
      links: ['31', '21', '11'].map(id => 'https://www.discogs.com/sell/item/' + id), carts: ['1:31', '1:21', '1:11'] });
  });

  test('una tienda que no envía a tu país va al final, sin carrito; tocar una tienda lleva a ella', async () => {
    const r = await ctx.page.evaluate(async () => {
      state.groupedSellers.find(s => s.name === 'lejos').shippingPolicy = { status: 'not_shippable', shipsToCountry: false, country: 'Uruguay' };
      openQuickInspector(null, 1);
      const last = [...document.querySelectorAll('#inspector-sellers li')].pop();
      const off = { name: last.querySelector('button').textContent, text: last.querySelector('.sellers-box__cost span').textContent, cart: !!last.querySelector('[data-action="add-to-cart"]') };
      document.querySelector('[data-inspector-shop="barata"]').click();
      const modal = document.getElementById('quick-inspector-modal');
      for (let i = 0; i < 100 && getComputedStyle(modal).display !== 'none'; i++) await new Promise(r => setTimeout(r, 50)); // animación de cierre
      return { off, closed: getComputedStyle(document.getElementById('quick-inspector-modal')).display, open: document.getElementById('seller-card-barata').classList.contains('is-expanded') };
    });
    assert.deepStrictEqual(r, { off: { name: 'lejos', text: 'No envía a Uruguay', cart: false }, closed: 'none', open: true });
  });
});
