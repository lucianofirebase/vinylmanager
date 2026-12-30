/**
 * Un monto que depende de un envío estimado lleva "≈" pegado y va sin centavos: no se conocen. Uno exacto (publicado en la
 * oferta, del carrito, o envío gratis) va con centavos y sin "≈". En toda la pantalla igual. Datos simulados.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const EST = /^≈\u00a0\$\d+$/, EXACT = /^\$\d+\.\d\d$/;

describe('montos estimados', () => {
  let ctx, page;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    page = ctx.page;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => {
      window.verifyDisplayedSellersAsp = () => {}; window.loadSellerShippingPolicies = async () => {}; window.requestSellerShippingPolicies = () => {}; window.syncCartOnce = () => {};
      document.getElementById('buyer-country').value = 'Uruguay';
      const L = window.offer = (releaseId, sellerName, priceVal, over) => ({ releaseId, sellerName, priceVal, listingId: `${sellerName.length}${releaseId}`, shipsFrom: 'Germany', currency: 'USD', shippingVal: 12.35, mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 99.5, ratingCount: 1210, thresholds: {}, ...over });
      const offers = [L(1, 'una', 30.25), L(2, 'una', 10.1), L(3, 'una', 20.15), L(1, 'sola', 80.4), L(1, 'sindato', 70.2, { shippingVal: null })];
      state.wants = [1, 2, 3].map(id => ({ id, title: 'Disco ' + id, artist: 'Banda' }));
      filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = false; sortBy.value = 'matches-desc';
      window.wait = (ms) => new Promise(r => setTimeout(r, ms));
      window.text = (sel, root = document) => { const el = root.querySelector(sel); return el ? el.textContent.replace(/[ \n\t]+/g, ' ').trim() : ''; };
      window.amounts = (s) => s.match(/(≈\s?)?(\$U|[$€])\d[\d.,]*(?<![.,])/g) || [];
      window.order = { seller: 'una', currency: 'USD', items: [['31', 30.25], ['32', 10.1], ['33', 20.15]].map(([listingId, price]) => ({ listingId, price })), subtotal: 60.5, shipping: 23.4, tax: 0, total: 83.9, method: 'Correo' };
      // names: tiendas elegidas en "Tu compra". Devuelve los montos con envío de cada lugar.
      window.see = async ({ orders = [], currency = 'USD', budget = '100', names = ['una'], list = offers } = {}) => {
        state.displayCurrency = currency; appStore.setState({ displayCurrency: currency });
        purchasePicked.clear(); excludedRecords.clear(); state.expandedSellers = new Set(['una']); document.getElementById('results-grid').innerHTML = '';
        localStorage.setItem(BUDGET_STORAGE_KEY, JSON.stringify({ amount: Number(budget), currency: budgetCurrency() }));
        CartExact.setOrders(orders, 'Uruguay');
        state.allListings = list; groupListingsBySeller(); navigateToView('results-sellers', false); renderResults(); flushSellerCards();
        document.getElementById('budget-amount').value = budget; renderBudgetResults(); names.forEach(togglePurchaseShop); await wait(60);
        if (list !== offers) return null;
        const card = document.getElementById('seller-card-una'), foot = [...card.querySelectorAll('.shop-foot > b, .shop-foot > strong')].map(e => e.textContent);
        const cells = [...document.querySelectorAll('#smart-purchase-card .smart-option, #smart-purchase-card .smart-purchase-option')].find(o => /una/.test(text('.shop-name', o)));
        const receipt = [...cells.querySelectorAll('.smart-receipt dd')].map(e => amounts(e.textContent)[0]);
        return {
          'la tienda': amounts(text('.shop-cost', card)),
          'el pie': [foot[1], foot[3]],
          'el orden': [...amounts(text('[data-sort-tab="matches-desc"] strong')), ...amounts(text('[data-sort-tab="price-asc"] strong'))],
          'tu compra, la tienda': [...amounts(text('.buy-line__who > span')), text('.buy-line > strong')],
          'tu compra, el total': [text('.buy-total strong'), ...amounts(text('.buy-total > span')), text('#purchase-bar strong')],
          'tu compra, lo que sobra': amounts(text('.buy-total__left')),
          'recomendada': [text('.smart-top > strong', cells), receipt[1], receipt[2], ...amounts(text('.smart-purchase-savings', cells))],
          'presupuesto': [text('.budget-plan__total strong'), ...amounts(text('.budget-plan__total span')), ...amounts(text('.budget-store__sum')).slice(1)]
        };
      };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  const every = (seen, re, skip = []) => Object.entries(seen).forEach(([where, list]) => {
    if (skip.includes(where)) return;
    assert.ok(list.length, 'hay montos en ' + where);
    list.forEach(a => assert.match(a, re, `${where}: ${JSON.stringify(list)}`));
  });

  test('con envío estimado: "≈" pegado y sin centavos en todos lados, y el mismo total', async () => {
    const seen = await page.evaluate(() => see());
    every(seen, EST);
    const total = await page.evaluate(() => { const s = state.groupedSellers.find(x => x.name === 'una'); return 60.5 + calculateSellerShipping(s, s.listings); });
    const shown = '≈\u00a0$' + Math.round(total);
    assert.deepStrictEqual([seen['la tienda'][0], seen['el pie'][1], seen['el orden'][0], seen['tu compra, el total'][0], seen.recomendada[0], seen.presupuesto[0]], Array(6).fill(shown));
  });

  test('con el envío del carrito: con centavos y sin "≈"', async () => {
    const seen = await page.evaluate(() => see({ orders: [order] }));
    every(seen, EXACT, ['recomendada']);
    assert.strictEqual(seen['la tienda'][0], '$83.90');
    seen.recomendada.slice(0, 3).forEach(a => assert.match(a, EXACT));
  });

  test('un solo disco con el envío publicado es exacto; sumado a uno estimado, el total no', async () => {
    const r = await page.evaluate(async () => {
      const one = await see({ names: ['sola'], budget: '50' }), over = text('.buy-total__left');
      return { one, over, both: await see({ names: ['una', 'sola'], budget: '50' }), lines: [...document.querySelectorAll('.buy-line > strong')].map(e => e.textContent), note: text('.budget-note.is-empty') };
    });
    assert.deepStrictEqual([r.one['tu compra, el total'][0], r.over], ['$92.75', 'Te pasás $42.75']);
    r.both['tu compra, el total'].forEach(a => assert.match(a, EST));
  });

  test('en el detalle del disco, "Quién lo vende" distingue el envío publicado del que falta', async () => {
    const r = await page.evaluate(async () => {
      await see(); const rows = Object.fromEntries(inspectorCopies(1).map(c => { const li = document.createElement('ul'); li.innerHTML = inspectorSellerRowHTML(c, null); return [c.seller.name, amounts(text('.sellers-box__cost', li))]; }));
      return rows;
    });
    assert.deepStrictEqual(r.sola, ['$92.75', '$80.40', '$12.35']);
    assert.match(r.sindato[0], EST); assert.strictEqual(r.sindato[1], '$70.20'); assert.match(r.sindato[2], EST);
  });

  test('en pesos va con separador de miles; en la moneda de cada tienda, también sin centavos; en inglés, igual', async () => {
    const r = await page.evaluate(async () => {
      localStorage.setItem('custom_uyu_rate', '40');
      const uyu = await see({ currency: 'UYU', budget: '9000' }), original = await see({ currency: 'original' });
      I18n.setLanguage('en'); const en = await see(); const left = text('.buy-total__left'); I18n.setLanguage('es');
      return { uyu, original, en, left };
    });
    every(r.uyu, /^≈\u00a0\$U\d{1,3}(\.\d{3})*$/);
    every(r.original, /^≈\u00a0\$\d+$/, ['tu compra, lo que sobra', 'presupuesto']);
    every(r.en, EST);
    assert.match(r.left, /^≈\u00a0\$\d+ left$/);
  });

  test('en Estadísticas, la tienda con más discos: envío estimado, exacto o gratis', async () => {
    const r = await page.evaluate(async () => {
      const note = async (opts) => { await see(opts); calculateAndRenderStats(); await wait(50); return text('[data-kpi="seller"] .st-kpi__note'); };
      const out = [await note(), await note({ orders: [order] }), await note({ orders: [{ ...order, shipping: 0, total: 60.5 }] })];
      navigateToView('results-sellers', false); return out;
    });
    assert.match(r[0], /^una · \$60\.50 \+ ≈\u00a0\$\d+ de envío, todo en un paquete$/);
    assert.strictEqual(r[1], 'una · $60.50 + $23.40 de envío, todo en un paquete');
    assert.strictEqual(r[2], 'una · $60.50 + envío gratis, todo en un paquete');
  });

  test('si ningún disco entra en el presupuesto, lo que falta no parece igual a lo que hay', async () => {
    const r = await page.evaluate(async () => {
      const none = async (list) => { await see({ list, budget: '20', names: [] }); return text('.budget-results'); };
      const unknown = offer(1, 'sindato', 10.3, { shippingVal: null });
      const out = [await none([unknown])]; out.push(Math.ceil(10.3 + calculateSellerShipping(state.groupedSellers[0], [unknown])));
      out.push(await none([offer(1, 'sola', 10.3)])); return out;
    });
    assert.ok(r[0].includes('sale ≈\u00a0$' + r[1] + '.'), r[0]);
    assert.ok(r[2].includes('sale $22.65.'), 'el envío de ese disco está publicado, es exacto: ' + r[2]);
  });

  test('al desmarcar un disco se pierde el envío gratis: la pestaña lo dice igual que la tienda', async () => {
    const r = await page.evaluate(async () => {
      const free = { thresholds: { aspBannerThreshold: { amount: 50, currency: 'USD' } } };
      const look = () => ({ shop: text('#seller-card-una .shop-cost strong'), tab: text('[data-sort-tab="matches-desc"] strong') });
      const box = () => document.querySelector('#seller-card-una [data-include-record="1"]');
      await see({ list: [offer(1, 'una', 30.25, free), offer(2, 'una', 10.1, free), offer(3, 'una', 20.15, free)] });
      const out = [look(), text('#smart-purchase-card .smart-purchase-savings')];
      box().click(); out.push(look()); box().click(); return out;
    });
    assert.deepStrictEqual(r[0], { shop: '$60.50', tab: '3 por $60.50' });
    assert.strictEqual(r[1], 'Ahorrás $37.05 de envío comprando los 3 discos juntos.', 'envíos publicados y envío gratis: el ahorro es exacto');
    assert.match(r[2].shop, EST);
    assert.strictEqual(r[2].tab, '2 por ' + r[2].shop);
  });
});
