const { test, describe } = require('node:test');
const assert = require('node:assert');
const DiscogsParser = require('../discogs-match-extension/js/domain/discogs-parser.js');

const parse = (text, sleeve) => DiscogsParser.parseConditionText(text, sleeve);

describe('DiscogsParser.parseConditionText', () => {
  test('formato con etiquetas: la funda no se confunde con el disco', () => {
    assert.deepStrictEqual(parse('Media: Near Mint (NM or M-) Sleeve: Very Good Plus (VG+)'), { mediaCondition: 'NM', sleeveCondition: 'VG+' });
  });

  test('una funda Near Mint no convierte en NM a un disco VG+', () => {
    assert.deepStrictEqual(parse('Media: Very Good Plus (VG+) Sleeve: Near Mint (NM or M-)'), { mediaCondition: 'VG+', sleeveCondition: 'NM' });
  });

  test('formato corto "disco / funda"', () => {
    assert.deepStrictEqual(parse('Very Good (VG) / Good Plus (G+)'), { mediaCondition: 'VG', sleeveCondition: 'G+' });
  });

  test('"Media Condition:" / "Sleeve Condition:" y fundas sin grado', () => {
    assert.deepStrictEqual(parse('Media Condition: Good (G) Sleeve Condition: Generic'), { mediaCondition: 'G', sleeveCondition: 'Generic' });
    assert.strictEqual(parse('Media: Mint (M) Sleeve: No Cover').sleeveCondition, 'Generic');
  });

  test('el texto de la funda puede venir aparte (elemento propio en la página)', () => {
    assert.deepStrictEqual(parse('Media Condition: Mint (M)', 'Fair (F)'), { mediaCondition: 'M', sleeveCondition: 'F' });
  });

  test('sin dato de funda o sin texto: valores por defecto', () => {
    assert.deepStrictEqual(parse('Mint (M)'), { mediaCondition: 'M', sleeveCondition: 'VG' });
    assert.deepStrictEqual(parse(''), { mediaCondition: 'VG+', sleeveCondition: 'VG' });
  });
});
