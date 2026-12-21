/**
 * Coincidencias locales con una planilla "Nombre | Precio (UYU) | Link" (21/12/2026): "Nombre" no se reconocía,
 * el respaldo ponía artista y título en las dos primeras columnas y pisaba el precio, las filas vacías de la hoja
 * se contaban como discos (999 en vez de 41) y con 0 coincidencias la pestaña quedaba igual, como si no pasara nada.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('planilla local con columna Nombre', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  const sheet = () => [
    ['Nombre', 'Precio (UYU)', 'Link'],
    ['Banda Uno - Disco Azul', 1200, 'https://www.discogs.com/es/release/111-Banda-Uno-Disco-Azul'],
    ['Banda Dos - Otro Disco', 900, 'https://www.discogs.com/search/?q=banda+dos'],
    [], ['', null, ''], ...Array.from({ length: 50 }, () => [])
  ];

  test('Nombre es el título, Precio el precio, y no cuenta filas vacías', async () => {
    const r = await ctx.page.evaluate((m) => {
      state.wants = [{ id: 111, artist: 'X', title: 'Y' }, { id: 222, artist: 'Banda Dos', title: 'Otro Disco' }];
      openLocalSheetModal();
      processParsedLocalMatrix(m);
      const label = document.getElementById('local-detected-rows-count').textContent;
      const maps = [...document.querySelectorAll('.col-mapper-select')].map(s => s.value);
      handleRunLocalMatch();
      return { label, maps, matches: state.localMatches.map(x => [x.wantItem.id, x.sellerPrice]) };
    }, sheet());
    assert.strictEqual(r.label, '2 discos / 3 columnas detectadas');
    assert.deepStrictEqual(r.maps, ['title', 'price', 'discogs_id']);
    assert.deepStrictEqual(r.matches.sort(), [[111, 1200], [222, 900]]);
  });

  test('sin coincidencias avisa cuántos discos se compararon', async () => {
    const r = await ctx.page.evaluate((m) => {
      state.wants = [{ id: 5, artist: 'Nadie', title: 'Nunca' }];
      openLocalSheetModal();
      processParsedLocalMatrix(m);
      handleRunLocalMatch();
      renderLocalMatches();
      return {
        toasts: [...document.querySelectorAll('.toast-item')].map(t => t.textContent),
        view: document.getElementById('local-view').textContent.replace(/\s+/g, ' ')
      };
    }, sheet());
    assert.ok(r.toasts.some(t => /Se compararon los 2 discos de la planilla con los 1 de tu lista/.test(t)), JSON.stringify(r.toasts));
    assert.match(r.view, /Ninguna coincidencia/);
  });
});
