/**
 * El país del comprador sale de un solo lugar (resolveBuyerCountry) y nunca se supone Uruguay:
 * antes ~20 funciones caían en "Uruguay" si no lo encontraban, y "Restablecer" pasaba el país a Uruguay.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('país del comprador', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('sin país elegido no hay país; con país elegido, ese', async () => {
    const r = await ctx.page.evaluate(() => {
      localStorage.removeItem('buyer_country');
      state.buyerCountry = '';
      document.getElementById('buyer-country').value = '';
      const none = resolveBuyerCountry();
      document.getElementById('buyer-country').value = 'Chile';
      const chile = resolveBuyerCountry();
      return { none, chile };
    });
    assert.deepStrictEqual(r, { none: '', chile: 'Chile' });
  });

  test('restablecer los ajustes no cambia el país y borra las cotizaciones a mano de cualquier moneda', async () => {
    const r = await ctx.page.evaluate(async () => {
      document.getElementById('buyer-country').value = 'Chile';
      state.buyerCountry = 'Chile';
      localStorage.setItem('buyer_country', 'Chile');
      localStorage.setItem('custom_rate_EUR', '0.9');
      window.appConfirm = async () => true;
      await resetDefaultSettingsAction();
      return { select: document.getElementById('buyer-country').value, state: state.buyerCountry,
        saved: localStorage.getItem('buyer_country'), manualEur: localStorage.getItem('custom_rate_EUR') };
    });
    assert.deepStrictEqual(r, { select: 'Chile', state: 'Chile', saved: 'Chile', manualEur: null });
  });
});
