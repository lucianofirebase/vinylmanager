/**
 * Prueba de carga (smoke test) del dashboard.
 * Verifica que los ~35 scripts de dashboard.html cargan sin errores y que las
 * funciones globales de las que depende el escaneo existen Y se pueden ejecutar.
 *
 * Correr: npm run smoke   (o: node --test test/smoke/)
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

// Funciones globales que el flujo de escaneo usa de verdad (ver CLAUDE.md, "Qué corre de verdad").
const REQUIRED_GLOBALS = [
  'ListingPrice', 'startMarketplaceScan', 'loadWantlist', 'parseReleaseHTML', 'groupListingsBySeller',
  'calculateSellerShipping', 'getCachedAspBanner', 'setCachedAspBanner',
  'parseFreeShippingThresholds', 'renderResults', 'renderSmartPurchase',
  'formatPrice', 'renderWantsListInManager',
  'DiscogsParser', 'ShippingEngine', 'CurrencyService', 'FilterEngine', 'LocalMatcher', 'OptimizerService', 'ScanPlan', 'WantlistSync'
];

// Mensajes de consola conocidos y aceptados (no son fallos de la app).
const IGNORED_CONSOLE = [
  /Failed to load resource/i,   // bloqueamos toda la red externa a propósito
  /net::ERR_FAILED/i,
  /ERR_BLOCKED_BY_CLIENT/i,
  /\[DirectFetch\] Proxy CORS falló: Failed to fetch/ // modo web: intenta red, el test la bloquea
];

for (const mode of ['extension', 'web']) {
  describe(`dashboard.html carga sin errores (modo ${mode})`, () => {
    let ctx;
    before(async () => { ctx = await openDashboard({ mode }); });
    after(async () => { if (ctx) await ctx.close(); });

    test('ningún error de JavaScript no capturado', () => {
      assert.deepStrictEqual(ctx.errors, [], `Errores de página:\n${ctx.errors.join('\n')}`);
    });

    test('ningún script local referenciado falta en disco', () => {
      const missingScripts = ctx.missingFiles.filter(f => f.endsWith('.js') || f.endsWith('.css'));
      assert.deepStrictEqual(missingScripts, []);
    });

    test('ningún console.error inesperado', () => {
      const unexpected = ctx.consoleErrors.filter(m => !IGNORED_CONSOLE.some(rx => rx.test(m)));
      assert.deepStrictEqual(unexpected, [], `console.error inesperados:\n${unexpected.join('\n')}`);
    });

    test('existen las funciones globales clave', async () => {
      const missing = await ctx.page.evaluate((names) =>
        names.filter(n => typeof window[n] === 'undefined'), REQUIRED_GLOBALS);
      assert.deepStrictEqual(missing, [], `Faltan globales: ${missing.join(', ')}`);
    });

    test('el caché de ASP se puede escribir y leer (regresión 2ef040a → 2b419ee)', async () => {
      const result = await ctx.page.evaluate(() => {
        const thr = { amount: 100, currency: 'EUR', raw: 'smoke' };
        setCachedAspBanner('smoke_seller', 'Uruguay', thr);
        const hit = getCachedAspBanner('smoke_seller', 'Uruguay');
        setCachedAspBanner('smoke_seller_none', 'Uruguay', null);
        const verifiedNone = getCachedAspBanner('smoke_seller_none', 'Uruguay');
        const miss = getCachedAspBanner('never_seen_seller', 'Uruguay');
        return { hitAmount: hit && hit.amount, verifiedNone, miss: miss === undefined };
      });
      assert.deepStrictEqual(result, { hitAmount: 100, verifiedNone: null, miss: true });
    });

    test('agrupar vendedores y calcular envío no tira excepciones', async () => {
      const out = await ctx.page.evaluate(() => {
        const prev = state.allListings;
        state.allListings = [
          { releaseId: 1, sellerName: 'smoke_a', shipsFrom: 'Germany', priceVal: 10, currency: 'EUR' },
          { releaseId: 2, sellerName: 'smoke_a', shipsFrom: 'Germany', priceVal: 12, currency: 'EUR' },
          { releaseId: 1, sellerName: 'smoke_b', shipsFrom: 'Uruguay', priceVal: 900, currency: 'UYU' }
        ];
        groupListingsBySeller();
        const res = state.groupedSellers.map(s => ({ name: s.name, matchCount: s.matchCount }));
        state.allListings = prev;
        return res;
      });
      assert.deepStrictEqual(out, [{ name: 'smoke_a', matchCount: 2 }, { name: 'smoke_b', matchCount: 1 }]);
    });
  });
}
