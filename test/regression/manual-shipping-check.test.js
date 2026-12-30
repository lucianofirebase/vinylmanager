/**
 * El botón ⚠ del envío estimado consulta de verdad la política de la tienda y dice lo que encontró. Antes decía que
 * consultaba, no consultaba nada y contestaba siempre "no tiene tarifa fija". La respuesta de Discogs está simulada.
 */
const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('botón ⚠ del envío estimado', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      const pick = (id, value) => { const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
      window.pick = pick;
      window.syncCartOnce = () => {};
      window.loadSellerShippingPolicies = async () => {}; // solo el botón consulta
      window.toasts = [];
      window.showToast = (msg, type) => { toasts.push({ msg, type }); };
      window.connected = true;
      DiscogsOAuth.isConnected = () => connected;
      window.policy = (countries, methods, extra = {}) => ({ currency: 'EUR', policies: [{ id: 1, countries, methods, ...extra }] });
      window.airmail = (price) => [{ name: 'Airmail', price, currency: 'EUR' }];
      // answer: lo que contesta Discogs (función: se llama en cada pedido).
      window.setup = (answer, { sellerId = 33 } = {}) => {
        discogsShippingService.clearCache();
        discogsShippingService._unauthorized = false;
        window.asked = [];
        discogsShippingService.fetchFn = async (url) => { asked.push(new URL(url).searchParams.get('seller_id') + ' ' + new URL(url).searchParams.get('country')); return answer(); };
        state.wants = [1, 2].map(id => ({ id, title: 'D' + id, artist: 'A' }));
        state.allListings = [1, 2].map(id => ({ releaseId: id, sellerName: 'Una', sellerId, listingId: '9' + id, priceVal: 10, shippingVal: null, isShippingEstimated: true, shipsFrom: 'Germany', currency: 'EUR',
          mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 10, thresholds: {} }));
        filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = false;
        groupListingsBySeller(); navigateToView('results-sellers', false); renderResults();
        toasts.length = 0;
      };
      window.press = async () => { await checkManualSellerShipping('una', null); return last(); };
      window.last = () => toasts[toasts.length - 1];
      window.httpError = (status) => { throw Object.assign(new Error('HTTP Error ' + status), { status }); };
      pick('buyer-country', 'Uruguay'); pick('display-currency', 'EUR');
    });
  });
  after(async () => { if (ctx) await ctx.close(); });
  beforeEach(() => ctx.page.evaluate(() => { connected = true; }));
  const run = (fn) => ctx.page.evaluate(fn);

  test('dice desde cuánto envía, y lo consulta una sola vez', async () => {
    const r = await run(async () => { setup(() => policy(['Uruguay'], airmail(12.5))); const out = await press(); return { out, asked, first: toasts[0].msg }; });
    assert.deepStrictEqual(r.asked, ['33 Uruguay']);
    assert.match(r.first, /Consultando/);
    assert.match(r.out.msg, /^Una envía a Uruguay desde €12[.,]50\./);
    assert.strictEqual(r.out.type, 'success');
  });

  test('envío gratis, sin costo informado y no envía: cada uno con su mensaje', async () => {
    const r = await run(async () => {
      const out = [];
      setup(() => policy(['Uruguay'], airmail(0))); out.push((await press()).msg);
      setup(() => policy(['Uruguay'], [])); out.push((await press()).msg);
      setup(() => policy(['Spain'], airmail(5))); out.push((await press()).msg);
      return out;
    });
    assert.match(r[0], /Una envía gratis a Uruguay/);
    assert.match(r[1], /no dice cuánto cobra.*estimado/);
    assert.match(r[2], /Una no envía a Uruguay/);
  });

  test('si el precio vale solo para algunos pedidos, no dice "gratis", ni "desde", ni que no informa', async () => {
    const r = await run(async () => {
      const m = (prices, extra = {}) => ({ name: 'M', currency: 'EUR', range_type: 'weight', ranges: prices.map((price, i) => ({ price, max: i === prices.length - 1 ? 0 : 500 * (i + 1) })), ...extra });
      const under = { constraint_type: 'lt', constraint_price: 20 };
      const out = [];
      for (const methods of [
        [m([0, 15])],                       // gratis solo hasta 500 g
        [m([10], under)],                   // solo pedidos de menos de €20
        [m([10], under), m([50])],          // el barato, solo para pedidos chicos
        [m([10], { format_ids: [1] })],     // solo para un formato
      ]) { setup(() => policy(['Uruguay'], methods)); out.push((await press()).msg); }
      setup(() => policy(['Uruguay'], [m([0])])); out.push((await press()).msg);
      return out;
    });
    r.slice(0, 4).forEach(msg => {
      assert.match(msg, /^Una envía a Uruguay\. Cuánto cobra depende de/);
      assert.doesNotMatch(msg, /gratis|desde|no dice/);
    });
    assert.match(r[4], /envía gratis a Uruguay/); // gratis para cualquier peso
  });

  test('si el envío que se ve es el exacto del carrito, no lo llama estimado', async () => {
    const r = await run(async () => {
      const real = window.isShippingExact;
      setup(() => httpError(500)); const est = (await press()).msg;
      window.isShippingExact = () => true;
      setup(() => httpError(500)); const exact = (await press()).msg;
      window.isShippingExact = real;
      return [est, exact];
    });
    assert.match(r[0], /son un estimado/);
    assert.doesNotMatch(r[1], /estimado/);
  });

  test('si falla, dice que no se pudo consultar; nunca que no tiene tarifa ni que no envía. Y el próximo clic prueba de nuevo', async () => {
    const r = await run(async () => {
      setup(() => httpError(500)); const out = [await press()];
      setup(() => ({ otra: 'cosa' })); out.push(await press());
      setup(() => httpError(404)); out.push(await press());
      const before = asked.length;
      discogsShippingService.fetchFn = async () => { asked.push('otra vez'); return policy(['Uruguay'], airmail(12.5)); };
      const again = await press();
      return { out, before, asked: asked.length, again: again.msg };
    });
    r.out.forEach(x => {
      assert.match(x.msg, /No se pudo consultar el envío de Una a Uruguay/);
      assert.doesNotMatch(x.msg, /no tiene tarifa|no envía/);
      assert.strictEqual(x.type, 'warning');
    });
    assert.strictEqual(r.asked, r.before + 1);
    assert.match(r.again, /desde €12/);
  });

  test('sin cuenta pide conectarla; al conectarla, el clic vuelve a consultar', async () => {
    const r = await run(async () => {
      connected = false;
      setup(() => httpError(401)); const out = (await press()).msg;
      connected = true;
      discogsShippingService.fetchFn = async () => policy(['Uruguay'], airmail(12.5));
      return [out, (await press()).msg];
    });
    assert.match(r[0], /Conectá tu cuenta de Discogs/);
    assert.match(r[1], /desde €12/);
  });

  test('al conectar la cuenta se reintenta lo que había fallado', async () => {
    const r = await run(async () => {
      setup(() => httpError(401)); await press();
      const calls = [];
      const real = window.loadSellerShippingPolicies;
      window.loadSellerShippingPolicies = async (sellers, country) => { calls.push(sellers.map(s => s.name + ' ' + (s.shippingPolicy ? 'viejo' : 'limpio')).join() + ' ' + country); };
      const chip = () => document.querySelector('.seller-shipping-policy-badge-wrapper [data-ship-state]').dataset.shipState;
      const chips = [chip()];
      retryFailedShippingPolicies(); retryFailedShippingPolicies();
      chips.push(chip());
      window.loadSellerShippingPolicies = real;
      return { calls, chips, asks: discogsShippingService._unauthorized };
    });
    assert.deepStrictEqual(r, { calls: ['Una limpio Uruguay'], chips: ['unknown', 'loading'], asks: false });
  });

  test('sin el número de la tienda lo averigua y lo recuerda; si no se puede, no inventa', async () => {
    const r = await run(async () => {
      const real = window.resolveSellerId;
      window.resolveSellerId = async () => 77;
      setup(() => policy(['Uruguay'], airmail(12.5)), { sellerId: null });
      await press();
      groupListingsBySeller();
      const found = { asked: [...asked], kept: state.groupedSellers[0].sellerId };
      window.resolveSellerId = async () => null;
      setup(() => policy(['Uruguay'], airmail(12.5)), { sellerId: null });
      const out = (await press()).msg;
      window.resolveSellerId = real;
      return { found, asked, out };
    });
    assert.deepStrictEqual(r.found, { asked: ['77 Uruguay'], kept: 77 });
    assert.deepStrictEqual(r.asked, []);
    assert.match(r.out, /No se pudo consultar/);
  });

  test('si cambiás de país en el medio, no contesta por el país anterior', async () => {
    const r = await run(async () => {
      let go; const wait = new Promise(res => { go = res; });
      setup(async () => { await wait; return policy(['Uruguay'], airmail(12.5)); });
      const running = press();
      await new Promise(res => setTimeout(res, 20));
      pick('buyer-country', 'Argentina');
      toasts.length = 0;
      go(); await running;
      const out = toasts.map(x => x.msg);
      pick('buyer-country', 'Uruguay');
      return out;
    });
    assert.deepStrictEqual(r.filter(m => /Una/.test(m)), []);
  });

  test('con "Otro (Internacional)" pide elegir el país y no consulta nada', async () => {
    const r = await run(async () => {
      setup(() => policy(['Uruguay'], airmail(12.5)));
      pick('buyer-country', 'Other'); toasts.length = 0; asked.length = 0;
      const out = (await press()).msg;
      pick('buyer-country', 'Uruguay');
      return { out, asked, n: toasts.filter(x => /Consultando/.test(x.msg)).length };
    });
    assert.match(r.out, /^Elegí tu país en Ajustes/);
    assert.deepStrictEqual([r.asked, r.n], [[], 0]);
  });

  test('el clic en ⚠ de la tarjeta hace la consulta', async () => {
    await run(() => setup(() => policy(['Uruguay'], airmail(12.5))));
    await run(() => expandSellerCard('Una')); // el ⚠ está en la cuenta, al pie
    await ctx.page.click('.shipping-estimate-warning');
    await ctx.page.waitForFunction(() => /envía a Uruguay/.test(last()?.msg || ''), null, { timeout: 4000 });
    assert.deepStrictEqual(await run(() => asked), ['33 Uruguay']);
    assert.deepStrictEqual(ctx.errors, []);
  });
});
