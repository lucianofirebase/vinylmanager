/**
 * Regresión: al importar la wantlist desde una planilla, una columna "Favorito"
 * marca los discos con estrella y los guarda como favoritos (antes todos entraban sin estrella).
 * También cubre la detección de "Título" (con tilde) y "Discogs ID" (antes se tomaba como título).
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('regresión: favoritos desde la planilla importada', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'web' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('la columna "Favorito" se detecta sola y marca los discos', async () => {
    const r = await ctx.page.evaluate(() => {
      const matrix = [
        ['Artista', 'Título', 'Discogs ID', 'Favorito'],
        ['Artista A', 'Disco A', '1111111', 'sí'],
        ['Artista B', 'Disco B', '2222222', ''],
        ['Artista C', 'Disco C', '3333333', '★']
      ];
      window.openScanCacheModal = () => {};
      state.username = 'tester';
      localStorage.removeItem('discogs_priority_ids_tester');
      openWishlistSheetModal(matrix);
      const detected = [...document.querySelectorAll('.col-mapper-select')].map(s => s.value);
      handleRunLocalMatch();
      return {
        detected,
        wants: state.wants.map(w => [w.id, w.isPriority]),
        saved: JSON.parse(localStorage.getItem('discogs_priority_ids_tester') || 'null')
      };
    });
    assert.deepStrictEqual(r.detected, ['artist', 'title', 'discogs_id', 'favorite'], 'mapeo automático de columnas');
    assert.deepStrictEqual(r.wants, [[1111111, true], [2222222, false], [3333333, true]]);
    assert.deepStrictEqual(r.saved && r.saved.map(String).sort(), ['1111111', '3333333']);
  });
});
