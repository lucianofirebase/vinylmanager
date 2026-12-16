/**
 * Analizar sin país: antes el diálogo de modo se abría igual y, recién después de elegir el modo, avisaba
 * "selecciona tu país" sin ningún selector a la vista. Ahora el diálogo pide el país primero y los modos
 * quedan deshabilitados hasta elegirlo (también con "Recordar esta preferencia").
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const OPEN_WITHOUT_COUNTRY = (remember) => {
  localStorage.removeItem('buyer_country');
  state.buyerCountry = '';
  document.getElementById('buyer-country').value = '';
  if (remember) { localStorage.setItem('remember_scan_cache_choice', 'true'); } else { localStorage.removeItem('remember_scan_cache_choice'); }
  state.wants = [{ id: 1, title: 'D', artist: 'A' }];
  window.__scanStarted = false;
  window.startMarketplaceScan = () => { window.__scanStarted = true; };
  openScanCacheModal();
  const step = document.getElementById('scan-country-step');
  return {
    modalOpen: document.getElementById('scan-cache-modal').style.display === 'flex',
    stepVisible: step.style.display !== 'none',
    disabled: ['btn-scan-with-cache', 'btn-scan-live-direct'].map(id => document.getElementById(id).disabled),
    started: window.__scanStarted
  };
};

describe('analizar sin país', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('el diálogo pide el país y los modos esperan hasta elegirlo', async () => {
    const r = await ctx.page.evaluate(`(() => {
      const before = (${OPEN_WITHOUT_COUNTRY})(false);
      const sel = document.getElementById('scan-country-select');
      sel.value = 'Uruguay';
      sel.dispatchEvent(new Event('change'));
      const after = {
        disabled: ['btn-scan-with-cache', 'btn-scan-live-direct'].map(id => document.getElementById(id).disabled),
        country: document.getElementById('buyer-country').value,
        stateCountry: state.buyerCountry
      };
      document.getElementById('btn-scan-live-direct').click();
      after.started = window.__scanStarted;
      return { before, after };
    })()`);
    assert.deepStrictEqual(r.before, { modalOpen: true, stepVisible: true, disabled: [true, true], started: false });
    assert.deepStrictEqual(r.after.disabled, [false, false]);
    assert.strictEqual(r.after.country, 'Uruguay');
    assert.strictEqual(r.after.stateCountry, 'Uruguay');
    assert.strictEqual(r.after.started, true);
  });

  test('con "Recordar esta preferencia" y sin país, no arranca sin preguntar', async () => {
    const r = await ctx.page.evaluate(`(${OPEN_WITHOUT_COUNTRY})(true)`);
    assert.strictEqual(r.started, false);
    assert.strictEqual(r.modalOpen, true);
    assert.strictEqual(r.stepVisible, true);
  });

  test('con país elegido, el paso no aparece', async () => {
    const r = await ctx.page.evaluate(() => {
      localStorage.removeItem('remember_scan_cache_choice');
      document.getElementById('buyer-country').value = 'Uruguay';
      openScanCacheModal();
      return { step: document.getElementById('scan-country-step').style.display, disabled: document.getElementById('btn-scan-with-cache').disabled };
    });
    assert.strictEqual(r.step, 'none');
    assert.strictEqual(r.disabled, false);
  });
});
