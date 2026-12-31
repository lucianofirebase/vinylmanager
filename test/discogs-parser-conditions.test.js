const { test, describe } = require('node:test');
const assert = require('node:assert');
const DiscogsParser = require('../discogs-match-extension/js/domain/discogs-parser.js');

const parse = (text, sleeveText) => { const { media, sleeve } = DiscogsParser.readConditionText(text, sleeveText); return { media, sleeve }; };

describe('DiscogsParser.readConditionText', () => {
  test('formato con etiquetas: la funda no se confunde con el disco', () => {
    assert.deepStrictEqual(parse('Media: Near Mint (NM or M-) Sleeve: Very Good Plus (VG+)'), { media: 'NM', sleeve: 'VG+' });
  });

  test('una funda Near Mint no convierte en NM a un disco VG+', () => {
    assert.deepStrictEqual(parse('Media: Very Good Plus (VG+) Sleeve: Near Mint (NM or M-)'), { media: 'VG+', sleeve: 'NM' });
  });

  test('formato corto "disco / funda"', () => {
    assert.deepStrictEqual(parse('Very Good (VG) / Good Plus (G+)'), { media: 'VG', sleeve: 'G+' });
  });

  test('"Media Condition:" / "Sleeve Condition:" y fundas sin grado: cada una es un dato distinto', () => {
    assert.deepStrictEqual(parse('Media Condition: Good (G) Sleeve Condition: Generic'), { media: 'G', sleeve: 'Generic' });
    assert.strictEqual(parse('Media: Mint (M) Sleeve: No Cover').sleeve, 'No Cover');
    assert.strictEqual(parse('Media: Mint (M) Sleeve: Not Graded').sleeve, 'Not Graded');
    assert.strictEqual(parse('Media: Mint (M)', 'Sin funda').sleeve, 'No Cover');
    assert.strictEqual(parse('Media: Mint (M)', 'Near Mint (NM or M-) not graded by a pro').sleeve, 'NM', 'el código manda');
  });

  test('el texto de la funda puede venir aparte (elemento propio en la página)', () => {
    assert.deepStrictEqual(parse('Media Condition: Mint (M)', 'Fair (F)'), { media: 'M', sleeve: 'F' });
  });

  test('lo que no se puede leer queda sin dato, no en VG+ ni en VG', () => {
    assert.deepStrictEqual(parse('Mint (M)'), { media: 'M', sleeve: null });
    assert.deepStrictEqual(parse(''), { media: null, sleeve: null });
    assert.deepStrictEqual(parse('Media: ??? Sleeve: ???'), { media: null, sleeve: null });
  });
});

test('Discogs en español: el texto de ayuda no cambia el estado ("música" no es Mint)', () => {
  // Texto real de una oferta en /es/sell/release (estado VG y VG+).
  const vg = '  Estado del soporte:  Soporte:   Very Good (VG)\n     Evidente desgaste de los surcos y arañazos leves. El ruido superficial no supera a la música.\n\n Condición de la funda: Funda: Very Good (VG)  ';
  const vgPlus = '  Estado del soporte:  Soporte:   Very Good Plus (VG+)\n     Mostrará algunas señales de que ha sido reproducido o manipulado por un dueño anterior que cuidó muy bien de él.\n\n Condición de la funda: Funda: Generic  ';
  assert.deepStrictEqual(parse(vg, 'Very Good (VG)'), { media: 'VG', sleeve: 'VG' });
  assert.deepStrictEqual(parse(vgPlus), { media: 'VG+', sleeve: 'Generic' });
  assert.strictEqual(DiscogsParser.gradeFromText('Near Mint (NM or M-)'), 'NM');
  assert.strictEqual(DiscogsParser.gradeFromText('Mint (M)'), 'M');
});
