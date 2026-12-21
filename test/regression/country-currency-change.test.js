/**
 * Cambiar el país de envío o la moneda con vendedores ya analizados.
 *
 * Documenta lo que ya andaba (conversión de todos los precios y vuelta atrás, sincronía entre el header,
 * el asistente y Ajustes, persistencia al recargar) y cubre lo que estaba mal:
 * - Con comprador en un país europeo, un vendedor de Estados Unidos contaba como "ENVÍO INTRA-UE"
 *   ("united states" contiene "es") y su envío estimado bajaba a la mitad.
 * - Si el país cambiaba mientras se consultaban las políticas de envío, el pedido para el país nuevo se
 *   descartaba y el lote viejo escribía en las tarjetas nuevas "Envío disponible a <país anterior>".
 * - El aviso del ⚠️ de envío estimado decía siempre "Uruguay" y "$U" con el monto en la moneda del vendedor.
 * - Al cambiar de país no se avisaba que las ofertas y los envíos leídos de Discogs son del análisis
 *   hecho con el país anterior (hay que volver a analizar).
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const SETUP = () => {
  const L = (releaseId, sellerName, sellerId, shipsFrom, currency, priceVal, extra = {}) => ({
    releaseId, sellerName, sellerId, shipsFrom, currency, priceVal, shippingVal: 0,
    mediaCondition: 'NM', sleeveCondition: 'NM', rating: 100, ratingCount: 50, thresholds: {},
    listingId: sellerName + releaseId, listingUrl: 'https://www.discogs.com/sell/item/' + sellerName + releaseId, ...extra
  });
  window.verifyDisplayedSellersAsp = () => {};
  window.__toasts = [];
  window.showToast = (msg, type) => { window.__toasts.push({ msg, type }); };
  Object.keys(localStorage).filter(k => k.startsWith('discogs_asp_banner_') || k.startsWith('shippingPolicy:')).forEach(k => localStorage.removeItem(k));
  state.wants = [1, 2, 3].map(id => ({ id, title: 'Disco ' + id, artist: 'Artista ' + id }));
  state.allListings = [
    L(1, 'mvd', 11, 'Uruguay', 'UYU', 1200), L(2, 'mvd', 11, 'Uruguay', 'UYU', 800),
    L(1, 'berlin', 22, 'Germany', 'EUR', 20, { shippingVal: 12 }), L(2, 'berlin', 22, 'Germany', 'EUR', 25, { shippingVal: 12 }), L(3, 'berlin', 22, 'Germany', 'EUR', 10, { shippingVal: 12 }),
    L(1, 'ny', 33, 'United States', 'USD', 18, { isShippingEstimated: true }), L(3, 'ny', 33, 'United States', 'USD', 15, { isShippingEstimated: true }),
    L(2, 'london', 44, 'United Kingdom', 'GBP', 17)
  ];
  filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any';
  filterHasShipping.checked = false; filterFreeShipping.checked = false;
  filterCountry.value = 'all'; sortBy.value = 'matches-desc'; filterSearchRelease.value = '';
};

// Precios visibles en el ranking, la compra inteligente y estadísticas.
const READ_PRICES = () => {
  const text = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const cards = [...document.querySelectorAll('#results-grid .seller-card')].map(c => {
    const t = text(c).replace(/⚠️|warning|≈ estimado|✓ exacto, de tu carrito/g, ' ').replace(/\s+/g, ' ');
    const m = t.match(/SUBTOTAL (\S+) ENVÍO A (\S+) (\S+) TOTAL EST\. (\S+)/);
    return m ? { name: c.querySelector('[id^="header-strip-"]').id.replace('header-strip-', ''), subtotal: m[1], label: m[2], shipping: m[3], total: m[4], rows: (t.match(/NM NM (\S+)/g) || []) } : t.slice(0, 200);
  });
  const smart = text(document.getElementById('smart-purchase-card'));
  const stats = text(document.getElementById('stats-view'));
  return { cards, smart, stats };
};

const setSelect = (id, value) => {
  const el = document.getElementById(id);
  if (![...el.options].some(o => o.value === value)) el.add(new Option(value, value));
  el.value = value;
  el.dispatchEvent(new Event('change', { bubbles: true }));
};

describe('cambiar país y moneda con vendedores ya analizados', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(`(${SETUP})()`);
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('moneda: ranking, compra inteligente y estadísticas se convierten y vuelven igual', async () => {
    const r = await ctx.page.evaluate(`(() => {
      window.__realLoadPolicies = window.loadSellerShippingPolicies;
      window.loadSellerShippingPolicies = () => {};
      const setSelect = ${setSelect};
      const read = ${READ_PRICES};
      setSelect('buyer-country', 'Uruguay');
      setSelect('display-currency', 'UYU');
      switchTab('sellers'); renderResults(); calculateAndRenderStats();
      const uyu = read();
      setSelect('display-currency', 'EUR');
      const eur = read();
      setSelect('display-currency', 'USD');
      const usd = read();
      setSelect('display-currency', 'UYU');
      const back = read();
      return { uyu, eur, usd, back, store: appStore.get('displayCurrency'), st: state.displayCurrency, ls: localStorage.getItem('display_currency') };
    })()`);
    const prices = (snap) => snap.cards.flatMap(c => [c.subtotal, c.shipping, c.total, ...c.rows.map(x => x.slice(6))]);
    assert.ok(r.uyu.cards.length >= 4, 'se dibujan las tarjetas');
    for (const p of prices(r.uyu)) assert.match(p, /^\$U[\d.]+$/, `UYU: ${p}`);
    for (const p of prices(r.eur)) assert.match(p, /^€\d+\.\d\d$/, `EUR: ${p}`);
    for (const p of prices(r.usd)) assert.match(p, /^\$\d+\.\d\d$/, `USD: ${p}`);
    assert.match(r.eur.smart, /TOTAL €\d+\.\d\d/);
    assert.doesNotMatch(r.eur.smart, /\$U/);
    assert.doesNotMatch(r.eur.stats, /\$U\d/, 'estadísticas sin precios en la moneda anterior');
    assert.deepStrictEqual(r.back, r.uyu, 'volver a la moneda anterior deja todo igual');
    // berlin: 20 + 25 + 10 EUR = 55 EUR; en EUR se muestra tal cual.
    assert.strictEqual(r.eur.cards.find(c => c.name === 'berlin').subtotal, '€55.00');
    assert.deepStrictEqual([r.store, r.st, r.ls], ['UYU', 'UYU', 'UYU']);
  });

  test('moneda: el inspector de un disco muestra el precio en la moneda elegida', async () => {
    const r = await ctx.page.evaluate(`(async () => {
      const setSelect = ${setSelect};
      setSelect('display-currency', 'EUR');
      openQuickInspector('mvd', 1, 'mvd1');
      await new Promise(res => setTimeout(res, 50));
      const price = document.getElementById('inspector-item-price').textContent.trim();
      closeAllModals();
      setSelect('display-currency', 'UYU');
      return price;
    })()`);
    // 1200 UYU = 30 USD = 27.60 EUR (cotizaciones por defecto)
    assert.strictEqual(r, '€27.60');
  });

  test('país: etiqueta de envío, nacional/internacional, compra inteligente y totales se recalculan', async () => {
    const r = await ctx.page.evaluate(`(() => {
      const setSelect = ${setSelect};
      const read = ${READ_PRICES};
      setSelect('display-currency', 'USD');
      const before = read();
      const domBefore = Object.fromEntries(state.groupedSellers.map(s => [s.name, s.isDomestic]));
      setSelect('buyer-country', 'Germany');
      const after = read();
      const sellers = Object.fromEntries(state.groupedSellers.map(s => [s.name, { domestic: s.isDomestic, eu: s.isEUToEU, ship: s.estimatedShipping }]));
      return { before, after, domBefore, sellers, display: document.getElementById('display-currency').value };
    })()`);
    assert.deepStrictEqual(new Set(r.before.cards.map(c => c.label)), new Set(['URU']));
    assert.deepStrictEqual(new Set(r.after.cards.map(c => c.label)), new Set(['GER']), 'la etiqueta sigue al país nuevo');
    assert.strictEqual(r.domBefore.mvd, true);
    assert.strictEqual(r.sellers.mvd.domestic, false);
    assert.strictEqual(r.sellers.berlin.domestic, true);
    assert.strictEqual(r.sellers.london.eu, true, 'Reino Unido → Alemania es envío europeo');
    assert.strictEqual(r.display, 'EUR', 'la moneda se adapta al país');
    assert.notStrictEqual(r.after.smart, r.before.smart, 'la compra inteligente se recalcula');
  });

  test('regresión: un vendedor de Estados Unidos no es "intra-UE" para un comprador europeo', async () => {
    const r = await ctx.page.evaluate(() => {
      const ny = state.groupedSellers.find(s => s.name === 'ny');
      const card = [...document.querySelectorAll('#results-grid .seller-card')].find(c => c.querySelector('#header-strip-ny'));
      return { eu: ny.isEUToEU, ship: ny.estimatedShipping, card: card.textContent.replace(/\s+/g, ' ') };
    });
    assert.strictEqual(r.eu, false);
    assert.doesNotMatch(r.card, /INTRA-UE/);
    // Estimado internacional: 22 USD + 2 USD por disco extra.
    assert.strictEqual(r.ship, 24);
  });

  test('regresión: al cambiar de país se avisa que hay que volver a analizar', async () => {
    const r = await ctx.page.evaluate(`(() => {
      const setSelect = ${setSelect};
      state.scanCountry = 'Uruguay';
      window.__toasts = [];
      setSelect('buyer-country', 'Argentina');
      const toArgentina = window.__toasts.slice();
      window.__toasts = [];
      setSelect('wizard-buyer-country', 'Uruguay');
      const backHome = window.__toasts.slice();
      return { toArgentina, backHome };
    })()`);
    const warn = r.toArgentina.find(t => /volvé a analizar/i.test(t.msg));
    assert.ok(warn, `aviso esperado, hubo: ${JSON.stringify(r.toArgentina)}`);
    assert.match(warn.msg, /Uruguay/);
    assert.match(warn.msg, /Argentina/);
    assert.ok(!r.backHome.some(t => /volvé a analizar/i.test(t.msg)), 'de vuelta al país del análisis, sin aviso');
  });

  test('regresión: el país del análisis se guarda con los resultados', async () => {
    const r = await ctx.page.evaluate(async () => {
      state.username = 'tester';
      state.scanCountry = 'Uruguay';
      state.buyerCountry = 'Argentina';
      saveCompletedScanResults();
      await new Promise(res => setTimeout(res, 20));
      const saved = await cacheRepository.getCompletedScan('tester');
      state.scanCountry = null;
      await restoreCompletedScanIfAvailable('tester', saved);
      return { saved: saved.scanCountry, restored: state.scanCountry };
    });
    assert.deepStrictEqual(r, { saved: 'Uruguay', restored: 'Uruguay' });
  });

  test('regresión: el aviso del envío estimado usa el país y la moneda elegidos', async () => {
    const r = await ctx.page.evaluate(`(async () => {
      const setSelect = ${setSelect};
      setSelect('buyer-country', 'Germany');
      setSelect('display-currency', 'EUR');
      window.__toasts = [];
      await checkManualSellerShipping('ny', 33, 'United States');
      return { toasts: window.__toasts, ship: state.groupedSellers.find(s => s.name === 'ny').estimatedShipping };
    })()`);
    const msg = r.toasts.map(t => t.msg).join(' | ');
    assert.match(msg, /Alemania/); // nombre del país como lo muestra el selector (idioma activo)
    assert.doesNotMatch(msg, /Uruguay|\$U/);
    // 24 USD → 22.08 EUR
    assert.match(msg, /€22\.08/);
  });

  test('regresión: si el país cambia mientras se consultan políticas de envío, se consultan para el país nuevo', async () => {
    const r = await ctx.page.evaluate(`(async () => {
      const setSelect = ${setSelect};
      window.loadSellerShippingPolicies = window.__realLoadPolicies;
      const calls = [];
      discogsShippingService.getSellerShippingPolicy = async (sellerId, country) => {
        calls.push([sellerId, country]);
        await new Promise(res => setTimeout(res, 60));
        return { sellerId, country, shipsToCountry: true, freeShipping: false, status: 'ok' };
      };
      setSelect('buyer-country', 'Uruguay');
      await new Promise(res => setTimeout(res, 100));
      setSelect('buyer-country', 'Spain');
      await new Promise(res => setTimeout(res, 3000));
      const badges = Object.fromEntries([...document.querySelectorAll('[id^="shipping-policy-badge-"]')]
        .map(b => [b.id.replace('shipping-policy-badge-', ''), b.textContent.replace(/\\s+/g, ' ').trim()]));
      return { calls, badges };
    })()`);
    for (const [name, text] of Object.entries(r.badges)) {
      assert.match(text, /España/, `${name}: ${text}`);
    }
    for (const id of [11, 22, 33, 44]) {
      assert.ok(r.calls.some(([sid, c]) => sid === id && c === 'Spain'), `vendedor ${id} consultado para Spain: ${JSON.stringify(r.calls)}`);
    }
  });

  test('persistencia: país y moneda sobreviven a recargar y se sincronizan con el asistente y Ajustes', async () => {
    await ctx.page.evaluate(`(() => {
      const setSelect = ${setSelect};
      openSettingsModal();
      setSelect('settings-country', 'Argentina');
      setSelect('settings-currency', 'USD');
      applySettingsFromModal();
    })()`);
    await ctx.page.reload({ waitUntil: 'load' });
    await ctx.page.waitForTimeout(1000);
    const r = await ctx.page.evaluate(() => {
      openSettingsModal();
      const out = {
        header: buyerCountry.value, wizard: wizardBuyerCountry.value,
        settings: document.getElementById('settings-country').value,
        display: document.getElementById('display-currency').value,
        settingsCurrency: document.getElementById('settings-currency').value,
        state: [state.buyerCountry, state.displayCurrency, appStore.get('displayCurrency')]
      };
      closeSettingsModal();
      return out;
    });
    assert.deepStrictEqual(r, {
      header: 'Argentina', wizard: 'Argentina', settings: 'Argentina',
      display: 'USD', settingsCurrency: 'USD', state: ['Argentina', 'USD', 'USD']
    });
  });

  test('sin errores de página', () => {
    assert.deepStrictEqual(ctx.errors, []);
  });
});
