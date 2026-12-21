require('./helpers/i18n.js');
/**
 * LocalMatcher: cruce de una planilla de disquería con la lista. Casos de test/fixtures/local-match/planilla-prueba.csv
 * (sintética) y de una planilla real (columna "Nombre" con artista y título juntos, enlaces de búsqueda de Discogs).
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const LM = require('../discogs-match-extension/js/domain/local-matcher.js');

const wants = [
  { id: 9121346, artist: 'Yello', title: 'Toy' }, { id: 3564656, artist: 'Sade', title: 'Promise' },
  { id: 31019308, artist: 'The Smiths', title: 'The Queen Is Dead' }, { id: 15438921, artist: 'Blondie', title: 'Parallel Lines' },
  { id: 8893557, artist: 'Ricardo Villalobos', title: '808 The Bassqueen' }, { id: 27049299, artist: 'Alexander Robotnick', title: 'Fuzz Dance Classics' },
  { id: 200364, artist: 'Impulse', title: 'One-Six-Four-One-Seven' }, { id: 935225, artist: 'Ben Delay', title: 'Clubmusic Is Dead !' },
  { id: 29091328, artist: 'Various', title: 'Party Bombs Vol. 3' }, { id: 34691085, artist: 'Various', title: 'Dance And Listen 002' },
  { id: 22100878, artist: 'Nativo (6)', title: 'Luna Blum EP' }, { id: 12185080, artist: 'Charlie', title: 'Spacer Woman' }
];
const rows = LM.parseSheetText(fs.readFileSync(path.join(__dirname, 'fixtures/local-match/planilla-prueba.csv'), 'utf8'));
const mapping = { 0: 'artist', 1: 'title', 2: 'price', 3: 'condition', 4: 'format', 5: 'discogs_id' };
const result = () => {
  const m = LM.matchLocalCatalog(wants, rows, mapping);
  return Object.fromEntries(rows.slice(1).map(r => {
    const x = m.find(mm => mm.rawRow === r);
    return [`${r[0]} - ${r[1]}`, x ? x.wantItem.id : null];
  }));
};

test('coincidencias reales: mayúsculas, "The", guiones, "(Remastered)", "Nativo (6)", enlace de Discogs', () => {
  const r = result();
  assert.strictEqual(r['Yello - Toy'], 9121346);
  assert.strictEqual(r['Sade - Promise (Remastered)'], 3564656);
  assert.strictEqual(r['Smiths - The Queen Is Dead'], 31019308);
  assert.strictEqual(r['Blondie - Parallel Lines'], 15438921);
  assert.strictEqual(r['Impulse - One Six Four One Seven'], 200364);
  assert.strictEqual(r['Ben Delay - Clubmusic Is Dead!'], 935225);
  assert.strictEqual(r['Nativo - Luna Blum EP'], 22100878);
  assert.strictEqual(r['Charlie - Spacer Woman'], 12185080);
});

test('no son el mismo disco: título contenido en otro, otro volumen u otro número, fila con solo el artista', () => {
  const r = result();
  assert.strictEqual(r['YELLO - Toy Box'], null, '"Toy Box" no es "Toy"');
  assert.strictEqual(r['Various - Party Bombs Vol. 2'], null, 'Vol. 2 no es Vol. 3');
  assert.strictEqual(r['Various - Dance And Listen 001'], null, '001 no es 002');
  assert.strictEqual(r['Sade - '], null, 'una fila sin título no es un disco de Sade');
  assert.strictEqual(r['Charly García - Clics Modernos'], null);
});

test('CSV: una celda entre comillas con comas sigue siendo una celda', () => {
  const row = rows.find(r => r[0].startsWith('Crosby'));
  assert.deepStrictEqual(row, ['Crosby, Stills & Nash', 'Déjà Vu', '2000', 'VG+', 'LP', '']);
  assert.deepStrictEqual(LM.parseSheetText('a;b\n"x; y";"dice ""hola"""'), [['a', 'b'], ['x; y', 'dice "hola"']]);
});

test('ID de Discogs: de un enlace al disco o de una celda con el número; no de un número de catálogo en una búsqueda', () => {
  assert.strictEqual(LM.discogsIdFromCell('https://www.discogs.com/search/?q=Anah+22247005&type=release'), null);
  assert.strictEqual(LM.discogsIdFromCell('https://www.discogs.com/es/release/30153506-Punx-Soundcheck-Lifeform'), 30153506);
  assert.strictEqual(LM.discogsIdFromCell('https://www.discogs.com/sell/release/15877344?ev=rb'), 15877344);
  assert.strictEqual(LM.discogsIdFromCell('[r123456]'), 123456);
  assert.strictEqual(LM.discogsIdFromCell('9121346'), 9121346);
  assert.strictEqual(LM.discogsIdFromCell('Catálogo 22247005'), null);
});

test('una sola columna "Nombre" con artista y título juntos (planilla real)', () => {
  const sheet = [['Nombre', 'Precio (UYU)', 'Link'], ['Pet Shop Boys - Please', '600', 'https://www.discogs.com/search/?q=Pet+Shop+Boys+Please'],
    ['Annah - 22Recordings – 22247005', '1000', 'https://www.discogs.com/search/?q=Anah+22247005&type=release']];
  const list = [{ id: 111, artist: 'Pet Shop Boys', title: 'Please' }, { id: 22247005, artist: 'Otro', title: 'Disco' }];
  const m = LM.matchLocalCatalog(list, sheet, { 0: 'title', 1: 'price', 2: 'discogs_id' });
  assert.deepStrictEqual(m.map(x => [x.sellerTitle, x.wantItem.id]), [['Pet Shop Boys - Please', 111]]);
});
