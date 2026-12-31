/**
 * Modelo de navegación: dos pantallas principales (Lista de deseos y Resultados) y la bienvenida
 * ("¿Dónde está tu wishlist?") solo para elegir de dónde sale la lista.
 *
 * Reproduce el recorrido que confundía al usuario: desde Resultados → pestaña "Lista de deseos" →
 * "Volver al inicio" llevaba a la bienvenida, y la flecha ← del header rebotaba entre la bienvenida
 * y la lista. Ahora la lista es la base: ← no aparece ahí, y desde cualquier otra pantalla sube un nivel.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const visible = (page, sel) => page.isVisible(sel);
const view = (page) => page.evaluate(() => currentAppView);

describe('navegación entre bienvenida, lista de deseos y resultados', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.setViewportSize({ width: 1400, height: 900 });
    await ctx.page.evaluate(() => {
      const L = (releaseId) => ({ releaseId, sellerName: 'jeff', shipsFrom: 'France', currency: 'EUR', priceVal: 20, shippingVal: 8,
        mediaCondition: 'M', sleeveCondition: 'M', rating: 100, ratingCount: 10, thresholds: {}, listingId: String(releaseId) });
      state.wants = [1, 2].map(id => ({ id, title: 'Disco ' + id, artist: 'A' }));
      state.allListings = [L(1), L(2)];
      groupListingsBySeller(); navigateToView('results-sellers'); renderResults();
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('resultados → pestaña "Lista de deseos": la lista es la base, sin ← ni "Volver al inicio"', async () => {
    const page = ctx.page;
    assert.strictEqual(await visible(page, '#nav-back-btn'), true, 'en resultados hay ←');
    await page.click('#btn-back-to-wants');
    assert.strictEqual(await view(page), 'wantlist');
    assert.strictEqual(await visible(page, '#nav-back-btn'), false, 'la lista de deseos no tiene ←: no hay nada "arriba"');
    const changeText = await page.textContent('#btn-back-to-wizard');
    assert.doesNotMatch(changeText, /inicio/i, 'el botón ya no promete volver a un "inicio"');
    assert.match(changeText, /cambiar/i);
    assert.strictEqual(await visible(page, '#tab-btn-sellers'), true, 'las pestañas siguen a la vista');
    assert.deepStrictEqual(await page.$$eval('#tab-navigation .active', els => els.map(e => e.id)), ['btn-back-to-wants']);
  });

  test('la pestaña Vendedores vuelve a los resultados, y ← vuelve a la lista', async () => {
    const page = ctx.page;
    await page.click('#tab-btn-sellers');
    assert.strictEqual(await view(page), 'results-sellers');
    assert.strictEqual(await visible(page, '#results-view-wrapper'), true);
    assert.match(await page.getAttribute('#nav-back-btn', 'aria-label'), /lista de deseos/i, '← dice a dónde va');
    await page.click('#nav-back-btn');
    assert.strictEqual(await view(page), 'wantlist');
  });

  test('"Cambiar origen" abre la bienvenida y ← vuelve a la lista sin rebotar', async () => {
    const page = ctx.page;
    await page.click('#btn-back-to-wizard');
    assert.strictEqual(await view(page), 'wizard-1');
    assert.strictEqual(await visible(page, '#nav-back-btn'), true);
    assert.match(await page.getAttribute('#nav-back-btn', 'aria-label'), /lista de deseos/i);
    await page.click('#nav-back-btn');
    assert.strictEqual(await view(page), 'wantlist');
    assert.strictEqual(await visible(page, '#nav-back-btn'), false, 'llegado a la lista, ← desaparece (antes volvía a la bienvenida)');
    await page.keyboard.press('Escape');
    assert.strictEqual(await view(page), 'wantlist', 'Escape en la lista no salta a la bienvenida');
  });

  test('desde otra pestaña de resultados, ← va a Vendedores y después a la lista', async () => {
    const page = ctx.page;
    await page.click('#tab-btn-sellers');
    await page.click('#tab-btn-stats');
    assert.strictEqual(await view(page), 'results-stats');
    assert.match(await page.getAttribute('#nav-back-btn', 'aria-label'), /vendedores/i);
    await page.click('#nav-back-btn');
    assert.strictEqual(await view(page), 'results-sellers');
    await page.click('#nav-back-btn');
    assert.strictEqual(await view(page), 'wantlist');
  });

  test('el botón atrás del navegador deshace el último paso', async () => {
    const page = ctx.page;
    await page.click('#tab-btn-sellers');
    await page.click('#btn-back-to-wants');
    assert.strictEqual(await view(page), 'wantlist');
    await page.goBack();
    await page.waitForFunction(() => currentAppView === 'results-sellers');
    assert.strictEqual(await visible(page, '#results-view-wrapper'), true);
    await page.goForward();
    await page.waitForFunction(() => currentAppView === 'wantlist');
  });

  test('en el paso 2 de la bienvenida, ← vuelve al paso 1', async () => {
    const page = ctx.page;
    await page.evaluate(() => navigateToView('wizard-2'));
    assert.strictEqual(await visible(page, '#nav-back-btn'), true);
    await page.click('#nav-back-btn');
    assert.strictEqual(await view(page), 'wizard-1');
  });
});

describe('navegación sin lista cargada', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('la bienvenida es la base: sin ← y con estado en el historial', async () => {
    const page = ctx.page;
    assert.strictEqual(await view(page), 'wizard-1');
    assert.strictEqual(await visible(page, '#nav-back-btn'), false);
    assert.deepStrictEqual(await page.evaluate(() => history.state), { view: 'wizard-1' },
      'la primera entrada del historial sabe qué vista es (el atrás del navegador vuelve ahí)');
  });
});
