require('./helpers/i18n.js');
/**
 * Regresión: datos de precios que la app mostraba como ciertos sin serlo.
 * - Una moneda sin cotización se convertía 1 a 1 como si fueran dólares (rand, peso mexicano "MX$").
 * - El "ahorro en flete" era una fórmula fija (mínimo 24 USD), aun comprando un solo disco.
 */
const { test, describe } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { CURRENCY_MAP, CurrencyService } = require('../discogs-match-extension/js/domain/currency-service.js');
const OptimizerService = require('../discogs-match-extension/js/domain/optimizer-service.js');

describe('monedas', () => {
  test('toda moneda que el parser puede asignar tiene cotización', () => {
    const src = fs.readFileSync(path.join(__dirname, '../discogs-match-extension/js/domain/discogs-parser.js'), 'utf8');
    const codes = new Set([...src.matchAll(/currency = '([A-Z]{3})'/g)].map(m => m[1]));
    assert.ok(codes.size > 5);
    for (const code of codes) assert.ok(CURRENCY_MAP[code] && CURRENCY_MAP[code].rate > 0, `falta cotización de ${code}`);
  });

  test('los pesos (ARS, CLP, COP, UYU) no se muestran con el mismo "$" que el dólar', () => {
    for (const code of ['ARS', 'CLP', 'COP', 'UYU']) {
      assert.notStrictEqual(CURRENCY_MAP[code].symbol, CURRENCY_MAP.USD.symbol, code);
    }
    assert.ok(CurrencyService.formatPrice(1000, 'ARS', 'ARS').startsWith('AR$'));
  });

  test('un estimado va con "≈" pegado y sin centavos; si no llega a 1, con centavos para que no parezca 0', () => {
    const est = (...a) => CurrencyService.formatEstimate(...a);
    assert.deepStrictEqual([est(71.5), est(-71.2), est(0.4), est(null), est(20.3, 'USD', Math.ceil), est(20.000001, 'USD', Math.ceil)],
      ['≈\u00a0$72', '≈\u00a0$-71', '≈\u00a0$0.40', '—', '≈\u00a0$21', '≈\u00a0$20']);
  });

  test('"MX$" es peso mexicano y "ZAR" es rand, no dólares', () => {
    assert.strictEqual(CurrencyService.detectCurrencyInContext('MX$350.00'), 'MXN');
    assert.strictEqual(CurrencyService.detectCurrencyInContext('ZAR 300.00'), 'ZAR');
    assert.ok(CurrencyService.convertPrice(300, 'ZAR', 'USD') < 50);
  });
});

describe('ahorro por consolidar envío', () => {
  // Envío de prueba: 10 por paquete + 2 por disco extra.
  const calc = (_s, ls) => (ls.length ? 10 + (ls.length - 1) * 2 : 0);

  test('un solo disco no tiene ahorro', () => {
    assert.strictEqual(OptimizerService.consolidatedShippingSavings({ listings: [{}] }, calc), 0);
  });

  test('tres discos: tres envíos sueltos contra un paquete', () => {
    // separados: 3 × 10 = 30; juntos: 10 + 2 × 2 = 14
    assert.strictEqual(OptimizerService.consolidatedShippingSavings({ listings: [{}, {}, {}] }, calc), 16);
  });
});
