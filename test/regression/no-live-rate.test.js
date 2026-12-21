/**
 * Sin cotización real (nunca se pudo traer la del día y no hay una puesta a mano) no se convierte con los valores
 * de fábrica, que quedan viejos (p. ej. 1.250 pesos argentinos por dólar): cada precio va en la moneda de su tienda,
 * el presupuesto en dólares y un aviso dice por qué. Con la del día, se convierte como siempre.
 */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const show = async (page) => page.evaluate(() => {
  state.displayCurrency = 'UYU';
  if (window.appStore) appStore.setState({ displayCurrency: 'UYU' });
  return { price: formatPrice(20, 'EUR'), live: currencyService.hasLiveRate('UYU'), budget: budgetCurrency(),
    toast: [...document.querySelectorAll('.toast-item')].map(x => x.textContent.trim()).join(' | ') };
});

describe('cotización del día', () => {
  const opened = [];
  after(async () => { for (const c of opened) await c.close(); });

  test('sin cotización real: moneda de la tienda, presupuesto en dólares y aviso', async () => {
    const ctx = await openDashboard({ mode: 'extension', fxRates: false, initScript: () => localStorage.setItem('display_currency', 'UYU') });
    opened.push(ctx);
    await ctx.page.waitForTimeout(300);
    const r = await show(ctx.page);
    assert.strictEqual(r.live, false);
    assert.strictEqual(r.price, '€20.00');
    assert.strictEqual(r.budget, 'USD');
    assert.match(r.toast, /cotización del día/);
  });

  test('con la cotización del día: convierte', async () => {
    const ctx = await openDashboard({ mode: 'extension' });
    opened.push(ctx);
    const r = await show(ctx.page);
    assert.strictEqual(r.live, true);
    assert.match(r.price, /^\$U[\d.]+$/);
    assert.strictEqual(r.budget, 'UYU');
  });
});
