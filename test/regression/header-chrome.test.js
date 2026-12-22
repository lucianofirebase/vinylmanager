/**
 * Header limpio: los menús "Actualizar lista ▾" y ⚙ abren y cierran, sus acciones conservan
 * los ids y listeners de siempre, y los filtros se marcan solo cuando difieren de su valor inicial.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('header limpio', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.setViewportSize({ width: 1400, height: 900 });
    await ctx.page.evaluate(() => {
      const L = (releaseId) => ({ releaseId, sellerName: 'jeff', shipsFrom: 'France', currency: 'EUR', priceVal: 20, shippingVal: 8,
        mediaCondition: 'M', sleeveCondition: 'M', rating: 100, ratingCount: 10, thresholds: {}, listingId: String(releaseId) });
      state.wants = [1, 2].map(id => ({ id, title: 'Disco ' + id, artist: 'A' }));
      state.allListings = [L(1), L(2)];
      groupListingsBySeller(); navigateToView('results-sellers', false); switchTab('sellers'); renderResults();
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('el menú ⚙ abre, se cierra al elegir una acción y la acción sigue funcionando', async () => {
    const page = ctx.page;
    await page.click('[data-menu-toggle="hdr-settings-menu"]');
    assert.strictEqual(await page.isVisible('#hdr-settings-menu'), true);
    const themeBefore = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    await page.click('#btn-theme-toggle');
    await page.waitForSelector('#hdr-settings-menu', { state: 'hidden' });
    // El tema entra con una transición: el atributo cambia en el cuadro siguiente al clic.
    await page.waitForFunction(b => document.documentElement.getAttribute('data-theme') !== b, themeBefore);
    const themeAfter = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    assert.notStrictEqual(themeAfter, themeBefore);
    await page.evaluate(() => { localStorage.removeItem('ui_theme'); document.documentElement.removeAttribute('data-theme'); });
  });

  test('abrir un menú cierra el otro; clic afuera y Escape cierran', async () => {
    const page = ctx.page;
    await page.click('[data-menu-toggle="hdr-wants-menu"]');
    assert.strictEqual(await page.isVisible('#hdr-wants-menu'), true);
    await page.click('[data-menu-toggle="hdr-settings-menu"]');
    assert.strictEqual(await page.isVisible('#hdr-wants-menu'), false);
    assert.strictEqual(await page.isVisible('#hdr-settings-menu'), true);
    await page.click('.hdr-stats');
    assert.strictEqual(await page.isVisible('#hdr-settings-menu'), false);
    await page.click('[data-menu-toggle="hdr-wants-menu"]');
    await page.keyboard.press('Escape');
    assert.strictEqual(await page.isVisible('#hdr-wants-menu'), false);
    assert.strictEqual(await page.isVisible('#filter-toolbar'), true, 'Escape con el menú abierto no vuelve atrás');
  });

  test('un filtro se marca solo si cambió, y "Restablecer filtros" los vuelve al inicio', async () => {
    const page = ctx.page;
    const chipOf = id => page.evaluate(i => document.getElementById(i).closest('.hdr-chip').classList.contains('is-set'), id);
    assert.strictEqual(await chipOf('filter-min-matches'), false, 'el valor inicial (2+) no se marca');
    assert.strictEqual(await page.isVisible('#btn-reset-filters'), false);
    await page.selectOption('#filter-min-condition', 'M');
    assert.strictEqual(await chipOf('filter-min-condition'), true);
    assert.strictEqual(await page.isVisible('#btn-reset-filters'), true);
    await page.click('#btn-reset-filters');
    assert.strictEqual(await page.inputValue('#filter-min-condition'), 'VG+');
    assert.strictEqual(await chipOf('filter-min-condition'), false);
    assert.strictEqual(await page.isVisible('#btn-reset-filters'), false);
  });
});
