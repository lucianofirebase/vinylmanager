/** "Qué cambió desde el último escaneo": aparece tras el segundo escaneo, marca las tiendas y vuelve al restaurar. */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('novedades entre escaneos', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      DiscogsOAuth.isConnected = () => true;
      window.adoptDiscogsAccountCountry = async () => {};
      window.closeAllProxyTabs = () => {};
      window.loadSellerShippingPolicies = async () => {};
      window.verifyDisplayedSellersAsp = () => {};
      localStorage.setItem('buyer_country', 'Uruguay');
      document.getElementById('buyer-country').value = state.buyerCountry = 'Uruguay';
      state.username = 'tester';
      state.wants = Array.from({ length: 15 }, (_, i) => ({ id: i + 1, title: 'Disco ' + (i + 1), artist: 'Artista', isPriority: i === 4 }));
      filterMinMatches.value = '1'; filterHasShipping.checked = false; filterRating.value = '0'; filterCountry.value = 'all'; filterMinCondition.value = 'any';
      // copies: { [disco]: [[publicación, precio, tienda]] }; null = la lectura de ese disco falló.
      window.runScan = async (copies) => {
        window.scanSingleRelease = async (item) => {
          const c = copies[item.id];
          return { isFromCache: true, partial: false, scanFailed: c === null, totalWorldListings: (c || []).length,
            listings: (c || []).map(([listingId, priceVal, sellerName]) => ({ releaseId: item.id, listingId, priceVal, sellerName, sellerId: 1, shipsFrom: 'France', currency: 'EUR',
              shippingVal: 8, mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 10, thresholds: {} })) };
        };
        await startMarketplaceScan(0);
        flushSellerCards();
      };
      window.readBox = () => {
        const box = document.getElementById('scan-changes');
        return { hidden: box.hidden, title: box.querySelector('h2')?.textContent || '',
          kinds: Object.fromEntries([...box.querySelectorAll('[data-change-kind]')].map(b => [b.dataset.changeKind, Number(b.querySelector('strong').textContent)])),
          notes: [...box.querySelectorAll('.scan-changes__head p')].map(p => p.textContent) };
      };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  const FIRST = { 1: [['101', 20, 'uno'], ['102', 30, 'dos']], 2: [['201', 15, 'uno']], 3: [['301', 12, 'dos']] };
  const SECOND = { 1: [['101', 15, 'uno'], ['103', 18, 'uno']], 2: [['201', 15, 'uno']], 3: null, 5: [['501', 40, 'dos'], ['502', 25, 'uno']] };
  const scan = (copies) => ctx.page.evaluate(async c => { await runScan(c); return readBox(); }, copies);

  test('primer escaneo: no hay con qué comparar', async () => {
    assert.strictEqual((await scan(FIRST)).hidden, true);
  });

  test('segundo escaneo: cuenta los cambios reales y avisa del disco que no se pudo leer', async () => {
    const r = await scan(SECOND);
    assert.strictEqual(r.hidden, false);
    assert.deepStrictEqual(r.kinds, { appeared: 1, drops: 1, added: 3, gone: 1 });
    assert.match(r.title, /^Qué cambió desde el \d/);
    assert.deepStrictEqual(r.notes, ['1 disco no se pudo comparar: Discogs no mostró todas sus copias.']);
  });

  test('las listas muestran las copias y al tocar una se abre esa copia, no otra del mismo disco', async () => {
    await ctx.page.click('[data-change-kind="appeared"]');
    assert.deepStrictEqual(await ctx.page.$$eval('.scan-change', els => els.map(e => e.dataset.changeListing)), ['502'], 'la más barata');
    await ctx.page.click('[data-change-kind="drops"]');
    assert.match(await ctx.page.textContent('.scan-change__price s'), /\d/);
    await ctx.page.click('[data-change-kind="gone"]');
    assert.strictEqual(await ctx.page.$$eval('button.scan-change', els => els.length), 0, 'las que ya no están no se abren');
    await ctx.page.click('[data-change-kind="added"]');
    assert.deepStrictEqual(await ctx.page.$$eval('.scan-change', els => els.map(e => e.dataset.changeListing)), ['502', '501', '103'], 'favoritos primero, después por precio');
    const opened = await ctx.page.evaluate(() => {
      const real = openQuickInspector; let args;
      openQuickInspector = window.openQuickInspector = (...a) => { args = a; };
      document.querySelector('[data-change-listing="103"]').click();
      openQuickInspector = window.openQuickInspector = real;
      return args;
    });
    assert.deepStrictEqual(opened, ['uno', '1', '103']);
    await ctx.page.click('[data-change-kind="added"]');
    assert.strictEqual(await ctx.page.$('#scan-changes-list'), null, 'otro clic la cierra');
  });

  test('marca las copias y las tiendas', async () => {
    const r = await ctx.page.evaluate(() => {
      expandSellerCard('uno');
      const card = document.getElementById('seller-card-uno');
      return { header: [...card.querySelectorAll('.shop-notes .scan-tag')].map(e => e.textContent),
        rows: Object.fromEntries([...card.querySelectorAll('.seller-listing-row')].map(row => [row.querySelector('[data-listing-id]').dataset.listingId, row.querySelector('.scan-tag')?.className.split('--')[1] || ''])) };
    });
    assert.deepStrictEqual(r, { header: ['1 copia nueva', 'Bajó de precio 1 disco'], rows: { 101: 'drop', 201: '', 502: 'new' } });
  });

  test('cancelar un escaneo no cambia la comparación', async () => {
    const r = await ctx.page.evaluate(async () => {
      const real = window.showToast;
      window.scanSingleRelease = async () => { cancelScan(); return { listings: [], isFromCache: true }; };
      await startMarketplaceScan(0);
      window.showToast = real;
      return readBox();
    });
    assert.deepStrictEqual(r.kinds, { appeared: 1, drops: 1, added: 3, gone: 1 });
  });

  test('al restaurar el análisis guardado vuelve la misma comparación', async () => {
    const r = await ctx.page.evaluate(async () => {
      state.previousSnapshot = null; state.allListings = []; state.groupedSellers = [];
      await restoreCompletedScanIfAvailable('tester');
      return readBox();
    });
    assert.deepStrictEqual(r.kinds, { appeared: 1, drops: 1, added: 3, gone: 1 });
  });

  test('con otro país no compara', async () => {
    const r = await ctx.page.evaluate(() => {
      const sel = document.getElementById('buyer-country');
      sel.value = state.buyerCountry = 'Spain'; renderResults(); const other = readBox().hidden;
      sel.value = state.buyerCountry = 'Uruguay'; renderResults();
      return [other, readBox().hidden];
    });
    assert.deepStrictEqual(r, [true, false]);
  });

  test('sin cambios lo dice; desconectar la cuenta borra las fotos', async () => {
    await scan({ ...FIRST });
    const r = await scan({ ...FIRST });
    assert.deepStrictEqual(r.kinds, {});
    assert.match(r.notes[0], /^Nada/);
    const left = await ctx.page.evaluate(async () => { disconnectUserSession(false); await new Promise(x => setTimeout(x, 20)); return cacheRepository.getScanSnapshots('tester'); });
    assert.strictEqual(left, null);
    assert.deepStrictEqual(ctx.errors, []);
  });

  test('quien viene de la versión anterior compara contra su último análisis guardado', async () => {
    const r = await ctx.page.evaluate(async (first) => {
      state.username = 'tester';
      state.wants = [1, 2].map(id => ({ id, title: 'Disco ' + id, artist: 'A' }));
      await cacheRepository.saveCompletedScan('tester', { scanCountry: 'Uruguay', wants: state.wants,
        allListings: [{ releaseId: 1, listingId: '101', priceVal: 20, currency: 'EUR', sellerName: 'uno', mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)' }] });
      await runScan({ 1: [['101', 12, 'uno']], 2: [['201', 15, 'uno']] });
      return readBox().kinds;
    }, FIRST);
    assert.deepStrictEqual(r, { appeared: 1, drops: 1, added: 1 });
  });
});
