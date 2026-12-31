/**
 * El análisis guardado no se restaura solo al abrir: se ofrece ("Hay un análisis guardado del …")
 * y se restaura solo si el usuario toca "Restaurar". "Ahora no" lo oculta sin borrarlo, y empezar
 * un escaneo también lo retira.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('ofrecer restaurar el análisis guardado', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  const seedAndInit = () => ctx.page.evaluate(async () => {
    const L = (releaseId, sellerName) => ({ releaseId, sellerName, shipsFrom: 'Germany', currency: 'EUR', priceVal: 20, shippingVal: 5,
      mediaCondition: 'NM', sleeveCondition: 'VG+', rating: 99, ratingCount: 10, thresholds: {}, listingId: releaseId + sellerName });
    state.username = 'prueba';
    localStorage.setItem('discogs_username', 'prueba');
    state.wants = [1, 2].map(id => ({ id, title: 'Disco ' + id, artist: 'A' }));
    state.allListings = [L(1, 'vinylhaus'), L(2, 'vinylhaus'), L(2, 'otra')];
    groupListingsBySeller();
    saveCompletedScanResults();
    await new Promise(r => setTimeout(r, 50));
    // Arranque limpio: como al abrir la app, sin resultados cargados.
    state.allListings = [];
    state.groupedSellers = [];
    hideRestoreOffer();
    await initApp();
    await new Promise(r => setTimeout(r, 100));
  });

  const read = () => ctx.page.evaluate(() => {
    const offer = document.getElementById('restore-offer-strip');
    return {
      offerShown: getComputedStyle(offer).display !== 'none',
      offerText: offer.textContent.replace(/\s+/g, ' ').trim(),
      restoring: document.body.classList.contains('is-restoring'),
      sellers: state.groupedSellers.length,
      resultsShown: getComputedStyle(document.getElementById('results-view-wrapper')).display !== 'none'
    };
  });

  test('al abrir se ofrece y no se restaura solo', async () => {
    await seedAndInit();
    const r = await read();
    assert.strictEqual(r.offerShown, true);
    assert.match(r.offerText, /Retomá tu último análisis \d{1,2} [a-z]{3}, \d{2}:\d{2} hs · hace .+ Tiendas ?2 Ofertas ?3 .*Restaurar análisis Ahora no/);
    assert.strictEqual(r.restoring, false);
    assert.strictEqual(r.sellers, 0, 'no cargó el análisis por su cuenta');
  });

  test('"Restaurar" lo carga; "Ahora no" lo oculta sin borrarlo', async () => {
    await ctx.page.click('#btn-restore-offer-dismiss');
    let r = await read();
    assert.strictEqual(r.offerShown, false);
    assert.strictEqual(r.sellers, 0);
    assert.ok(await ctx.page.evaluate(() => getSavedCompletedScan('prueba').then(Boolean)), 'sigue guardado');

    await seedAndInit();
    await ctx.page.click('#btn-restore-offer-accept');
    await ctx.page.waitForFunction(() => !document.body.classList.contains('is-restoring') && state.groupedSellers.length > 0, null, { timeout: 15000 });
    r = await read();
    assert.strictEqual(r.offerShown, false);
    assert.strictEqual(r.sellers, 2);
  });

  test('las cifras giran hasta su valor, que se lee bien desde el primer momento', async () => {
    const r = await ctx.page.evaluate(async () => {
      const cells = [...document.querySelectorAll('.restore-offer__stats dd')];
      const text = () => cells.map(c => c.textContent);
      showRestoreOffer({ dateText: 'x', ageText: 'x', sellers: 2161, offers: 5335, alone: true }, () => {});
      const start = { text: text(), reels: cells.map(c => c.querySelectorAll('.odo').length) };
      await new Promise(r => setTimeout(r, 900));
      const end = { text: text(), reels: cells.map(c => c.querySelectorAll('.odo').length) };
      hideRestoreOffer();
      return { start, end };
    });
    assert.deepStrictEqual(r.start.reels, [4, 4], 'giran todas las cifras');
    assert.deepStrictEqual(r.end.reels, [0, 0]);
    assert.deepStrictEqual(r.start.text, r.end.text);
    assert.deepStrictEqual(r.end.text.map(t => t.replace(/\D/g, '')), ['2161', '5335']);
  });

  test('en el celular los dos botones conservan su alto', async () => {
    await ctx.page.setViewportSize({ width: 390, height: 844 });
    const heights = await ctx.page.evaluate(() => {
      showRestoreOffer({ dateText: 'x', ageText: 'x', sellers: 1, offers: 1, alone: true }, () => {});
      const h = ['accept', 'dismiss'].map(k => document.getElementById('btn-restore-offer-' + k).offsetHeight);
      hideRestoreOffer();
      return h;
    });
    await ctx.page.setViewportSize({ width: 1440, height: 900 });
    assert.deepStrictEqual(heights, [48, 48]);
  });

  test('empezar un escaneo retira la oferta', async () => {
    await seedAndInit();
    assert.strictEqual((await read()).offerShown, true);
    await ctx.page.evaluate(() => { state.isScanning = true; state.isScanning = false; });
    assert.strictEqual((await read()).offerShown, false);
  });
});
