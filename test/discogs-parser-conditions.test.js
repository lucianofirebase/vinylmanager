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

test('Discogs en español: el texto de ayuda no cambia el estado ("música" no es Mint)', () => {
  // Texto real de una oferta en /es/sell/release (estado VG y VG+).
  const vg = '  Estado del soporte:  Soporte:   Very Good (VG)\n     Evidente desgaste de los surcos y arañazos leves. El ruido superficial no supera a la música.\n\n Condición de la funda: Funda: Very Good (VG)  ';
  const vgPlus = '  Estado del soporte:  Soporte:   Very Good Plus (VG+)\n     Mostrará algunas señales de que ha sido reproducido o manipulado por un dueño anterior que cuidó muy bien de él.\n\n Condición de la funda: Funda: Generic  ';
  assert.deepStrictEqual(DiscogsParser.parseConditionText(vg, 'Very Good (VG)'), { mediaCondition: 'VG', sleeveCondition: 'VG' });
  assert.deepStrictEqual(DiscogsParser.parseConditionText(vgPlus), { mediaCondition: 'VG+', sleeveCondition: 'Generic' });
  assert.strictEqual(DiscogsParser.gradeFromText('Near Mint (NM or M-)'), 'NM');
  assert.strictEqual(DiscogsParser.gradeFromText('Mint (M)'), 'M');
});
