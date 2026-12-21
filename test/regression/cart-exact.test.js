/**
 * Envío exacto del carrito: si las ofertas de una tienda son exactamente un pedido del carrito de Discogs, el
 * envío y el total que muestra la app son los del carrito (js/infrastructure/cart-exact.js, vía facade.js), con
 * la nota "exacto, de tu carrito". Si no, con 2 o más discos el envío lleva la nota "estimado".
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('envío exacto del carrito', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      filterRating.value = '0'; filterHasShipping.checked = false; filterMinMatches.value = '1'; filterMinCondition.value = 'any'; filterCountry.value = 'all';
      state.displayCurrency = 'original'; appStore.setState({ displayCurrency: 'original' });
      state.wants = [1, 2, 3, 4].map(id => ({ id, title: 'Disco ' + id, artist: 'Banda' }));
      const l = (releaseId, listingId, sellerName, priceVal) => ({ releaseId, listingId, sellerName, sellerId: sellerName.length, shipsFrom: 'Italy', currency: 'EUR', priceVal, shippingVal: 19.99, rating: 100, ratingCount: 50, mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', thresholds: {} });
      state.allListings = [l(1, '101', 'tiendaA', 10), l(2, '201', 'tiendaA', 9), l(3, '301', 'tiendaA', 7), l(4, '401', 'tiendaB', 5), l(1, '501', 'tiendaB', 6)];
      groupListingsBySeller();
      navigateToView('results-sellers', false);
      renderResults();
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  const card = (name) => ctx.page.evaluate((name) => {
    const el = document.getElementById('seller-card-' + name);
    const note = el.querySelector('.ship-note');
    return { note: note && note.className.replace('ship-note ', ''), text: note && note.textContent.trim() };
  }, name);

  test('sin carrito: con varios discos el envío dice "estimado"', async () => {
    assert.deepStrictEqual(await card('tiendaA'), { note: 'is-est', text: '≈ estimado' });
  });

  test('con el pedido en el carrito: envío exacto del carrito y nota "exacto"', async () => {
    const r = await ctx.page.evaluate(() => {
      const estimate = calculateSellerShipping(state.groupedSellers.find(s => s.name === 'tiendaA'), state.groupedSellers.find(s => s.name === 'tiendaA').listings);
      document.getElementById('buyer-country').value = 'Uruguay';
      window.cartOrder = { seller: 'tiendaA', currency: 'EUR', items: [{ listingId: '101', price: 10 }, { listingId: '201', price: 9 }, { listingId: '301', price: 7 }], subtotal: 26, shipping: 23.4, method: 'Standard - Registered Slim', tax: 0, total: 49.4 };
      CartExact.setOrders([cartOrder], 'Uruguay');
      const seller = state.groupedSellers.find(s => s.name === 'tiendaA');
      return { estimate, exact: calculateSellerShipping(seller, seller.listings), partial: calculateSellerShipping(seller, seller.listings.slice(0, 2)) !== 23.4, tip: document.querySelector('#seller-card-tiendaA .ship-note').dataset.tooltip };
    });
    assert.notStrictEqual(r.estimate, 23.4);
    assert.strictEqual(r.exact, 23.4);
    assert.strictEqual(r.partial, true, 'otro grupo de discos no usa el envío del pedido');
    assert.deepStrictEqual(await card('tiendaA'), { note: 'is-exact', text: '✓ exacto, de tu carrito' });
    assert.match(r.tip, /Standard - Registered Slim/);
  });

  test('compra inteligente: al leer el carrito, la nota "exacto" va con el envío exacto (no el estimado viejo)', async () => {
    const r = await ctx.page.evaluate(async () => {
      CartExact.setOrders([cartOrder], 'Uruguay');
      await new Promise(res => setTimeout(res, 50));
      const notes = [...document.querySelectorAll('#smart-purchase-card .ship-note.is-exact')];
      const text = (n) => n.parentElement.textContent.replace(/\s+/g, ' ').trim();
      return { shipping: notes.filter(n => !n.closest('.smart-purchase-savings')).map(text), savings: notes.filter(n => n.closest('.smart-purchase-savings')).map(text) };
    });
    assert.ok(r.shipping.length >= 1, 'hay una nota exacta en la compra inteligente');
    for (const text of r.shipping) assert.match(text, /23[.,]40/, text);
    // Ahorro = cada disco solo (envío publicado, 19.99) − juntos (exacto del carrito, 23.40).
    for (const text of r.savings) assert.match(text, /36[.,]57/, text);
  });

  test('el ahorro lleva "estimado" si algún disco no tiene envío publicado, aunque el pedido sea exacto', async () => {
    const r = await ctx.page.evaluate(async () => {
      const l = state.allListings.find(x => x.listingId === '201');
      const before = l.shippingVal;
      l.shippingVal = 0;
      groupListingsBySeller(); renderResults();
      const out = [...document.querySelectorAll('#smart-purchase-card .smart-purchase-savings .ship-note')].map(n => n.className);
      l.shippingVal = before;
      groupListingsBySeller(); renderResults();
      return out;
    });
    for (const c of r) assert.match(c, /is-est/);
  });

  test('pedido del carrito distinto: su envío es el mínimo si la compra lo incluye, y se muestra "En tu carrito"', async () => {
    const r = await ctx.page.evaluate(async () => {
      document.getElementById('buyer-country').value = 'Uruguay';
      const seller = () => state.groupedSellers.find(s => s.name === 'tiendaA');
      const estimate = ShippingEngine.calculateSellerShipping(seller(), seller().listings);
      // En el carrito hay 2 de los 3 discos de tiendaA, con un envío real de 50.
      CartExact.setOrders([{ ...cartOrder, items: cartOrder.items.slice(0, 2), subtotal: 19, shipping: 80, total: 99,
        methods: [{ amount: 80, selected: true }, { amount: 50, selected: false }] }], 'Uruguay');
      await new Promise(res => setTimeout(res, 50));
      const three = calculateSellerShipping(seller(), seller().listings);
      const two = calculateSellerShipping(seller(), seller().listings.filter(l => l.listingId !== '301'));
      const oneOther = calculateSellerShipping(seller(), seller().listings.filter(l => l.listingId === '301'));
      const line = document.querySelector('#seller-card-tiendaA .ship-cart');
      seller().freeShippingThreshold = { amount: 100, currency: 'EUR' };
      const withFreeShipping = calculateSellerShipping(seller(), seller().listings);
      delete seller().freeShippingThreshold;
      // Envío gratis desde un monto en la política de la tienda (sin el umbral del banner, que llega después).
      seller().shippingPolicy = { status: 'success', country: 'Uruguay', currency: 'EUR', shipsToCountry: true, freeShipping: true, freeShippingMinimum: 20, methods: [] };
      const withPolicyFreeShipping = calculateSellerShipping(seller(), seller().listings);
      delete seller().shippingPolicy;
      CartExact.setOrders([cartOrder], 'Uruguay');
      return { estimate, three, two, oneOther, withFreeShipping, withPolicyFreeShipping, line: line && line.textContent.trim() };
    });
    assert.ok(r.estimate < 50);
    assert.strictEqual(r.three, 50, 'con más discos, no menos que el método más barato del pedido del carrito');
    assert.strictEqual(r.two, 80, 'los mismos discos que el carrito: el exacto (método elegido)');
    assert.notStrictEqual(r.withFreeShipping, 50, 'con envío gratis desde un monto no hay piso');
    assert.strictEqual(r.withPolicyFreeShipping, 0, 'envío gratis desde €20 en la política y €26 de discos: gratis, sin piso del carrito');
    assert.notStrictEqual(r.oneOther, 50, 'un disco que no está en el pedido: no se usa el del carrito');
    assert.match(r.line, /^En tu carrito: 2 discos de esta tienda, envío €80[.,]00$/);
  });

  test('presupuesto: con algún envío estimado dice "≈ te sobran"; con todo exacto, "te sobran"', async () => {
    const r = await ctx.page.evaluate(async () => {
      const box = document.querySelector('.budget-planner') || document;
      const input = box.querySelector('input[inputmode], input[type="text"], input[type="number"]');
      if (!input) return null;
      const read = () => [...document.querySelectorAll('.budget-plan__total span')].map(s => s.textContent.trim());
      input.value = '500'; input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(res => setTimeout(res, 300));
      CartExact.setOrders([], 'Uruguay');
      await new Promise(res => setTimeout(res, 300));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(res => setTimeout(res, 300));
      const est = read();
      CartExact.setOrders([cartOrder], 'Uruguay');
      await new Promise(res => setTimeout(res, 300));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(res => setTimeout(res, 300));
      return { est, exact: read() };
    });
    assert.ok(r, 'hay campo de presupuesto');
    assert.ok(r.est.length >= 1);
    assert.ok(r.est.some(t => t.startsWith('≈ te sobran')), JSON.stringify(r.est));
    assert.ok(r.exact.some(t => t.startsWith('te sobran')), JSON.stringify(r.exact));
  });

  test('con la tabla de envío de la tienda, el estimado (uno o varios discos) sale de la tabla (≈), no de la fórmula ni de la oferta', async () => {
    const r = await ctx.page.evaluate(async () => {
      document.getElementById('buyer-country').value = 'Uruguay';
      CartExact.setOrders([], 'Uruguay');
      await new Promise(res => setTimeout(res, 50));
      const lp = [{ name: 'Vinyl', qty: '1', descriptions: ['12"'] }];
      state.wants = state.wants.map(w => ({ ...w, media: undefined }));
      const seller = state.groupedSellers.find(s => s.name === 'tiendaA');
      const formula = ShippingEngine.calculateSellerShipping(seller, seller.listings);
      seller.shippingPolicy = { status: 'success', country: 'Uruguay', currency: 'EUR', shipsToCountry: true, freeShipping: false,
        methods: [{ name: 'Courier', rangeType: 'weight', constraintType: 'gte', constraintPrice: 0, formatIds: [],
          ranges: [{ price: 49.99, max: 250, overflowUnits: 0 }, { price: 59.99, max: 1250, overflowUnits: 0 }, { price: 89.99, max: 0, overflowUnits: 0 }] }] };
      const noMedia = calculateSellerShipping(seller, seller.listings);
      // Los formatos se completan después (fillMissingWantMedia), en los mismos objetos de la lista.
      state.wants.forEach(w => { w.media = lp; });
      const three = calculateSellerShipping(seller, seller.listings);
      const one = calculateSellerShipping(seller, seller.listings.slice(0, 1));
      document.getElementById('buyer-country').value = 'Germany';
      const otherCountry = calculateSellerShipping(seller, seller.listings);
      document.getElementById('buyer-country').value = 'Uruguay';
      delete seller.shippingPolicy;
      CartExact.setOrders([cartOrder], 'Uruguay');
      return { formula, noMedia, three, one, otherCountry };
    });
    assert.strictEqual(r.noMedia, r.formula, 'sin formatos no hay peso: la fórmula');
    assert.strictEqual(r.three, 59.99, '3 vinilos ≈ 690 g: rango 251–1250 g (formatos completados después)');
    assert.notStrictEqual(r.formula, 59.99);
    // El carrito cobra según la tabla también con un disco (hhv: la oferta decía "+€30", el carrito cobró €10,99).
    assert.strictEqual(r.one, 49.99, 'un disco ≈ 230 g: primer rango de la tabla, no el envío publicado en la oferta');
    assert.notStrictEqual(r.otherCountry, 59.99, 'la tabla es de otro país: no se usa');
  });

  test('no es exacto si el país de la app no es el de la cuenta, si cambió un precio o sin país de la cuenta', async () => {
    const r = await ctx.page.evaluate(() => {
      const seller = () => state.groupedSellers.find(s => s.name === 'tiendaA');
      const ship = () => calculateSellerShipping(seller(), seller().listings);
      const out = {};
      document.getElementById('buyer-country').value = 'Germany';
      out.otherCountry = ship();
      document.getElementById('buyer-country').value = 'Uruguay';
      CartExact.setOrders([cartOrder], '');
      out.noCountry = ship();
      CartExact.setOrders([{ ...cartOrder, items: [{ listingId: '101', price: 12 }, ...cartOrder.items.slice(1)] }], 'Uruguay');
      out.priceChanged = ship();
      CartExact.setOrders([cartOrder], 'Uruguay');
      out.back = ship();
      return out;
    });
    assert.notStrictEqual(r.otherCountry, 23.4);
    assert.notStrictEqual(r.noCountry, 23.4);
    assert.notStrictEqual(r.priceChanged, 23.4);
    assert.strictEqual(r.back, 23.4);
  });
});
