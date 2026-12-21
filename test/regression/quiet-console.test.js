/**
 * La app no muestra cómo trabaja: sin la "Terminal de escaneo" en pantalla y con la consola del navegador en
 * silencio (js/core/quiet-console.js). Con localStorage vsm_debug = '1' los mensajes vuelven, para investigar.
 */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('consola y registro ocultos', () => {
  const opened = [];
  after(async () => { for (const c of opened) await c.close(); });

  test('sin vsm_debug no se escribe nada en la consola ni hay terminal en pantalla', async () => {
    const ctx = await openDashboard({ mode: 'extension', debugConsole: false });
    opened.push(ctx);
    const lines = [];
    ctx.page.on('console', (m) => lines.push(m.text()));
    const r = await ctx.page.evaluate(() => {
      log('mensaje de prueba');
      log('error de prueba', 'error');
      console.warn('aviso');
      return { dock: !!document.getElementById('scan-logger-dock'), logs: !!document.getElementById('status-logs') };
    });
    await ctx.page.waitForTimeout(100);
    assert.deepStrictEqual(lines, []);
    assert.deepStrictEqual(r, { dock: false, logs: false });
  });

  test('con vsm_debug los mensajes se ven', async () => {
    const ctx = await openDashboard({ mode: 'extension' });
    opened.push(ctx);
    const lines = [];
    ctx.page.on('console', (m) => lines.push(m.text()));
    await ctx.page.evaluate(() => log('mensaje de prueba'));
    await ctx.page.waitForTimeout(100);
    assert.ok(lines.some(l => l.includes('mensaje de prueba')), JSON.stringify(lines));
  });
});
