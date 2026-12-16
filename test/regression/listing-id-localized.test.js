/**
 * Con Discogs en español los enlaces de cada oferta son "/es/sell/item/<id>" (verificado en 2026-12). El lector
 * solo aceptaba "/sell/item/…", así que ninguna oferta tenía id: "Al carrito" no aparecía y "Ver oferta" iba a la
 * página del disco en lugar de la oferta.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { openDashboard } = require('../helpers/load-dashboard');

const base = fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'release-pages', 'with-listings.html'), 'utf8');

describe('id de la oferta con Discogs en otro idioma', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  const ids = (html) => ctx.page.evaluate(h => window.parseReleaseHTML(h, 1, 'Uruguay', 0).listings.map(l => [l.listingId, l.listingUrl]), html);

  for (const [name, rewrite] of [
    ['sin idioma', h => h],
    ['/es/', h => h.replace(/href="\/sell\/item\//g, 'href="/es/sell/item/')],
    ['/es/ con ?ev=', h => h.replace(/href="\/sell\/item\/(\d+)"/g, 'href="/es/sell/item/$1?ev=bp_det"')],
    ['absoluto', h => h.replace(/href="\/sell\/item\//g, 'href="https://www.discogs.com/de/sell/item/')]
  ]) {
    test(name, async () => {
      const got = await ids(rewrite(base));
      assert.ok(got.length > 0);
      for (const [id, url] of got) {
        assert.match(id, /^9000\d\d$/);
        assert.strictEqual(url, `https://www.discogs.com/sell/item/${id}`);
      }
    });
  }
});
