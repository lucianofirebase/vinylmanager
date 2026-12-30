/**
 * El inspector de discos describía el estado buscando letras sueltas: "Near Mint (NM or M-)" mostraba la
 * descripción de Mint (por la M) y una funda "Generic", la de Good (por la G). Ahora el grado sale de
 * DiscogsParser.gradeFromText, el mismo que usa el escaneo.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

// Estados tal como los publica Discogs → [disco, funda]: comienzo de cada descripción. La funda tiene la suya: antes una
// funda Near Mint "reproducía sin ruidos de fondo". Fuente: support.discogs.com, "How To Grade Items".
const CASES = {
  'Mint (M)': ['Mint. Perfecto', 'Mint. Perfecta'],
  'Near Mint (NM or M-)': ['Near Mint. Casi perfecto', 'Near Mint. Casi perfecta: sin pliegues'],
  'Very Good Plus (VG+)': ['Very Good Plus. Marcas leves', 'Very Good Plus. Leve desgaste'],
  'Very Good (VG)': ['Very Good. Rayas leves', 'Very Good. Más desgaste'],
  'Good Plus (G+)': ['Good Plus. Suena entero sin saltar', 'Good Plus. Costuras abiertas'],
  'Good (G)': ['Good. Suena entero sin saltar', 'Good. Costuras abiertas'],
  'Fair (F)': ['Fair. Rajado', 'Fair. Muy dañada'],
  'Poor (P)': ['Poor. Rajado', 'Poor. Muy dañada'],
  'Generic': ['Funda lisa', 'Funda lisa'],
  'No Cover': ['Se vende solo el disco', 'Se vende solo el disco'],
  'Not Graded': ['El vendedor no indicó', 'El vendedor no indicó']
};

describe('descripción del estado en el inspector', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('cada estado de Discogs tiene su propia descripción (también en mayúsculas)', async () => {
    const got = await ctx.page.evaluate((conds) => Object.fromEntries(conds.map(c => [c, [false, true].map(sleeve => [goldmineDescription(c, sleeve), goldmineDescription(c.toUpperCase(), sleeve)])])), Object.keys(CASES));
    for (const [cond, starts] of Object.entries(CASES)) {
      starts.forEach((start, i) => {
        const [text, upper] = got[cond][i];
        assert.ok(text.startsWith(start), `${cond} → ${text}`);
        assert.strictEqual(upper, text, `${cond} en mayúsculas`);
      });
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
    assert.ok(r.media.startsWith('Near Mint. Casi perfecto'), r.media);
    assert.ok(r.sleeve.startsWith('Funda lisa'), r.sleeve);
  });
});
