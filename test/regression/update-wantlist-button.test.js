/**
 * Botón "Actualizar lista" del header (antes "Cargar deseos"): dice qué hace, muestra cuántos discos
 * lleva mientras descarga, y al terminar cuántos hay y qué cambió respecto de la lista anterior.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('botón "Actualizar lista"', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.setViewportSize({ width: 1400, height: 900 });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('el texto y el tooltip explican qué hace', async () => {
    const page = ctx.page;
    assert.match(await page.textContent('#load-wants-btn'), /actualizar lista/i);
    assert.match(await page.getAttribute('#load-wants-btn', 'data-tooltip'), /discogs/i);
    assert.doesNotMatch(await page.textContent('#hdr-wants-menu'), /Actualizar desde Discogs/,
      'el desplegable no repite "actualizar" con otro sentido');
  });

  test('muestra progreso y al terminar resume cuántos hay y qué cambió', async () => {
    const page = ctx.page;
    await page.evaluate(() => {
      const want = (id) => ({ id, basic_information: { id, title: 'Disco ' + id, artists: [{ name: 'A' }] } });
      // Lista anterior: 1, 2, 99. En Discogs ahora: 1, 2, 3 (en dos páginas): +1 nuevo, −1 quitado.
      state.username = 'tester';
      state.wants = [1, 2, 99].map(id => ({ id, title: 'Disco ' + id, artist: 'A' }));
      window.__pages = {
        1: { pagination: { page: 1, pages: 2, items: 3 }, wants: [want(1), want(2)] },
        2: { pagination: { page: 2, pages: 2, items: 3 }, wants: [want(3)] }
      };
      window.__seenProgress = [];
      window.fetchThroughTab = async (url) => {
        window.__seenProgress.push(document.getElementById('load-wants-btn').textContent.trim());
        const p = Number(new URL(url).searchParams.get('page'));
        return JSON.stringify(window.__pages[p]);
      };
      window.enrichWantlistStats = () => {};
    });
    await page.click('#load-wants-btn');
    await page.waitForFunction(() => !document.getElementById('load-wants-btn').disabled, null, { timeout: 10000 });

    const seen = await page.evaluate(() => window.__seenProgress);
    assert.match(seen[0], /0 de \?|descargando/i, 'arranca diciendo que descarga');
    assert.match(seen[1], /2 de 3/, 'después de la página 1 dice cuántos lleva de cuántos');

    assert.match(await page.textContent('#load-wants-btn'), /actualizar lista/i, 'vuelve a su texto');
    const toasts = await page.evaluate(() => [...document.querySelectorAll('.toast-item')].map(t => t.textContent).join(' | '));
    assert.match(toasts, /3 discos/);
    assert.match(toasts, /1 nuevo/);
    assert.match(toasts, /1 quitado/);
  });

  test('si nada cambió, lo dice', async () => {
    const page = ctx.page;
    await page.evaluate(() => document.querySelectorAll('.toast-item').forEach(t => t.remove()));
    await page.click('#load-wants-btn');
    await page.waitForFunction(() => !document.getElementById('load-wants-btn').disabled, null, { timeout: 10000 });
    const toasts = await page.evaluate(() => [...document.querySelectorAll('.toast-item')].map(t => t.textContent).join(' | '));
    assert.match(toasts, /sin cambios/i);
  });
});
