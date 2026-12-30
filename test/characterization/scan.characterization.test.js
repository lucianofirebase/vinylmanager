/**
 * Caracterización de startMarketplaceScan (scanner.js), base para partirla en la etapa 3.2.
 * scanSingleRelease se reemplaza por resultados fijos (sin red, isFromCache: sin pausas ni
 * estimaciones dependientes del reloj). Captura lotes, mutaciones de los discos, ofertas,
 * vendedores agrupados, sesión guardada y estado final de la interfaz.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { openDashboard } = require('../helpers/load-dashboard');

const SNAP = path.join(__dirname, '__snapshots__', 'startMarketplaceScan.json');
const UPDATE = process.env.UPDATE_SNAPSHOTS === '1';

const L = (releaseId, sellerName, shipsFrom, currency, priceVal, mediaCondition) => ({
  releaseId, sellerName, shipsFrom, currency, priceVal, shippingVal: 0, mediaCondition,
  mediaCondClass: mediaCondition.replace('+', 'plus'), sleeveCondition: 'VG+',
  listingUrl: `https://www.discogs.com/sell/item/${releaseId}${sellerName.length}`, listingId: `${releaseId}${sellerName.length}`,
  rating: 99.5, ratingCount: 100, thresholds: {}
});

const WANTS = [1, 2, 3, 4, 5, 6, 7, 8].map(id => ({
  id, title: `Disco ${id}`, artist: `Artista ${id}`, isPriority: id === 5 || id === 7,
  forSaleCount: id === 4 ? 3 : (id === 8 ? 0 : 1)
}));

// Resultado de scanSingleRelease por releaseId.
const RESULTS = {
  1: { listings: [L(1, 'vinylhaus', 'Germany', 'EUR', 40, 'NM'), L(1, 'ny_records', 'United States', 'USD', 25, 'VG+')], totalWorldListings: 5,
       communityStats: { wantCount: 120, haveCount: null, lowPrice: '$20', highPrice: null, ratingValue: '4.5', catalogNumber: 'ABC-1', recordLabel: 'Sello' } },
  2: { listings: [L(2, 'vinylhaus', 'Germany', 'EUR', 30, 'VG+')], totalWorldListings: 1 },
  3: { listings: [L(3, 'ny_records', 'United States', 'USD', 18, 'NM')] },
  4: { listings: [], totalWorldListings: 1, hasShippingBlockNotice: true, unshippableLocations: ['Japan'] },
  5: { listings: [L(5, 'london_wax', 'United Kingdom', 'GBP', 22, 'NM'), L(5, 'vinylhaus', 'Germany', 'EUR', 35, 'VG+')], totalWorldListings: 4, unshippableCount: 2 },
  6: { listings: [L(6, 'ny_records', 'United States', 'USD', 12, 'M')], isBlockedByShipping: true },
  7: { listings: [L(7, 'madrid_vinilos', 'Spain', 'EUR', 35, 'NM')], communityStats: { wantCount: 0, haveCount: 9 } },
  8: { listings: [] }
};

const CASES = [
  { name: 'completo', opts: { rateLimitAt: 2 } },
  { name: 'reanudar', opts: { startIndex: 4, seedListings: [L(1, 'vinylhaus', 'Germany', 'EUR', 40, 'NM')] } },
  { name: 'cancelar', opts: { cancelAt: 3 } },
  { name: 'sesion-expirada', opts: { throwAt: 6 } },
  { name: 'sin-resultados', opts: { empty: true } }
];

describe('caracterización: startMarketplaceScan', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('sin país o sin cuenta conectada no escanea y avisa; con ambos escanea', async () => {
    const r = await ctx.page.evaluate(async () => {
      const alerts = []; let calls = 0;
      window.alert = (m) => alerts.push(String(m));
      window.openSettingsModal = () => {};
      window.saveScanSession = () => {}; window.clearScanSession = () => {}; window.saveCompletedScanResults = () => {};
      window.loadSellerShippingPolicies = async () => {}; window.verifyDisplayedSellersAsp = () => {};
      window.scanSingleRelease = async () => { calls++; return { isFromCache: true, listings: [] }; };
      state.wants = [{ id: 1, title: 'x' }];
      const sel = document.getElementById('buyer-country');
      const run = async (country, connected) => {
        if (country && ![...sel.options].some(o => o.value === country)) sel.add(new Option(country, country));
        sel.value = country; localStorage.removeItem('buyer_country');
        DiscogsOAuth.isConnected = () => connected;
        const before = calls; await startMarketplaceScan(0);
        return { scanned: calls - before, isScanning: state.isScanning };
      };
      const noCountry = await run('', true);
      const noAccount = await run('Uruguay', false);
      const ok = await run('Uruguay', true);
      return { noCountry, noAccount, ok, alerts };
    });
    assert.deepStrictEqual(r.noCountry, { scanned: 0, isScanning: false });
    assert.deepStrictEqual(r.noAccount, { scanned: 0, isScanning: false });
    assert.strictEqual(r.ok.scanned, 1, 'con país y cuenta conectada escanea');
    // Ya no hay token personal: la única forma es la cuenta conectada ("Conectar con Discogs").
    assert.deepStrictEqual(r.alerts, ['Por favor seleccioná tu país de destino antes de escanear.', 'Conectá tu cuenta de Discogs antes de escanear: en Ajustes, tocá "Conectar con Discogs".']);
  });

  test('lotes, discos, ofertas, vendedores, sesión e interfaz por escenario', async () => {
    const out = {};
    for (const c of CASES) {
      out[c.name] = await ctx.page.evaluate(async ([wants, results, opts]) => {
        const rec = { calls: [], sessions: [], cleared: 0, completedSaves: 0, alerts: [], toasts: [], policies: [], radar: [], resumeOffered: 0 };
        Object.keys(localStorage).filter(k => k.startsWith('discogs_asp_banner_')).forEach(k => localStorage.removeItem(k));
        // Cuenta conectada; los pedidos firmados fallan como cualquier pedido a la red en el arnés (bloqueada).
        DiscogsOAuth.isConnected = () => true;
        DiscogsOAuth.fetchApi = async () => { throw new TypeError('Failed to fetch'); };
        window.alert = (m) => rec.alerts.push(String(m).split('\n')[0]);
        window.showToast = (m, type) => rec.toasts.push([type, m]);
        const realOpen = window.openScanPanel, realClose = window.closeScanPanel;
        window.openScanPanel = (hint) => { rec.radar.push('start'); realOpen(hint); };
        window.closeScanPanel = (opts) => { rec.radar.push('stop'); realClose(opts); };
        // Contadores sin animación (0,8 s): se compara el valor final, no uno a mitad de camino.
        window.animateCounter = (id, from, to) => { const el = document.getElementById(id); if (el) el.textContent = I18n.formatNumber(to); };
        window.closeAllProxyTabs = () => {};
        window.saveScanSession = (i) => rec.sessions.push(i);
        window.clearScanSession = () => { rec.cleared++; };
        window.checkScanSession = () => { rec.resumeOffered++; };
        window.saveCompletedScanResults = () => { rec.completedSaves++; };
        window.loadSellerShippingPolicies = async (sellers, country) => { rec.policies.push([sellers.map(s => s.name), country]); };
        window.verifyDisplayedSellersAsp = () => {};
        window.scanSingleRelease = async (item, index, total, timeEst) => {
          rec.calls.push([item.id, index, total, timeEst]);
          if (opts.rateLimitAt === item.id) state.rateLimitTriggered = true;
          if (opts.cancelAt === item.id) state.cancelRequested = true;
          if (opts.throwAt === item.id) { const e = new Error('Session expired'); e.isSessionExpired = true; throw e; }
          const r = opts.empty ? { listings: [] } : (results[item.id] || { listings: [] });
          return { isFromCache: true, ...JSON.parse(JSON.stringify(r)) };
        };

        const sel = document.getElementById('buyer-country');
        if (![...sel.options].some(o => o.value === 'Uruguay')) sel.add(new Option('Uruguay', 'Uruguay'));
        sel.value = 'Uruguay';
        state.buyerCountry = 'Uruguay';
        state.username = 'tester';
        state.verifiedShipping = {};
        state.cancelRequested = false;
        state.expandedSellers = new Set();
        state.sellerCurrentPages = new Map();
        state.wants = JSON.parse(JSON.stringify(wants));
        state.allListings = JSON.parse(JSON.stringify(opts.seedListings || []));
        state.groupedSellers = [];

        await startMarketplaceScan(opts.startIndex || 0);

        const disp = (id) => { const el = document.getElementById(id); return el ? el.style.display : null; };
        return {
          calls: rec.calls,
          sessions: rec.sessions,
          cleared: rec.cleared,
          completedSaves: rec.completedSaves,
          alerts: rec.alerts,
          toasts: rec.toasts,
          policies: rec.policies,
          radar: rec.radar,
          resumeOffered: rec.resumeOffered,
          wants: state.wants.map(w => {
            const o = {};
            for (const k of ['id', 'isPriority', 'forSaleCount', 'totalWorldListings', 'unshippableCount', 'unshippableLocations',
              'hasShippingBlockNotice', 'isBlockedByShipping', 'wantCount', 'haveCount', 'lowPrice', 'highPrice', 'ratingValue',
              'catalogNumber', 'recordLabel']) if (w[k] !== undefined) o[k] = w[k];
            return o;
          }),
          listings: state.allListings.map(l => `${l.releaseId}:${l.sellerName}`),
          sellers: state.groupedSellers.map(s => `${s.name}:${s.listings.length}:${Math.round((s.totalPrice || 0) * 100) / 100}`),
          ui: {
            isScanning: state.isScanning,
            app: currentAppView,
            startDisabled: startScanBtn.disabled,
            loadDisabled: loadWantsBtn.disabled,
            filtersDisabled: filterMinMatches.disabled,
            metricSellers: document.getElementById('metric-sellers-count')?.textContent ?? null,
            metricMatches: document.getElementById('metric-matches-count')?.textContent ?? null,
            display: Object.fromEntries(['results-grid', 'wantlist-manager', 'empty-state', 'tab-navigation', 'filter-toolbar'].map(id => [id, disp(id)]))
          }
        };
      }, [WANTS, RESULTS, c.opts]);
    }

    if (UPDATE || !fs.existsSync(SNAP)) {
      fs.writeFileSync(SNAP, JSON.stringify(out, null, 2) + '\n');
      return;
    }
    const expected = JSON.parse(fs.readFileSync(SNAP, 'utf8'));
    for (const c of CASES) {
      for (const k of Object.keys(expected[c.name])) {
        assert.deepStrictEqual(out[c.name][k], expected[c.name][k], `"${k}" distinto en "${c.name}"`);
      }
    }
  });
});
