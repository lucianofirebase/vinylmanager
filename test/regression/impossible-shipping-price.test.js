/**
 * Hay tiendas que ponen €99.999.999 en su tabla de envío para los pedidos que no quieren mandar (muy pesados o a un destino).
 * La app lo tomaba como el costo: nueve discos de €150 en total salían miles de millones de pesos. Tienda inventada, con la
 * tabla de una real.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');
const ShippingTable = require('../../discogs-match-extension/js/domain/shipping-table');

test('un precio que ningún envío puede costar no se usa; los de verdad, sí', () => {
  const lps = (n) => Array(n).fill({ grams: 230, units: 1 });
  const method = (name, ranges) => ({ name, rangeType: 'weight', formatIds: [], ranges: ranges.map(([price, max]) => ({ price, max, overflowUnits: 0 })) });
  const policyOf = (...methods) => ({ status: 'success', freeShipping: false, methods });
  const real = method('Standard', [[16.99, 1000], [99999999, 0]]), max = ShippingTable.MAX_SHIPPING_USD;
  assert.strictEqual(ShippingTable.estimate(policyOf(real), lps(4), 60, max).amount, 16.99);
  assert.strictEqual(ShippingTable.estimate(policyOf(real), lps(9), 150, max), null, 'para ese peso la tienda no da un precio');
  assert.deepStrictEqual(ShippingTable.estimate(policyOf(real, method('Courier', [[80, 0]])), lps(9), 150, max), { amount: 80, method: 'Courier', partial: false }, 'pero otro método sí');
  assert.strictEqual(ShippingTable.estimate(policyOf(method('EMS', [[60000, 0]])), lps(9), 9000, max * 150).amount, 60000, '60.000 yenes son unos 400 dólares');
});

describe('una tienda con un precio de envío imposible en su tabla', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      window.syncCartOnce = () => {};
      const loadPolicies = window.loadSellerShippingPolicies;
      window.loadSellerShippingPolicies = async () => {};
      DiscogsOAuth.isConnected = () => true;
      document.getElementById('buyer-country').value = state.buyerCountry = state.scanCountry = 'Uruguay';
      window.look = async (count, prices) => {
        discogsShippingService.clearCache();
        discogsShippingService.fetchFn = async () => ({ currency: 'EUR', policies: [{ countries: ['Uruguay'], methods: [{ name: 'Standard', range_type: 'weight', format_ids: [],
          ranges: prices.map(([price, max]) => ({ price, max, overflow_units: 0 })) }] }] });
        CartExact.setOrders([], '');
        const ids = Array.from({ length: count }, (_, i) => i + 1);
        state.wants = ids.map(id => ({ id, title: 'D' + id, artist: 'A', media: [{ name: 'Vinyl', qty: '1', descriptions: ['12"'] }] }));
        state.allListings = ids.map(id => ({ releaseId: id, sellerName: 'tienda-uno', sellerId: 44, listingId: '9' + id, priceVal: 17, shippingVal: 16.99, shipsFrom: 'Poland', currency: 'EUR',
          mediaCondition: 'M', sleeveCondition: 'M', rating: 99.9, ratingCount: 5000, thresholds: {} }));
        filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = filterFreeShipping.checked = false;
        groupListingsBySeller();
        navigateToView('results-sellers', false);
        await loadPolicies(state.groupedSellers, 'Uruguay');
        groupListingsBySeller();
        renderResults();
        const seller = state.groupedSellers[0], card = document.querySelector('#results-grid > .seller-card');
        const text = (sel) => card.querySelector(sel).textContent.replace(/\s+/g, ' ').trim();
        return { shipping: calculateSellerShipping(seller, seller.listings), cost: text('.shop-cost strong'), chip: text('[data-ship-state]') };
      };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });
  const look = (count, prices) => ctx.page.evaluate(([count, prices]) => look(count, prices), [count, prices]);

  test('con pocos discos vale su precio; con muchos, el cálculo de siempre, y no €99.999.999', async () => {
    const table = [[16.99, 1000], [99999999, 0]];
    assert.strictEqual((await look(4, table)).shipping, 16.99);
    const r = await look(9, table);
    assert.ok(r.shipping > 16.99 && r.shipping < 100, `envío de 9 discos: ${r.shipping}`);
    assert.match(r.cost, /^≈ \$U[78]\.\d{3}$/, `discos por €153 más el envío aproximado, en pesos: ${r.cost}`);
    assert.match(r.chip, /desde \$U\d{3}$/);
  });

  test('si no tiene ningún precio de verdad, no dice "desde" ese', async () => {
    const { chip } = await look(2, [[99999999, 0]]);
    assert.strictEqual(chip, '✓Envía a Uruguay');
  });
});
