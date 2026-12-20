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
