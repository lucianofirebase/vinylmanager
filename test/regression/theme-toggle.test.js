/**
 * Tema claro / "Noir": el botón alterna el tema, lo guarda y se aplica al recargar.
 * Sin preferencia guardada, el dashboard queda en el tema claro de siempre.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('tema claro / noir', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'web' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('por defecto claro; el botón cambia a noir y lo recuerda', async () => {
    const r = await ctx.page.evaluate(async () => {
      const root = document.documentElement;
      const btn = document.getElementById('btn-theme-toggle');
      // El navegador puede escribirlo como rgb() o como color(srgb …): se compara pintado.
      const bg = () => { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = getComputedStyle(document.body).backgroundColor; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3).join(','); };
      const out = { initial: root.getAttribute('data-theme'), initialBg: bg() };
      btn.click();
      await new Promise(res => setTimeout(res, 800)); // el body tiene transición de color
      Object.assign(out, { afterClick: root.getAttribute('data-theme'), saved: localStorage.getItem('ui_theme'), pressed: btn.getAttribute('aria-pressed'), noirBg: bg() });
      btn.click();
      await new Promise(res => setTimeout(res, 600)); // el tema entra con una transición
      Object.assign(out, { afterSecond: root.getAttribute('data-theme'), savedSecond: localStorage.getItem('ui_theme') });
      localStorage.setItem('ui_theme', 'noir');
      return out;
    });
    assert.deepStrictEqual(r, {
      initial: null, initialBg: '233,239,244',
      afterClick: 'noir', saved: 'noir', pressed: 'true', noirBg: '10,30,39',
      afterSecond: null, savedSecond: 'light'
    });
    await ctx.page.reload();
    assert.strictEqual(await ctx.page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'noir');
  });
});
