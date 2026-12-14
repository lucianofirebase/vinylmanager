/**
 * Restauración del análisis previo: pantalla sola con pasos, sin banner flotante ni toast,
 * y al terminar una línea fija "Análisis del …" que se puede ocultar.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('restaurar análisis previo', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('pasos, resultados ocultos mientras restaura, línea fija al final y sin toast', async () => {
    const r = await ctx.page.evaluate(async () => {
      const toasts = [];
      window.showToast = (m) => toasts.push(String(m));
      const L = (releaseId, sellerName) => ({ releaseId, sellerName, shipsFrom: 'Germany', currency: 'EUR', priceVal: 20, shippingVal: 5,
        mediaCondition: 'NM', sleeveCondition: 'VG+', rating: 99, ratingCount: 10, thresholds: {}, listingId: releaseId + sellerName });
      state.wants = [1, 2].map(id => ({ id, title: 'Disco ' + id, artist: 'A' }));
      state.allListings = [L(1, 'vinylhaus'), L(2, 'vinylhaus')];
      groupListingsBySeller();
      saveCompletedScanResults();

      const during = [];
      const p = restoreCompletedScanIfAvailable();
      await new Promise(res => setTimeout(res, 150));
      during.push({
        restoring: document.body.classList.contains('is-restoring'),
        filtersHidden: getComputedStyle(document.getElementById('filter-toolbar')).display === 'none',
        steps: document.querySelectorAll('#cache-restore-steps .restore-step').length
      });
      const ok = await p;
      const strip = document.getElementById('restored-scan-strip');
      const after = {
        ok,
        restoring: document.body.classList.contains('is-restoring'),
        stepsDone: document.querySelectorAll('#cache-restore-steps .restore-step.is-done').length,
        stripShown: strip.style.display !== 'none',
        stripText: strip.textContent.replace(/\s+/g, ' ').trim(),
        oldBanner: !!document.getElementById('cached-scan-floating-notification'),
        toasts
      };
      document.getElementById('btn-close-cached-notice').click();
      await new Promise(res => setTimeout(res, 300));
      after.stripHiddenAfterClose = strip.style.display === 'none';
      return { during: during[0], after };
    });
    assert.deepStrictEqual(r.during, { restoring: true, filtersHidden: true, steps: 3 });
    assert.strictEqual(r.after.ok, true);
    assert.strictEqual(r.after.restoring, false);
    assert.strictEqual(r.after.stepsDone, 3);
    assert.strictEqual(r.after.stripShown, true);
    assert.match(r.after.stripText, /Análisis del .* 1 tiendas · 2 ofertas/);
    assert.strictEqual(r.after.oldBanner, false);
    assert.deepStrictEqual(r.after.toasts, []);
    assert.strictEqual(r.after.stripHiddenAfterClose, true);
  });
});
