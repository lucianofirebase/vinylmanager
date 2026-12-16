/**
 * La barra de acciones del celular ("Actualizar" y "Analizar") se podía tocar en pleno escaneo: solo se
 * deshabilitaban los botones del header. Ahora los de abajo copian su estado.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('barra de acciones del celular durante el escaneo', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('se deshabilita y se rehabilita junto con los botones del header', async () => {
    const r = await ctx.page.evaluate(async () => {
      const tick = () => new Promise(res => setTimeout(res, 0));
      const mobile = () => ['mobile-load-wants-btn', 'mobile-start-scan-btn'].map(id => document.getElementById(id).disabled);
      startScanBtn.disabled = true; loadWantsBtn.disabled = true; await tick();
      const during = mobile();
      startScanBtn.disabled = false; loadWantsBtn.disabled = false; await tick();
      return { during, afterScan: mobile() };
    });
    assert.deepStrictEqual(r.during, [true, true]);
    assert.deepStrictEqual(r.afterScan, [false, false]);
  });
});
