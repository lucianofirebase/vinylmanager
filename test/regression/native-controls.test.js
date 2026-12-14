/**
 * La app no muestra controles del sistema operativo: los <select> abren un desplegable propio,
 * alert()/confirm() son diálogos de la app y los title="" pasan al cartel propio.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('controles propios', () => {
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

  test('un select abre el desplegable propio y elegir dispara change', async () => {
    const page = ctx.page;
    await page.evaluate(() => { window.__changes = 0; document.getElementById('filter-min-condition').addEventListener('change', () => window.__changes++); });
    await page.click('#filter-min-condition');
    await page.waitForSelector('#select-popover.is-open');
    const opts = await page.$$eval('#select-popover [role="option"]', els => els.map(e => e.textContent));
    assert.deepStrictEqual(opts, ['Cualquiera', 'VG+ o superior', 'Mint / unplayed only', 'Mint (nuevo)', 'VG o superior']);
    assert.strictEqual(await page.$eval('#select-popover [aria-selected="true"]', e => e.textContent), 'VG+ o superior');
    await page.click('#select-popover [role="option"]:has-text("Mint (nuevo)")');
    assert.strictEqual(await page.isVisible('#select-popover'), false);
    assert.strictEqual(await page.inputValue('#filter-min-condition'), 'M');
    assert.strictEqual(await page.evaluate(() => window.__changes), 1);
    assert.strictEqual(await page.evaluate(() => document.getElementById('filter-min-condition').closest('.hdr-chip').classList.contains('is-set')), true);
  });

  test('con el teclado: flechas, Enter elige y Escape cierra sin volver atrás', async () => {
    const page = ctx.page;
    await page.focus('#filter-country');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#select-popover.is-open');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.strictEqual(await page.inputValue('#filter-country'), 'Europe');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#select-popover.is-open');
    await page.keyboard.press('Escape');
    assert.strictEqual(await page.isVisible('#select-popover'), false);
    assert.strictEqual(await page.isVisible('#filter-toolbar'), true);
  });

  test('alert y appConfirm son diálogos de la app', async () => {
    const page = ctx.page;
    let nativeDialog = false;
    page.once('dialog', d => { nativeDialog = true; d.dismiss(); });
    await page.evaluate(() => alert('Hola\nmundo'));
    await page.waitForSelector('.app-dialog-backdrop.is-open');
    assert.strictEqual(await page.textContent('.app-dialog__text'), 'Hola\nmundo');
    await page.click('.app-dialog [data-act="ok"]');
    await page.waitForSelector('.app-dialog-backdrop', { state: 'detached' });
    const answer = page.evaluate(() => appConfirm('¿Seguro?'));
    await page.waitForSelector('.app-dialog-backdrop.is-open');
    await page.click('.app-dialog [data-act="cancel"]');
    assert.strictEqual(await answer, false);
    assert.strictEqual(nativeDialog, false);
  });

  test('un title="" se muestra con el cartel propio, no el del sistema', async () => {
    const page = ctx.page;
    await page.evaluate(() => {
      const b = document.createElement('button');
      b.id = 'probe-title'; b.title = 'Texto de ayuda'; b.textContent = 'x';
      b.style.cssText = 'position:fixed;left:300px;top:400px;z-index:99';
      document.body.appendChild(b);
    });
    await page.hover('#probe-title');
    await page.waitForSelector('#tooltip-layer.is-visible');
    assert.strictEqual(await page.textContent('#tooltip-layer'), 'Texto de ayuda');
    assert.strictEqual(await page.getAttribute('#probe-title', 'title'), null);
  });
});
