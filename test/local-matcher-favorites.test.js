require('./helpers/i18n.js');
const { test, describe } = require('node:test');
const assert = require('node:assert');
const LocalMatcher = require('../discogs-match-extension/js/domain/local-matcher.js');

describe('LocalMatcher: columna de favoritos en la planilla', () => {
  test('reconoce encabezados de favoritos', () => {
    for (const h of ['Favorito', 'favoritos', 'Prioridad', 'Estrella', '★', 'Star', 'fav']) assert.ok(LocalMatcher.isFavoriteHeader(h), h);
    for (const h of ['Artista', 'Título', 'Estado', 'Discogs ID', 'Formato', 'Precio']) assert.ok(!LocalMatcher.isFavoriteHeader(h), h);
  });

  test('reconoce marcas de favorito en las celdas', () => {
    for (const v of ['sí', 'si', 'SI', 'x', 'X', '★', '⭐', '1', 'true', 'yes', '*', 'Favorito']) assert.ok(LocalMatcher.isFavoriteMark(v), v);
    for (const v of ['', 'no', '0', 'false', null, undefined, '-']) assert.ok(!LocalMatcher.isFavoriteMark(v), String(v));
  });
});
