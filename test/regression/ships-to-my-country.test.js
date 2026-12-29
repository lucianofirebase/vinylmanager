/**
 * "Envía a mi país" deja afuera las tiendas cuya política en Discogs dice que no envían. Antes solo miraba si la oferta
 * mostraba un costo de envío, y una tienda con la etiqueta "No envía" seguía en la lista con el filtro tildado.
 * Las que no se pudieron consultar siguen: no saber no es lo mismo que no enviar. Respuestas de Discogs simuladas.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('filtro "Envía a mi país"', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      window.syncCartOnce = () => {};
      window.resolveSellerId = async () => null;
      window.pause = (ms) => new Promise(res => setTimeout(res, ms));
      // Envían a: "envia" Uruguay; "noenvia" solo España; "roto" no contesta; "sinid" no tiene número de tienda.
      discogsShippingService.fetchFn = async (url) => {
        const id = new URL(url).searchParams.get('seller_id');
        if (id === '102') throw Object.assign(new Error('HTTP Error 500'), { status: 500 });
        return { currency: 'EUR', policies: [{ id: 1, countries: [id === '100' ? 'Uruguay' : 'Spain'], methods: [{ name: 'Std', price: 12.5, currency: 'EUR' }] }] };
      };
      window.setup = (country, checked = true) => {
        clearTimeout(tableRedrawTimer);
        discogsShippingService.clearCache();
        const names = ['envia', 'noenvia', 'roto', 'sinid'];
        state.wants = names.map((_, i) => ({ id: i + 1, title: 'D' + i, artist: 'A' }));
        state.allListings = names.map((sellerName, i) => ({ releaseId: i + 1, sellerName, sellerId: sellerName === 'sinid' ? null : 100 + i, listingId: 'l' + i,
          priceVal: 10, shippingVal: 8, shipsFrom: 'Germany', currency: 'EUR', mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 10, thresholds: {} }));
        buyerCountry.value = country; state.buyerCountry = country;
        filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = checked;
        groupListingsBySeller(); navigateToView('results-sellers', false); switchTab('sellers'); renderResults();
      };
      window.shown = () => state.visibleSellers.map(s => s.name).sort();
      window.label = (name) => document.querySelector(`#shipping-policy-badge-${name} [data-ship-state]`)?.dataset.shipState;
      window.settled = async () => { while (isPolicyBatchLoading || tableRedrawTimer) await pause(50); };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });
  const run = (fn) => ctx.page.evaluate(fn);

  test('al saberse que una tienda no envía sale de la lista, con un solo redibujado; las no consultadas siguen', async () => {
    const r = await run(async () => {
      setup('Uruguay');
      const first = shown();
      let draws = 0;
      const real = window.renderResults;
      window.renderResults = (...a) => { draws++; return real(...a); };
      await pause(300); await settled();
      window.renderResults = real;
      return { first, draws, then: shown(), card: Boolean(document.getElementById('seller-card-noenvia')) };
    });
    assert.deepStrictEqual(r, { first: ['envia', 'noenvia', 'roto', 'sinid'], draws: 1, then: ['envia', 'roto', 'sinid'], card: false });
  });

  test('sin el filtro se ven todas, y la que no envía lo dice', async () => {
    const r = await run(async () => {
      setup('Uruguay', false);
      await pause(300); await settled();
      const all = [shown(), label('noenvia')];
      filterHasShipping.click();
      return [...all, shown()];
    });
    assert.deepStrictEqual(r, [['envia', 'noenvia', 'roto', 'sinid'], 'no-ships', ['envia', 'roto', 'sinid']]);
  });

  test('con otro país se mira la política de ese país, no la del anterior', async () => {
    const r = await run(async () => {
      setup('Uruguay');
      await pause(300); await settled();
      buyerCountry.value = 'Spain'; state.buyerCountry = 'Spain';
      renderResults();
      const now = shown();
      await pause(300); await settled();
      return [now, shown()];
    });
    assert.deepStrictEqual(r, [['envia', 'noenvia', 'roto', 'sinid'], ['noenvia', 'roto', 'sinid']]);
  });

  test('si te fuiste a la lista de deseos, el redibujado espera a que vuelvas', async () => {
    const r = await run(async () => {
      setup('Uruguay');
      await pause(100);
      navigateToView('wantlist');
      while (isPolicyBatchLoading) await pause(50);
      await pause(2800);
      const away = { view: currentAppView, grid: resultsGrid.style.display };
      navigateToView('results-sellers');
      await settled();
      return { away, back: shown() };
    });
    assert.deepStrictEqual(r, { away: { view: 'wantlist', grid: 'none' }, back: ['envia', 'roto', 'sinid'] });
  });

  test('una tienda ya elegida que resulta no enviar lo dice en "Tu compra"', async () => {
    const r = await run(async () => {
      setup('Uruguay');
      document.querySelector('[data-pick-shop="noenvia"]').click();
      await pause(300); await settled();
      const note = document.querySelector('#purchase-panel .buy-line__note')?.textContent.trim();
      purchasePicked.clear(); updatePurchasePanel();
      return note;
    });
    assert.strictEqual(r, 'No envía a Uruguay.');
  });

  test('si ninguna envía, el aviso de lista vacía nombra este filtro', async () => {
    const r = await run(async () => {
      setup('Chile');
      state.allListings = state.allListings.slice(0, 2); groupListingsBySeller(); renderResults();
      await pause(300); await settled();
      const box = document.getElementById('no-results-state');
      const out = { shown: shown(), visible: box.style.display, text: box.textContent };
      document.getElementById('btn-show-all-sellers').click();
      return { ...out, after: shown() };
    });
    assert.deepStrictEqual([r.shown, r.visible, r.after], [[], 'block', ['envia', 'noenvia']]);
    assert.match(r.text, /Envía a mi país/);
  });

  test('con "Otro (Internacional)" no hay un país para comparar: no dice que no envían ni las esconde', async () => {
    const r = await run(async () => {
      setup('Other');
      await pause(300); await settled();
      return { shown: shown(), labels: ['envia', 'noenvia'].map(label) };
    });
    assert.deepStrictEqual(r, { shown: ['envia', 'noenvia', 'roto', 'sinid'], labels: ['unknown', 'unknown'] });
    assert.deepStrictEqual(ctx.errors, []);
  });
});
