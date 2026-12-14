/**
 * Caracterización de renderSmartPurchase (optimizer.js), base para partirla en la etapa 3.3.
 * Captura el HTML de la tarjeta "compra inteligente" (opciones A y B) en varios escenarios
 * y el comportamiento de los botones que llevan a la tarjeta del vendedor.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { openDashboard } = require('../helpers/load-dashboard');

const SNAP = path.join(__dirname, '__snapshots__', 'renderSmartPurchase.json');
const UPDATE = process.env.UPDATE_SNAPSHOTS === '1';

const L = (releaseId, sellerName, shipsFrom, currency, priceVal, mediaCondition) => ({
  releaseId, sellerName, shipsFrom, currency, priceVal, shippingVal: 0, mediaCondition, sleeveCondition: 'VG+',
  listingUrl: `https://www.discogs.com/sell/item/${releaseId}${sellerName.length}`, listingId: `${releaseId}${sellerName.length}`,
  rating: 99, ratingCount: 10, thresholds: {}
});

const WANTS = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id => ({
  id, title: `Disco <${id}>`, artist: `Artista ${id}`, isPriority: id === 2 || id === 9,
  ...(id % 3 === 0 ? {} : { thumb: `https://i.discogs.com/thumb-${id}.jpg` })
}));

const SCENARIOS = {
  // big: 7 discos (galería con desborde), cheap: 3 baratos, usa: 1 caro
  normal: [1, 2, 3, 4, 5, 6, 7].map(i => L(i, 'big_store', 'Germany', 'EUR', 10 + i, i % 2 ? 'NM' : 'M'))
    .concat([L(1, 'cheap', 'Spain', 'EUR', 5, 'M'), L(2, 'cheap', 'Spain', 'EUR', 6, 'VG+'), L(3, 'cheap', 'Spain', 'EUR', 4, 'VG'),
      L(8, 'usa', 'United States', 'USD', 30, 'NM')]),
  // nadie tiene 3 o más: la opción B cae al criterio de 2 discos
  'menos-de-3': [L(1, 'a_shop', 'Spain', 'EUR', 9, 'NM'), L(2, 'a_shop', 'Spain', 'EUR', 9, 'NM'),
    L(3, 'b_shop', 'Germany', 'EUR', 3, 'VG+'), L(4, 'c_shop', 'France', 'EUR', 4, 'M')],
  // un solo vendedor con un disco: A y B son el mismo
  'un-vendedor': [L(5, 'solo', 'United Kingdom', 'GBP', 20, 'VG')],
  // dos vendedores con 8 y 7 discos: las dos galerías (roja y azul) desbordan
  'dos-grandes': [1, 2, 3, 4, 5, 6, 7, 8].map(i => L(i, 'mega', 'Germany', 'EUR', 30 + i, 'NM'))
    .concat([1, 2, 3, 4, 5, 6, 7].map(i => L(i, 'barato', 'Spain', 'EUR', 3 + i, i % 3 ? 'VG+' : 'M')))
};

const CASES = [
  { name: 'normal', scenario: 'normal' },
  { name: 'solo-favoritos', scenario: 'normal', priority: true },
  { name: 'menos-de-3', scenario: 'menos-de-3' },
  { name: 'un-vendedor', scenario: 'un-vendedor' },
  { name: 'dos-grandes', scenario: 'dos-grandes' },
  { name: 'sin-vendedores', scenario: 'normal', empty: true },
  { name: 'favoritos-no-cubiertos', scenario: 'un-vendedor', priority: true }
];

describe('caracterización: renderSmartPurchase', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      Object.keys(localStorage).filter(k => k.startsWith('discogs_asp_banner_')).forEach(k => localStorage.removeItem(k));
      window.Motion = undefined;
      const sel = document.getElementById('buyer-country');
      if (![...sel.options].some(o => o.value === 'Uruguay')) sel.add(new Option('Uruguay', 'Uruguay'));
      sel.value = 'Uruguay';
      state.buyerCountry = 'Uruguay';
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  const render = (c) => ctx.page.evaluate(([wants, listings, c]) => {
    state.verifiedShipping = {};
    state.wants = JSON.parse(JSON.stringify(wants));
    state.allListings = JSON.parse(JSON.stringify(listings));
    groupListingsBySeller();
    filterPriorityOnly.checked = !!c.priority;
    const card = document.getElementById('smart-purchase-card');
    card.innerHTML = '<!-- previo -->';
    card.style.display = 'block';
    renderSmartPurchase(c.empty ? [] : state.groupedSellers);
    filterPriorityOnly.checked = false;
    return {
      display: card.style.display,
      html: card.innerHTML.replace(/\s+/g, ' ').replace(/> </g, '>\n<').trim()
    };
  }, [WANTS, SCENARIOS[c.scenario], c]);

  test('HTML por escenario', async () => {
    const out = {};
    for (const c of CASES) out[c.name] = await render(c);
    if (UPDATE || !fs.existsSync(SNAP)) {
      fs.writeFileSync(SNAP, JSON.stringify(out, null, 2) + '\n');
      return;
    }
    const expected = JSON.parse(fs.readFileSync(SNAP, 'utf8'));
    for (const c of CASES) assert.deepStrictEqual(out[c.name], expected[c.name], `distinto en "${c.name}"`);
  });

  test('los botones llevan a la tarjeta del vendedor y la expanden', async () => {
    await render(CASES[0]);
    const r = await ctx.page.evaluate(() => {
      const expanded = []; const scrolled = [];
      const origExpand = window.expandSellerCard;
      const origScroll = Element.prototype.scrollIntoView;
      window.expandSellerCard = (n) => expanded.push(n);
      Element.prototype.scrollIntoView = function () { scrolled.push(this.id); };
      try {
        const card = document.getElementById('smart-purchase-card');
        const targets = [...card.querySelectorAll('[data-scroll-to]')].map(el => el.getAttribute('data-scroll-to'));
        card.querySelectorAll('[data-scroll-to]').forEach(el => el.click());
        const toResults = document.getElementById('btn-scroll-to-results');
        if (toResults) toResults.click();
        return { targets, expanded, scrolled, hasResultsBtn: !!toResults };
      } finally {
        window.expandSellerCard = origExpand;
        Element.prototype.scrollIntoView = origScroll;
      }
    });
    assert.ok(r.targets.length >= 2, 'hay botones de vendedor');
    assert.deepStrictEqual(r.expanded, r.targets, 'cada botón expande su vendedor');
    if (r.hasResultsBtn) assert.strictEqual(r.scrolled[r.scrolled.length - 1], 'results-grid');
  });
});
