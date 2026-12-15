/**
 * El inspector de discos describía el estado buscando letras sueltas: "Near Mint (NM or M-)" mostraba la
 * descripción de Mint (por la M) y una funda "Generic", la de Good (por la G). Ahora el grado sale de
 * DiscogsParser.gradeFromText, el mismo que usa el escaneo.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

// Estados tal como los publica Discogs → comienzo esperado de la descripción.
const CASES = {
  'Mint (M)': 'Mint (M)',
  'Near Mint (NM or M-)': 'Near Mint (NM)',
  'Very Good Plus (VG+)': 'Very Good Plus (VG+)',
  'Very Good (VG)': 'Very Good (VG)',
  'Good Plus (G+)': 'Good Plus (G+)',
  'Good (G)': 'Good (G)',
  'Fair (F)': 'Fair (F)',
  'Poor (P)': 'Poor (P)',
  'Generic': 'Funda genérica',
  'No Cover': 'Sin funda',
  'Not Graded': 'Sin calificar'
};

describe('descripción del estado en el inspector', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('cada estado de Discogs tiene su propia descripción (también en mayúsculas)', async () => {
    const got = await ctx.page.evaluate((conds) => Object.fromEntries(conds.map(c => [c, [goldmineDescription(c), goldmineDescription(c.toUpperCase())]])), Object.keys(CASES));
    for (const [cond, start] of Object.entries(CASES)) {
      assert.ok(got[cond][0].startsWith(start), `${cond} → ${got[cond][0]}`);
      assert.strictEqual(got[cond][1], got[cond][0], `${cond} en mayúsculas`);
    }
  });

  test('el inspector muestra Near Mint para el disco y genérica para la funda', async () => {
    const r = await ctx.page.evaluate(async () => {
      const L = { releaseId: 1, sellerName: 'hhv', shipsFrom: 'Germany', currency: 'EUR', priceVal: 18, shippingVal: 8, mediaCondition: 'Near Mint (NM or M-)', sleeveCondition: 'Generic', rating: 99, ratingCount: 10, thresholds: {}, listingId: 'x1' };
      state.wants = [{ id: 1, title: 'Disco', artist: 'A' }];
      state.allListings = [L]; groupListingsBySeller();
      openQuickInspector('hhv', 1, 'x1');
      await new Promise(res => setTimeout(res, 200));
      return { media: document.getElementById('inspector-media-desc').textContent, sleeve: document.getElementById('inspector-sleeve-desc').textContent };
    });
    assert.ok(r.media.startsWith('Near Mint (NM)'), r.media);
    assert.ok(r.sleeve.startsWith('Funda genérica'), r.sleeve);
  });
});
