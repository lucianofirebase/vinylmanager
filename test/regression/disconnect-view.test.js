/**
 * Al desconectar la cuenta, la pantalla "¿Dónde está tu wishlist?" aparecía con la lista de deseos vieja abajo:
 * disconnectUserSession llamaba a goToOnboardChoiceStep, que no existe, y la lista nunca se ocultaba.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('desconectar la cuenta', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('vuelve solo a elegir el origen, sin la lista de deseos vieja', async () => {
    const r = await ctx.page.evaluate(async () => {
      state.wants = [{ id: 1, title: 'Uno', artist: 'X' }, { id: 2, title: 'Dos', artist: 'Y' }];
      navigateToView('wizard-2', false);
      document.getElementById('wantlist-manager').style.display = 'block';
      renderWantsListInManager(true);
      disconnectUserSession(false);
      await new Promise(res => setTimeout(res, 50));
      const shown = id => { const el = document.getElementById(id); return !!el && getComputedStyle(el).display !== 'none'; };
      return { wants: state.wants.length, manager: shown('wantlist-manager'), chooser: shown('empty-state'), connect: shown('onboard-pane-discogs') };
    });
    assert.deepStrictEqual(r, { wants: 0, manager: false, chooser: true, connect: true });
  });
});
