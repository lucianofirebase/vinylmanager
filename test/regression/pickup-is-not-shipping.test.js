/**
 * "Local Pickup" (pasar a buscar el pedido) es una opción de la política de envío de Discogs y cuesta €0. La app lo tomaba
 * como el envío más barato: una tienda de Estonia que cobra €50 por cinco discos a Uruguay salía "Envío gratis directo".
 * Solo cuenta si la tienda está en tu país. Tienda y respuesta de Discogs inventadas, con la forma de una real.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('retiro en persona', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      window.syncCartOnce = () => {};
      const loadPolicies = window.loadSellerShippingPolicies;
      window.loadSellerShippingPolicies = async () => {};
      DiscogsOAuth.isConnected = () => true;
      window.table = (name, prices) => ({ name, range_type: 'quantity', format_ids: [], ranges: prices.map(([price, max]) => ({ price, max, overflow_units: 0 })) });
      window.PICKUP = table('Local Pickup', [[0, 0]]);
      window.POST = table('Standard', [[30, 1], [36, 4], [50, 8]]);
      // Analiza una tienda de Estonia con cinco discos; published: el envío que publica cada oferta (null: ninguno).
      window.look = async (methods, { country = 'Uruguay', scanned = country, published = 30, free = false } = {}) => {
        discogsShippingService.clearCache();
        discogsShippingService.fetchFn = async () => ({ currency: 'EUR', policies: [{ countries: [country], methods }] });
        CartExact.setOrders([], '');
        document.getElementById('buyer-country').value = country;
        state.buyerCountry = country;
        state.scanCountry = scanned;
        const ids = [1, 2, 3, 4, 5];
        state.wants = ids.map(id => ({ id, title: 'D' + id, artist: 'A', media: [{ name: 'Vinyl', qty: '1', descriptions: ['12"'] }] }));
        state.allListings = ids.map(id => ({ releaseId: id, sellerName: 'tallinn', sellerId: 44, listingId: '9' + id, priceVal: 25, shippingVal: published, isShippingEstimated: published === null, shipsFrom: 'Estonia', currency: 'EUR',
          mediaCondition: 'M', sleeveCondition: 'M', rating: 100, ratingCount: 23, thresholds: {} }));
        filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = false; filterFreeShipping.checked = false;
        groupListingsBySeller();
        navigateToView('results-sellers', false);
        await loadPolicies(state.groupedSellers, country);
        groupListingsBySeller();
        state.groupedSellers.forEach(s => { s.aspChecked = true; });
        filterFreeShipping.checked = free;
        renderResults();
        const seller = state.groupedSellers[0];
        const card = document.querySelector('#results-grid > .seller-card');
        return { shipping: Math.round(calculateSellerShipping(seller, seller.listings) * 100) / 100, shown: state.visibleSellers.length,
          state: card.querySelector('[data-ship-state]').dataset.shipState, chip: card.querySelector('[data-ship-state]').textContent.replace(/\s+/g, ' ').trim(),
          direct: Boolean(card.querySelector('.shop-note--free')) };
      };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });
  const run = (fn, arg) => ctx.page.evaluate(fn, arg);

  test('desde otro país no es un envío: se usa el que cobra la tienda, y no dice "gratis"', async () => {
    const r = await run(() => look([PICKUP, POST]));
    assert.deepStrictEqual({ ...r, chip: null }, { shipping: 50, shown: 1, state: 'ships', chip: null, direct: false });
    assert.match(r.chip, /Envía a Uruguay · desde/);
    assert.doesNotMatch(r.chip, /gratis/);
  });

  test('con el filtro "Envío gratis" la tienda no aparece', async () => {
    const shown = await run(async () => { await look([PICKUP, POST]); filterFreeShipping.checked = true; renderResults(); return state.visibleSellers.length; });
    assert.strictEqual(shown, 0);
  });

  test('si la tienda está en tu país, pasar a buscarlo sí es gratis', async () => {
    const r = await run(() => look([PICKUP, POST], { country: 'Estonia', published: 4 }));
    assert.deepStrictEqual([r.shipping, r.direct], [0, true]);
    assert.match(r.chip, /gratis/);
  });

  test('con otro nombre tampoco: un €0 para todo no puede ser el envío si la oferta publica un costo', async () => {
    for (const name of ['Käest-kätte', 'Pick-up in store', 'Retiro en persona']) {
      const r = await run((name) => look([table(name, [[0, 0]]), POST]), name);
      assert.deepStrictEqual([r.shipping, r.direct], [50, false], name);
    }
  });

  test('un envío gratis de verdad sigue siendo gratis: con el dato de la oferta, o desde un monto', async () => {
    const r = await run(async () => [await look([table('Economy', [[0, 0]])], { published: 0 }),
      await look([{ ...table('Economy', [[0, 0]]), constraint_type: 'gte', constraint_price: 100 }, POST])]);
    assert.deepStrictEqual(r.map(x => x.shipping), [0, 0]);
  });

  test('el costo publicado es del país del análisis: con otro país elegido no descarta un envío gratis', async () => {
    const r = await run(() => look([table('Economy', [[0, 0]])], { country: 'France', scanned: 'Uruguay' }));
    assert.strictEqual(r.shipping, 0);
  });

  test('si lo único que hay es pasar a buscarlo: vale el costo de la oferta; sin costo, no afirma que envía', async () => {
    const r = await run(async () => {
      const priced = await look([PICKUP]);
      const none = await look([PICKUP], { published: null });
      const toasts = [];
      const real = window.showToast;
      window.showToast = (msg) => { toasts.push(msg); };
      await checkManualSellerShipping('tallinn', null);
      window.showToast = real;
      return { priced, none, said: toasts[toasts.length - 1] };
    });
    assert.deepStrictEqual([r.priced.state, r.priced.shipping >= 30, r.priced.direct], ['ships', true, false]);
    assert.deepStrictEqual([r.none.state, r.none.shipping > 0, r.none.direct], ['unknown', true, false]);
    assert.match(r.said, /tallinn solo ofrece pasar a buscar el pedido/);
  });

  test('en el carrito, un pedido con retiro elegido no es el envío exacto', async () => {
    const r = await run(async () => {
      await look([PICKUP, POST]);
      const order = (over) => ({ seller: 'tallinn', currency: 'EUR', items: state.allListings.map(l => ({ listingId: l.listingId, price: 25 })), subtotal: 125, tax: 0,
        methods: [{ label: 'Local Pickup', amount: 0, selected: true }, { label: 'Standard', amount: 48, selected: false }], shipping: 0, method: 'Local Pickup', total: 125, ...over });
      const seller = state.groupedSellers[0];
      const read = () => [calculateSellerShipping(seller, seller.listings), isShippingExact(seller, seller.listings), cartOrderLineHTML(seller, seller.listings.slice(0, 2)) !== ''];
      CartExact.setOrders([order()], 'Uruguay');
      const pickup = read();
      CartExact.setOrders([order({ shipping: 48, method: 'Standard' })], 'Uruguay');
      return { pickup, post: read() };
    });
    assert.deepStrictEqual(r, { pickup: [50, false, false], post: [48, true, true] });
  });

  test('en el carrito, tampoco si la tienda le puso otro nombre al retiro', async () => {
    const r = await run(async () => {
      await look([table('Käest-kätte', [[0, 0]]), POST]);
      const seller = state.groupedSellers[0];
      CartExact.setOrders([{ seller: 'tallinn', currency: 'EUR', items: state.allListings.map(l => ({ listingId: l.listingId, price: 25 })), subtotal: 125, tax: 0,
        methods: [{ label: 'Käest-kätte', amount: 0, selected: true }], shipping: 0, method: 'Käest-kätte', total: 125 }], 'Uruguay');
      return [calculateSellerShipping(seller, seller.listings), isShippingExact(seller, seller.listings)];
    });
    assert.deepStrictEqual(r, [50, false]);
  });

  test('con más discos que en el carrito, el mínimo cuenta los puntos de entrega pagos y, en tu país, el retiro', async () => {
    const r = await run(async () => {
      const floor = async (country, methods) => {
        await look([PICKUP, POST], { country });
        CartExact.setOrders([{ seller: 'tallinn', currency: 'EUR', items: state.allListings.slice(0, 2).map(l => ({ listingId: l.listingId, price: 25 })), subtotal: 50, tax: 0,
          methods, shipping: methods[0].amount, method: methods[0].label, total: 50 + methods[0].amount }], country);
        const seller = state.groupedSellers[0];
        return CartExact.floorFor(seller, seller.listings);
      };
      const pickup = { label: 'Local Pickup', amount: 0, selected: true };
      const point = { label: 'Pickup at store partner', amount: 5, selected: false };
      const courier = { label: 'Courier', amount: 20, selected: false };
      return [await floor('Uruguay', [pickup, point, courier]), await floor('Uruguay', [pickup, courier]), await floor('Estonia', [pickup, courier])];
    });
    assert.deepStrictEqual(r, [5, 20, 0]);
    assert.deepStrictEqual(ctx.errors, []);
  });
});
