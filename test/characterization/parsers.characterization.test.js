/**
 * Tests de CARACTERIZACIÓN: capturan la salida ACTUAL de las funciones que el escaneo usa
 * de verdad, tal como corren en el dashboard (con facade.js incluido). No dicen qué es
 * "correcto": dicen qué hace hoy. Si un cambio altera una salida, el test falla y muestra
 * el diff; si el cambio era intencional, se regenera con `npm run snapshots:update` y el
 * diff del snapshot se revisa en el PR.
 *
 * Historial de cambios intencionales:
 *  - C2 (etapa 1.2): "0 listados + bloqueado por envío" con knownForSaleCount=7 pasó de 1 a 7
 *    en viaWindow (la versión que llama scanner.js). viaDomain sigue en 1: el dominio no conoce ese dato.
 *  - Datos exactos 2.1 y 2.2: en groupListingsBySeller desaparece la tienda sin precio leído ('abc'), y ¥50 sigue en yenes.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { openDashboard } = require('../helpers/load-dashboard');

const FIXTURES = path.join(__dirname, '..', 'fixtures', 'release-pages');
const SNAP_DIR = path.join(__dirname, '__snapshots__');
const UPDATE = process.env.UPDATE_SNAPSHOTS === '1';

function matchSnapshot(name, actual) {
  const file = path.join(SNAP_DIR, `${name}.json`);
  const serialized = JSON.stringify(actual, null, 2) + '\n';
  if (UPDATE || !fs.existsSync(file)) {
    fs.mkdirSync(SNAP_DIR, { recursive: true });
    fs.writeFileSync(file, serialized);
    if (!UPDATE) console.log(`snapshot creado: ${path.relative(process.cwd(), file)}`);
    return;
  }
  assert.deepStrictEqual(actual, JSON.parse(fs.readFileSync(file, 'utf8')),
    `La salida de "${name}" cambió. Si es intencional: npm run snapshots:update`);
}

const html = (f) => fs.readFileSync(path.join(FIXTURES, f), 'utf8');

describe('caracterización: parsers y envío (salida actual)', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    // Estado determinista: país comprador fijo y caché de ASP vacío.
    await ctx.page.evaluate(() => {
      Object.keys(localStorage).filter(k => k.startsWith('discogs_asp_banner_')).forEach(k => localStorage.removeItem(k));
      const sel = document.getElementById('buyer-country');
      if (sel) {
        if (![...sel.options].some(o => o.value === 'Uruguay')) sel.add(new Option('Uruguay', 'Uruguay'));
        sel.value = 'Uruguay';
      }
      state.buyerCountry = 'Uruguay';
      state.verifiedShipping = {};
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  const runParse = (fixture, id, known) => ctx.page.evaluate(([h, relId, k]) => {
    const viaWindow = window.parseReleaseHTML(h, relId, 'Uruguay', k);       // lo que llama scanner.js:728
    const viaDomain = DiscogsParser.parseReleaseHTML(h, relId, 'Uruguay', null);
    return JSON.parse(JSON.stringify({ viaWindow, viaDomain }));
  }, [html(fixture), id, known]);

  test('parseReleaseHTML: página con 4 filas (EUR, UYU, JPY, no-envía)', async () => {
    matchSnapshot('parseReleaseHTML.with-listings', await runParse('with-listings.html', 111, 4));
  });

  test('parseReleaseHTML: 0 listados + aviso de bloqueo por envío (caso C2)', async () => {
    const out = await runParse('zero-listings-shipping-blocked.html', 222, 7);
    matchSnapshot('parseReleaseHTML.zero-listings-blocked', out);
  });

  test('parseReleaseHTML: "0 – 0 de 0" + aviso de envío = agotado, no bloqueado (Guaita EP)', async () => {
    const { viaWindow, viaDomain } = await runParse('zero-listings-exact-total.html', 333, 1);
    for (const out of [viaWindow, viaDomain]) {
      assert.strictEqual(out.totalWorldListings, 0);
      assert.strictEqual(out.unshippableCount, 0);
      assert.strictEqual(out.isBlockedByShipping, false);
      assert.strictEqual(out.hasShippingBlockNotice, false);
      assert.strictEqual(out.worldCountExact, true);
    }
  });

  test('caché de ASP precargado: umbral por listado y por vendedor (base para 2.2)', async () => {
    const out = await ctx.page.evaluate((h) => {
      const key = 'discogs_asp_banner_v12_montevideo_discos_uruguay';
      localStorage.setItem(key, JSON.stringify({ timestamp: Date.now(), hasBanner: true, threshold: { amount: 2000, currency: 'UYU', raw: 'cache' } }));
      const parsed = window.parseReleaseHTML(h, 111, 'Uruguay', 4);
      const perListing = parsed.listings.map(l => ({ seller: l.sellerName, aspBannerThreshold: l.thresholds.aspBannerThreshold || null }));
      const prev = state.allListings;
      state.allListings = parsed.listings;
      groupListingsBySeller();
      const perSeller = state.groupedSellers.map(s => ({ name: s.name, aspBannerThreshold: s.aspBannerThreshold, estimatedShipping: s.estimatedShipping, hasFreeShippingUnlocked: s.hasFreeShippingUnlocked }));
      state.allListings = prev;
      localStorage.removeItem(key);
      return JSON.parse(JSON.stringify({ perListing, perSeller }));
    }, html('with-listings.html'));
    matchSnapshot('asp-cache.seeded', out);
  });

  test('groupListingsBySeller: agrupa, deduplica y calcula totales', async () => {
    const out = await ctx.page.evaluate(() => {
      const prev = state.allListings;
      state.allListings = [
        { releaseId: 1, sellerName: 'vinylhaus', shipsFrom: 'Germany', priceVal: 42, currency: 'EUR', rating: 99.6, ratingCount: 12345 },
        { releaseId: 2, sellerName: 'vinylhaus', shipsFrom: 'Germany', priceVal: 30, currency: 'EUR' },
        { releaseId: 2, sellerName: 'vinylhaus', shipsFrom: 'Germany', priceVal: 25, currency: 'EUR' }, // duplicado más barato
        { releaseId: 3, sellerName: 'vinylhaus', shipsFrom: 'Germany', priceVal: 15, currency: 'EUR',
          thresholds: { aspBannerThreshold: { amount: 80, currency: 'EUR', raw: 'free shipping on orders over €80' } } },
        { releaseId: 1, sellerName: 'montevideo_discos', shipsFrom: 'Uruguay', priceVal: 1250, currency: 'UYU', isDirectFree: true },
        { releaseId: 4, sellerName: 'tokyo_jazz', shipsFrom: 'Japan', priceVal: 50, currency: 'JPY' },       // menos de ¥100: sigue en yenes
        { releaseId: 5, sellerName: '  ', shipsFrom: '', priceVal: 'abc', currency: 'USD' }                    // datos sucios
      ];
      groupListingsBySeller();
      const res = JSON.parse(JSON.stringify(state.groupedSellers));
      state.allListings = prev;
      return res;
    });
    matchSnapshot('groupListingsBySeller', out);
  });

  test('calculateSellerShipping: doméstico, UE-UE, internacional, umbral y envío gratis directo', async () => {
    const out = await ctx.page.evaluate(() => {
      const items = (n, price, extra = {}) => Array.from({ length: n }, (_, i) => ({ releaseId: i, priceVal: price, ...extra }));
      const cases = {
        domestic_1: [{ isDomestic: true, currency: 'USD' }, items(1, 10)],
        domestic_3: [{ isDomestic: true, currency: 'USD' }, items(3, 10)],
        eu_to_eu_2: [{ isEUToEU: true, currency: 'EUR' }, items(2, 20)],
        intl_1_usd: [{ currency: 'USD' }, items(1, 10)],
        intl_5_eur: [{ currency: 'EUR' }, items(5, 10)],
        intl_2_gbp: [{ currency: 'GBP' }, items(2, 10)],
        threshold_not_reached: [{ currency: 'EUR', aspBannerThreshold: { amount: 100, currency: 'EUR' } }, items(2, 30)],
        threshold_reached: [{ currency: 'EUR', aspBannerThreshold: { amount: 100, currency: 'EUR' } }, items(4, 30)],
        threshold_other_currency: [{ currency: 'EUR', freeShippingThreshold: { amount: 100, currency: 'USD' } }, items(3, 35)],
        all_direct_free: [{ currency: 'USD' }, items(2, 10, { isDirectFree: true })],
        empty: [{ currency: 'USD' }, []]
      };
      return Object.fromEntries(Object.entries(cases).map(([k, [seller, list]]) =>
        [k, Number(calculateSellerShipping(seller, list).toFixed(4))]));
    });
    matchSnapshot('calculateSellerShipping', out);
  });
});
