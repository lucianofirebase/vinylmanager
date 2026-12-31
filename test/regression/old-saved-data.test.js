/**
 * Lo que guardó una versión anterior de la app tiene valores inventados (VG+, 100 %, 0) que no se distinguen de los
 * reales. Al abrir la versión nueva se descarta: el análisis terminado, el que quedó a medias, las copias guardadas de
 * cada disco y las fotos de "Qué cambió". Favoritos, ajustes, lista de deseos y conexión no se tocan.
 */
const { test, describe } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');
const { CacheRepository } = require('../../discogs-match-extension/js/infrastructure/cache-repository');

const CURRENT = new CacheRepository().SCAN_DATA_VERSION;

const KEEP = {
  discogs_username: 'tester', buyer_country: 'Uruguay', display_currency: 'EUR', filter_min_rating: '98', use_scan_cache: 'true',
  vsm_budget: '{"amount":120}', discogs_priority_ids_tester: '["2"]', custom_rate_UYU: '41',
  discogs_oauth: JSON.stringify({ username: 'tester', session: 'de-prueba' })
};

/** Guarda, antes de que arranque la app, lo que dejó una versión con `version` (undefined = la de antes de esta tarea). */
const seed = (version, { session = false, scan = true } = {}) => `(() => {
  if (sessionStorage.getItem('sembrado')) return;
  sessionStorage.setItem('sembrado', '1');
  const version = ${JSON.stringify(version)}, at = Date.now() - 3600e3;
  Object.entries(${JSON.stringify(KEEP)}).forEach(([k, v]) => localStorage.setItem(k, v));
  const wants = [1, 2, 3].map(id => ({ id, title: 'Disco ' + id, artist: 'A', isPriority: id === 2, media: [{ name: 'Vinyl', qty: '2' }], dateAdded: '2024-01-0' + id,
    wantCount: 7, haveCount: 9, forSaleCount: 5, totalWorldListings: 5, unshippableCount: 5, unshippableLocations: ['Japan'], isBlockedByShipping: true }));
  localStorage.setItem('discogs_wants_cache_tester', JSON.stringify(wants));
  localStorage.setItem('shippingPolicy:55:uruguay', JSON.stringify({ timestamp: at, data: { status: 'success', methods: [] } }));
  const L = (r, id) => ({ releaseId: r, listingId: id, sellerName: 'uno', sellerId: 55, shipsFrom: 'Germany', currency: 'EUR', priceVal: 20, shippingVal: 0,
    mediaCondition: 'Very Good Plus (VG+)', sleeveCondition: 'Very Good Plus (VG+)', rating: 100, ratingCount: 10, thresholds: {} });
  const allListings = [L(1, '101'), L(2, '201')];
  const scan = { version, timestamp: at, username: 'tester', scanCountry: 'Uruguay', buyerCountry: 'Uruguay', wants, allListings,
    groupedSellers: [{ name: 'uno', listings: allListings, shipsFrom: 'Germany', currency: 'EUR', rating: 100 }] };
  const photo = { at, country: 'Uruguay', records: {} };
  const data = { release_1_uruguay: { version: version || 6, timestamp: at, worldCountExact: true, totalWorldListings: 1, listings: [L(1, '101')] },
    release_9_france: { version: version || 6, timestamp: at, listings: [] },
    discogs_scan_snapshots_tester: { version, prev: photo, last: photo }, discogs_account_country: { country: 'Uruguay' } };
  if (${scan}) Object.assign(data, { discogs_completed_scan_tester: scan, discogs_completed_scan_last: scan, discogs_completed_scan_otra: { ...scan, username: 'otra' } });
  if (${session}) data.scan_session = { version, timestamp: at, username: 'tester', currentIndex: 0, wants, allListings };
  chrome.storage.local.set(data);
})()`;

const open = (version, opts) => openDashboard({ mode: 'extension', initScript: seed(version, opts), settleMs: 1500 });
const stored = (page) => page.evaluate(async () => Object.keys(await chrome.storage.local.get(null)).sort());
const visible = (page, sel) => page.evaluate((s) => { const el = document.querySelector(s); return !!el && getComputedStyle(el).display !== 'none'; }, sel);
const toasts = (page) => page.evaluate(() => [...document.querySelectorAll('.toast-container .toast-item')].map(el => el.textContent.replace(/\s+/g, ' ').trim()));

describe('datos guardados por una versión anterior', () => {
  test('el análisis viejo no se ofrece, se borra y se pide uno nuevo', async () => {
    const ctx = await open(undefined);
    try {
      assert.strictEqual(await visible(ctx.page, '#restore-offer-strip'), false, 'no ofrece restaurarlo');
      assert.strictEqual(await visible(ctx.page, '#wantlist-manager'), true, 'queda en la lista de deseos, lista para analizar');
      assert.deepStrictEqual(await stored(ctx.page), ['discogs_account_country']);
      assert.strictEqual(await ctx.page.evaluate(() => localStorage.getItem('shippingPolicy:55:uruguay')), null);
      assert.ok((await toasts(ctx.page)).some(x => /Hacé uno nuevo/.test(x)), 'dice por qué hay que analizar de nuevo');
      assert.deepStrictEqual(ctx.errors, []);
    } finally { await ctx.close(); }
  });

  test('el que quedó a medias tampoco se retoma', async () => {
    const ctx = await open(undefined, { session: true, scan: false });
    try {
      assert.strictEqual(await visible(ctx.page, '#resume-modal'), false);
      assert.ok(!(await stored(ctx.page)).includes('scan_session'));
      assert.ok((await toasts(ctx.page)).some(x => /Hacé uno nuevo/.test(x)));
    } finally { await ctx.close(); }
  });

  test('favoritos, ajustes, lista y conexión quedan igual', async () => {
    const ctx = await open(undefined, { session: true });
    try {
      const r = await ctx.page.evaluate((keys) => ({
        kept: Object.fromEntries(keys.map(k => [k, localStorage.getItem(k)])), account: DiscogsOAuth.getUsername(),
        wants: state.wants.map(w => [w.id, w.isPriority, w.media.length, w.dateAdded, w.wantCount, w.haveCount])
      }), Object.keys(KEEP));
      assert.deepStrictEqual(r.kept, KEEP);
      assert.strictEqual(r.account, 'tester');
      assert.deepStrictEqual(r.wants, [[1, false, 1, '2024-01-01', 7, 9], [2, true, 1, '2024-01-02', 7, 9], [3, false, 1, '2024-01-03', 7, 9]]);
    } finally { await ctx.close(); }
  });

  test('los discos no siguen marcados "no envía" por la lectura vieja: quedan sin verificar', async () => {
    const ctx = await open(undefined);
    try {
      const r = await ctx.page.evaluate(() => {
        const c = classifyWantlistAvailability(state.wants, [], 'Uruguay');
        return { blocked: c.wantsBlockedByShipping.length, soldOut: c.wantsTrulyUnavailable.length, unverified: c.wantsUnverified.length };
      });
      assert.deepStrictEqual(r, { blocked: 0, soldOut: 0, unverified: 3 });
    } finally { await ctx.close(); }
  });

  test('el aviso sale una sola vez', async () => {
    const ctx = await open(undefined);
    try {
      await ctx.page.reload();
      await ctx.page.waitForTimeout(1200);
      assert.deepStrictEqual((await toasts(ctx.page)).filter(x => /Hacé uno nuevo/.test(x)), []);
    } finally { await ctx.close(); }
  });

  test('lo guardado por esta versión se conserva', async () => {
    const ctx = await open(CURRENT, { session: true });
    try {
      assert.strictEqual(await visible(ctx.page, '#restore-offer-strip'), true);
      assert.strictEqual(await visible(ctx.page, '#resume-modal'), true);
      assert.strictEqual((await stored(ctx.page)).length, 8);
      assert.deepStrictEqual((await toasts(ctx.page)).filter(x => /Hacé uno nuevo/.test(x)), []);
      assert.ok(await ctx.page.evaluate(() => cacheRepository.getScanSnapshots('tester').then(s => s && s.last)), 'sigue la foto para "Qué cambió"');
    } finally { await ctx.close(); }
  });

  test('las copias viejas de un disco se vuelven a leer en Discogs', async () => {
    const ctx = await open(CURRENT, { scan: false });
    try {
      const r = await ctx.page.evaluate(async (current) => {
        const read = async (version) => {
          const { release_1_uruguay } = await chrome.storage.local.get('release_1_uruguay');
          await chrome.storage.local.set({ release_1_uruguay: { ...release_1_uruguay, version, timestamp: Date.now() - 60000 } });
          let live = 0;
          window.fetchThroughTab = fetchThroughTab = async () => { live++; throw new Error('sin red'); };
          const res = await scanSingleRelease({ id: 1, title: 'Disco', artist: 'A' }, 0, 1, '').catch(() => null);
          return { live: live > 0, fromCache: !!(res && res.isFromCache) };
        };
        document.getElementById('buyer-country').value = 'Uruguay';
        return { old: await read(6), now: await read(current) };
      }, CURRENT);
      assert.deepStrictEqual(r, { old: { live: true, fromCache: false }, now: { live: false, fromCache: true } });
    } finally { await ctx.close(); }
  });

  test('"Qué cambió" no compara contra una lectura vieja', async () => {
    const ctx = await open(CURRENT, { scan: false });
    try {
      const r = await ctx.page.evaluate(async () => {
        const photo = { at: Date.now() - 3600e3, country: 'Uruguay', records: {} };
        await chrome.storage.local.set({ discogs_scan_snapshots_tester: { prev: photo, last: photo } });
        const old = await cacheRepository.getScanSnapshots('tester');
        await cacheRepository.saveScanSnapshots('tester', { prev: null, last: photo });
        return { old, now: (await cacheRepository.getScanSnapshots('tester')).last.country };
      });
      assert.deepStrictEqual(r, { old: null, now: 'Uruguay' });
    } finally { await ctx.close(); }
  });

  test('si el análisis de la cuenta es viejo, no se usa el último de otra cuenta', async () => {
    const ctx = await open(CURRENT, { scan: false });
    try {
      assert.strictEqual(await ctx.page.evaluate(async (current) => {
        await chrome.storage.local.set({ discogs_completed_scan_tester: { username: 'tester' }, discogs_completed_scan_last: { version: current, username: 'otra' } });
        return cacheRepository.getCompletedScan('tester');
      }, CURRENT), null);
    } finally { await ctx.close(); }
  });
});
