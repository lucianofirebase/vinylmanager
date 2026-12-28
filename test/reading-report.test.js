const { test, describe } = require('node:test');
const assert = require('node:assert');
const ReadingReport = require('../discogs-match-extension/js/domain/reading-report.js');

const status = (field, value, text) => ReadingReport.statusOf(field, { value, text });

describe('ReadingReport.statusOf: leído, "Discogs dice que no tiene" y no leído', () => {
  test('un valor leído es leído, también el 0 de un envío gratis', () => {
    assert.strictEqual(status('media', 'NM', 'Near Mint (NM or M-)'), 'read');
    assert.strictEqual(status('shipping', 0, 'Free shipping'), 'read');
    assert.strictEqual(status('rating', 98.7, '98.7%'), 'read');
  });

  test('la página dice que no tiene: es un dato, no una falla', () => {
    for (const text of ['Not Graded', 'No Cover', 'No calificada', 'Sin funda']) assert.strictEqual(status('sleeve', 'Generic', text), 'none', text);
    assert.strictEqual(status('sleeve', 'Generic', 'Generic'), 'read');
    for (const text of ['New Seller', 'Sin calificaciones', '0 ratings', 'No feedback']) assert.strictEqual(status('rating', null, text), 'none', text);
    for (const text of ['+ shipping', 'Envío a consultar']) assert.strictEqual(status('shipping', null, text), 'none', text);
  });

  test('sin texto falta; con un texto que no se entiende, no se entendió', () => {
    for (const field of ReadingReport.FIELDS) {
      assert.strictEqual(status(field, null, '  \n '), 'empty', field);
      assert.strictEqual(status(field, null, '???'), 'unknown', field);
    }
    assert.strictEqual(status('rating', null, '10 ratings'), 'unknown');
    assert.strictEqual(status('shipping', null, 'Envío gratis desde 50'), 'unknown');
    assert.strictEqual(status('price', undefined, undefined), 'empty');
    // Dicen que es gratis y la app no lo entiende: no es "Discogs no informa el envío".
    for (const text of ['Free shipping on this item', 'Envío gratuito a tu país', 'Versandkostenfrei', 'Livraison offerte']) assert.strictEqual(status('shipping', null, text), 'unknown', text);
  });
});

describe('ReadingReport: sumar páginas y discos', () => {
  const offer = (id, fields = {}) => ReadingReport.readOffer(id, Object.fromEntries(ReadingReport.FIELDS.map(f => [f, { value: 1, text: 'x', ...fields[f] }])));
  const page = (offers, more = {}) => ({ ...ReadingReport.newPage(offers.length + (more.extra || 0)), offers, ...more.counts });

  test('cada fila cuenta una sola vez: oferta, repetida, no envía, sin tienda o perdida', () => {
    const report = ReadingReport.newReport();
    const reading = ReadingReport.joinPages([
      page([offer('1'), offer('2', { media: { value: null, text: '' } })], { extra: 3, counts: { unshippable: 1, noShop: 1, failed: 1 } }),
      page([offer('2', { media: { value: null, text: '' } }), offer('3', { price: { value: null, text: 'Consultar' } })])
    ]);
    ReadingReport.addRecord(report, { reading });
    assert.deepStrictEqual({ rows: report.rows, offers: report.offers, repeated: report.repeated, unshippable: report.unshippable, noShop: report.noShop, failed: report.failed },
      { rows: 7, offers: 3, repeated: 1, unshippable: 1, noShop: 1, failed: 1 });
    assert.strictEqual(report.rows, report.offers + report.repeated + report.unshippable + report.noShop + report.failed);
    assert.deepStrictEqual(report.fields.media, { none: 0, empty: 1, unknown: 0, samples: { none: [], unknown: [] } });
    assert.deepStrictEqual(report.fields.price, { none: 0, empty: 0, unknown: 1, samples: { none: [], unknown: ['Consultar'] } });
    assert.deepStrictEqual(report.fields.sleeve, { none: 0, empty: 0, unknown: 0, samples: { none: [], unknown: [] } });
  });

  test('las ofertas sin número de publicación no se toman por repetidas', () => {
    assert.strictEqual(ReadingReport.joinPages([page([offer(''), offer('')]), page([offer('')])]).offers.length, 3);
  });

  test('los discos guardados y los que no se pudieron leer se cuentan aparte: no traen esta información', () => {
    const report = ReadingReport.newReport();
    ReadingReport.addRecord(report, { reading: page([offer('1')]) });
    ReadingReport.addRecord(report, { isFromCache: true, listings: [{}, {}] });
    ReadingReport.addRecord(report, { scanFailed: true, listings: [] });
    ReadingReport.addRecord(report, { listings: [] });
    assert.deepStrictEqual({ records: report.records, cached: report.cached, unread: report.unread, offers: report.offers }, { records: 1, cached: 1, unread: 2, offers: 1 });
  });

  test('de los textos que no son un dato guarda pocas muestras, cortas y sin repetir', () => {
    const report = ReadingReport.newReport();
    const odd = (i, text) => offer(String(i), { currency: { value: null, text } });
    ReadingReport.addRecord(report, { reading: page(['a', 'a', 'b', 'c', 'd', 'e', 'f', 'x'.repeat(300)].map((text, i) => odd(i, text))) });
    assert.strictEqual(report.fields.currency.unknown, 8);
    assert.deepStrictEqual(report.fields.currency.samples, { none: [], unknown: ['a', 'b', 'c', 'd', 'e'] });
    ReadingReport.addRecord(report, { reading: page([offer('9', { rating: { value: null, text: 'New Seller' } })]) });
    assert.deepStrictEqual(report.fields.rating.samples, { none: ['New Seller'], unknown: [] });
    const long = ReadingReport.newReport();
    ReadingReport.addRecord(long, { reading: page([odd(1, ' x\n  y ' + 'z'.repeat(300))]) });
    assert.strictEqual(long.fields.currency.samples.unknown[0].length, 60);
    assert.ok(long.fields.currency.samples.unknown[0].startsWith('x y z'));
  });
});
