/**
 * Un análisis guardado se puede reabrir o seguir hasta 6 horas después de leer sus datos: es lo que piden los términos de la
 * API de Discogs. Antes eran 48 horas el terminado y 12 el cortado, y la cuenta volvía a empezar al cambiar de país o al
 * actualizar una tienda, así que uno viejo podía parecer recién hecho.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');
const { cacheRepository } = require('../../discogs-match-extension/js/infrastructure/cache-repository');

const VERSION = cacheRepository.SCAN_DATA_VERSION, HOUR = 3600e3;
const OLD = 'Los datos de tu último análisis ya tienen más de 6 horas y los precios pueden haber cambiado. Hacé uno nuevo: tu lista y tus favoritos siguen igual.';

/** Lo guardado antes de abrir la app. finished y cut: hace cuántas horas se guardó y, si es otra, se leyó cada análisis. */
const seed = ({ finished, cut }) => `(() => {
  const wants = [1, 2, 3, 4, 5, 6].map(id => ({ id, title: 'Disco ' + id, artist: 'Banda ' + id }));
  const allListings = [1, 3].map(r => ({ releaseId: r, listingId: '10' + r, sellerName: 'tienda-uno', sellerId: 55, shipsFrom: 'Germany', currency: 'EUR', priceVal: 20, shippingVal: 8,
    mediaCondition: 'Near Mint (NM or M-)', sleeveCondition: 'Near Mint (NM or M-)', rating: 99, ratingCount: 10, thresholds: {} }));
  localStorage.setItem('buyer_country', 'Uruguay');
  localStorage.setItem('discogs_username', 'tester');
  localStorage.setItem('discogs_oauth', JSON.stringify({ username: 'tester', session: 'de-prueba' }));
  localStorage.setItem('discogs_wants_cache_tester', JSON.stringify(wants));
  const base = ([saved, read]) => ({ version: ${VERSION}, timestamp: Date.now() - saved * ${HOUR}, ...(read ? { readAt: Date.now() - read * ${HOUR} } : {}), username: 'tester', wants, allListings });
  const finished = ${JSON.stringify(finished || null)}, cut = ${JSON.stringify(cut || null)}, data = {};
  if (finished) data.discogs_completed_scan_tester = { ...base(finished), scanCountry: 'Uruguay', buyerCountry: 'Uruguay',
    groupedSellers: [{ name: 'tienda-uno', listings: allListings, shipsFrom: 'Germany', currency: 'EUR', rating: 99 }] };
  if (cut) data.scan_session = { ...base(cut), currentIndex: 2 };
  chrome.storage.local.set(data);
})()`;
const look = (page) => page.evaluate((old) => {
  const vis = id => getComputedStyle(document.getElementById(id)).display !== 'none';
  return { offer: vis('restore-offer-strip'), resume: vis('resume-modal'), told: [...document.querySelectorAll('.toast-item')].filter(x => x.textContent.includes(old)).length };
}, OLD);

describe('un análisis guardado vence a las 6 horas de leer sus datos', () => {
  for (const [name, saved, expected] of [
    ['terminado hace 5 h 50 min: se ofrece', { finished: [5.83] }, { offer: true, resume: false, told: 0 }],
    ['terminado hace 6 h 10 min: no se ofrece, y se explica', { finished: [6.17] }, { offer: false, resume: false, told: 1 }],
    ['terminado hace una hora con datos de hace 7: tampoco', { finished: [1, 7] }, { offer: false, resume: false, told: 1 }],
    ['cortado hace 5 h 50 min: se puede seguir', { cut: [5.83] }, { offer: false, resume: true, told: 0 }],
    ['cortado hace 6 h 10 min: no, y se explica', { cut: [6.17] }, { offer: false, resume: false, told: 1 }],
    ['cortado hace una hora con datos de hace 7: tampoco', { cut: [1, 7] }, { offer: false, resume: false, told: 1 }],
    ['vencidos los dos: se explica una sola vez', { finished: [30], cut: [8] }, { offer: false, resume: false, told: 1 }],
    ['sin nada guardado: no dice nada', {}, { offer: false, resume: false, told: 0 }]
  ]) test(name, async () => {
    const ctx = await openDashboard({ mode: 'extension', initScript: seed(saved), settleMs: 1000 });
    try {
      assert.deepStrictEqual(await look(ctx.page), expected);
      assert.deepStrictEqual(ctx.errors, []);
      if (!expected.told) return;
      // La lista de deseos queda a la vista para analizar de nuevo, y al volver a abrir la app no se repite.
      assert.strictEqual(await ctx.page.evaluate(() => getComputedStyle(document.getElementById('wantlist-manager')).display !== 'none'), true);
      const told = await ctx.page.evaluate(() => localStorage.getItem('expired_scan_told'));
      await ctx.page.evaluate(() => { document.querySelectorAll('.toast-item').forEach(x => x.remove()); });
      await ctx.page.evaluate(async () => { scanExpiredTold = false; await getSavedCompletedScan('tester'); checkScanSession(); });
      await ctx.page.waitForTimeout(100);
      assert.ok(Number(told) > 0);
      assert.strictEqual((await look(ctx.page)).told, 0);
    } finally { await ctx.close(); }
  });
});

describe('la edad se cuenta desde que se leyó el dato más viejo', () => {
  let ctx, page;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    page = ctx.page;
    await page.evaluate((HOUR) => {
      DiscogsOAuth.isConnected = () => true;
      window.adoptDiscogsAccountCountry = async () => {};
      window.loadSellerShippingPolicies = async () => {};
      window.verifyDisplayedSellersAsp = () => {};
      const L = (id) => ({ releaseId: id, listingId: 'x' + id, sellerName: 'tienda-uno', sellerId: 1, shipsFrom: 'France', currency: 'EUR', priceVal: 20, shippingVal: 8,
        mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 10, thresholds: {} });
      const el = document.getElementById('buyer-country');
      if ([...el.options].every(o => o.value !== 'Uruguay')) el.add(new Option('Uruguay', 'Uruguay'));
      el.value = state.buyerCountry = 'Uruguay';
      state.username = 'tester';
      state.wants = Array.from({ length: 9 }, (_, i) => ({ id: i + 1, title: 'Disco ' + (i + 1), artist: 'A' }));
      const get = (key) => new Promise(done => chrome.storage.local.get([key], r => done(r[key])));
      // Hace cuántas horas (con un decimal) dicen los datos guardados que se guardaron y se leyeron.
      const ago = (at) => (at ? Math.round((Date.now() - at) / HOUR * 10) / 10 : at);
      window.dates = async (key = 'discogs_completed_scan_tester') => { const d = await get(key); return d && { saved: ago(d.timestamp), read: ago(d.readAt) }; };
      // Un análisis donde cached dice hace cuántas horas se había leído cada disco (los demás se leen ahora).
      const real = window.scanSingleRelease;
      window.scan = async (cached = {}, midway = null) => {
        for (const w of state.wants) {
          await new Promise(done => chrome.storage.local.set({ [`release_${w.id}_uruguay`]: { timestamp: Date.now() - (cached[w.id] || 0) * HOUR, version: cacheRepository.SCAN_DATA_VERSION, listings: [L(w.id)], totalWorldListings: 1 } }, done));
        }
        let calls = 0;
        window.scanUsesCache = () => true;
        window.scanSingleRelease = async (...args) => { if (++calls === 5 && midway) await midway(); return real(...args); };
        await startMarketplaceScan(0);
      };
    }, HOUR);
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('todo recién leído: guardado y leído ahora', async () => {
    assert.deepStrictEqual(await page.evaluate(async () => { await scan(); return dates(); }), { saved: 0, read: 0 });
  });

  test('si aprovecha lo leído hace un rato, cuenta desde lo más viejo', async () => {
    assert.deepStrictEqual(await page.evaluate(async () => { await scan({ 2: 1.5, 7: 4 }); return dates(); }), { saved: 0, read: 4 });
  });

  test('cambiar los ajustes o releer un disco no lo rejuvenece', async () => {
    const r = await page.evaluate(async (HOUR) => {
      state.scanFinishedAt = Date.now() - 3 * HOUR; state.scanReadAt = Date.now() - 5 * HOUR;
      repaintAfterSettings();
      const settings = await dates();
      await rescanReleases([state.wants[0]]);
      return { settings, rescan: await dates() };
    }, HOUR);
    assert.deepStrictEqual(r, { settings: { saved: 3, read: 5 }, rescan: { saved: 3, read: 5 } });
  });

  test('uno restaurado conserva sus fechas', async () => {
    const r = await page.evaluate(async (HOUR) => {
      await scan();
      const data = await cacheRepository.getCompletedScan('tester');
      await restoreCompletedScanIfAvailable('tester', { ...data, timestamp: Date.now() - 2 * HOUR, readAt: Date.now() - 4 * HOUR });
      saveCompletedScanResults();
      const dated = await dates();
      // Los que guardó la versión de antes de esta cuenta no traen readAt: vale la fecha en que se guardaron.
      await restoreCompletedScanIfAvailable('tester', { ...data, timestamp: Date.now() - 2 * HOUR, readAt: undefined });
      saveCompletedScanResults();
      return { dated, undated: await dates() };
    }, HOUR);
    assert.deepStrictEqual(r, { dated: { saved: 2, read: 4 }, undated: { saved: 2, read: 2 } });
  });

  test('cancelar uno nuevo deja las fechas del que había', async () => {
    const r = await page.evaluate(async (HOUR) => {
      await scan();
      state.scanFinishedAt = Date.now() - 1 * HOUR; state.scanReadAt = Date.now() - 2 * HOUR;
      await scan({}, async () => { cancelScan(); });
      saveCompletedScanResults();
      return dates();
    }, HOUR);
    assert.deepStrictEqual(r, { saved: 1, read: 2 });
  });

  test('el que se corta guarda desde cuándo son sus datos, y al seguirlo la cuenta no vuelve a empezar', async () => {
    const r = await page.evaluate(async (HOUR) => {
      let cut;
      await scan({ 1: 3 }, async () => { cut = await dates('scan_session'); });
      const wants = state.wants, allListings = state.allListings.slice(0, 3);
      restoreSessionAndResume({ username: 'tester', wants, allListings, currentIndex: 2, timestamp: Date.now() - HOUR, readAt: Date.now() - 5 * HOUR });
      while (!state.isScanning) await new Promise(done => setTimeout(done, 10));
      while (state.isScanning || state.scanUnfinished) await new Promise(done => setTimeout(done, 50));
      return { cut, resumed: await dates() };
    }, HOUR);
    assert.deepStrictEqual(r, { cut: { saved: 0, read: 3 }, resumed: { saved: 0, read: 5 } });
    assert.deepStrictEqual(ctx.errors, []);
  });
});
