/**
 * Regresión C2 (auditoría): un release con 0 listados visibles y aviso de "no se envía a tu país"
 * debe contar como no enviables TODAS las copias que la wantlist dice que hay en venta
 * (knownForSaleCount, 4º argumento que pasa scanner.js), no solo 1.
 * Antes: facade.js pisaba parseReleaseHTML con una versión de 3 argumentos y el 4º se perdía.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { openDashboard } = require('../helpers/load-dashboard');

const FIX = path.join(__dirname, '..', 'fixtures', 'release-pages');
const blockedHtml = fs.readFileSync(path.join(FIX, 'zero-listings-shipping-blocked.html'), 'utf8');
const listingsHtml = fs.readFileSync(path.join(FIX, 'with-listings.html'), 'utf8');

describe('parseReleaseHTML usa knownForSaleCount en releases bloqueados por envío', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  const parse = (html, known) => ctx.page.evaluate(([h, k]) => {
    const r = window.parseReleaseHTML(h, 1, 'Uruguay', k);
    return { total: r.totalWorldListings, unship: r.unshippableCount, offers: r.communityStats.totalOffersCount, listings: r.listings.length };
  }, [html, known]);

  test('bloqueado + 7 en venta según la wantlist → 7 no enviables', async () => {
    assert.deepStrictEqual(await parse(blockedHtml, 7), { total: 7, unship: 7, offers: 7, listings: 0 });
  });

  test('bloqueado sin dato de la wantlist → queda como hoy (1)', async () => {
    assert.deepStrictEqual(await parse(blockedHtml, 0), { total: 1, unship: 1, offers: 1, listings: 0 });
  });

  test('con listados visibles el 4º argumento no altera nada', async () => {
    const withKnown = await parse(listingsHtml, 50);
    const without = await parse(listingsHtml, 0);
    assert.deepStrictEqual(withKnown, without);
  });
});
