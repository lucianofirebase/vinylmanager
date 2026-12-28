/**
 * Vinyl Stock Manager • Reading Report (js/domain/reading-report.js)
 * Cuenta, por cada oferta de Discogs, qué dato no se pudo leer. El parser informa cada dato ANTES de ponerle un
 * valor supuesto, como { value, text }: value es lo que leyó (null si nada) y text, lo que decía la página ahí.
 * Solo cuenta: no cambia ninguna oferta. Vive en memoria, no se guarda.
 */
(function(global) {
  'use strict';

  const FIELDS = ['media', 'sleeve', 'rating', 'price', 'currency', 'shipping', 'country'];
  const MAX_SAMPLES = 5;
  const SAMPLE_LENGTH = 60;

  // La página dice que no tiene ese dato: es información, no una falla de lectura.
  const SAYS_NONE = {
    sleeve: /not graded|no cover|(?:no|sin) calific|sin funda/i,
    rating: /\bnew seller\b|nuevo vendedor|\b(?:no|sin|0)\s+(?:ratings?|reviews?|feedback|calificaciones|valoraciones|evaluaciones)\b/i,
    // Habla del envío sin ningún importe ni decir que es gratis (eso sería un dato que la app no entendió).
    shipping: /^(?!.*(?:free|frei|grat|kostenlos|offert))\D*(?:shipping|env[ií]o|versand|livraison)\D*$/i
  };

  const clean = (text) => String(text == null ? '' : text).replace(/\s+/g, ' ').trim();

  /** 'read' (leído) | 'none' (Discogs dice que no tiene) | 'empty' (no está) | 'unknown' (hay un texto que no se entiende). */
  function statusOf(field, { value = null, text = '' } = {}) {
    const says = clean(text);
    // El parser junta "Generic", "No Cover" y "Not Graded" en 'Generic'; solo el primero es una funda.
    const grouped = field === 'sleeve' && value === 'Generic';
    if (value != null && !grouped) return 'read';
    if (SAYS_NONE[field] && SAYS_NONE[field].test(says)) return 'none';
    if (value != null) return 'read';
    return says ? 'unknown' : 'empty';
  }

  /** Lectura de una oferta: solo guarda los datos que no se leyeron. fields: { media: { value, text }, … } */
  function readOffer(id, fields) {
    const issues = {};
    FIELDS.forEach(field => {
      const status = statusOf(field, fields[field]);
      if (status !== 'read') issues[field] = { status, text: clean(fields[field] && fields[field].text).slice(0, SAMPLE_LENGTH) };
    });
    return { id: String(id || ''), issues };
  }

  /** Texto sin esas partes, una vez cada una (p. ej. la celda de la tienda sin su nombre ni su país). */
  function textWithout(text, parts) {
    return clean(parts.reduce((rest, part) => rest.replace(part, ' '), String(text || '')).replace(/ships from:|desde:/gi, ' '));
  }

  /** Lectura de una página: rows = filas que trajo; cada una termina en offers, unshippable, noShop o failed. */
  const newPage = (rows) => ({ rows, unshippable: 0, noShop: 0, failed: 0, offers: [] });

  /** Junta las páginas de un disco. Una publicación que se corrió de página mientras se leía cuenta una sola vez. */
  function joinPages(pages) {
    const all = Object.assign(newPage(0), { repeated: 0 });
    const seen = new Set();
    pages.filter(Boolean).forEach(page => {
      ['rows', 'unshippable', 'noShop', 'failed'].forEach(k => { all[k] += page[k]; });
      page.offers.forEach(offer => {
        if (offer.id && seen.has(offer.id)) { all.repeated++; return; }
        seen.add(offer.id);
        all.offers.push(offer);
      });
    });
    return all;
  }

  /** Conteo vacío de un análisis. records: discos medidos; cached: reutilizados, sin medir; unread: no se pudieron leer;
   *  incomplete: de los medidos, los que quedaron con ofertas sin leer. */
  function newReport() {
    const fields = Object.fromEntries(FIELDS.map(f => [f, { none: 0, empty: 0, unknown: 0, samples: { none: [], unknown: [] } }]));
    return { records: 0, cached: 0, unread: 0, incomplete: 0, rows: 0, offers: 0, repeated: 0, unshippable: 0, noShop: 0, failed: 0, fields };
  }

  /** Suma al conteo el resultado de un disco (scanSingleRelease). */
  function addRecord(report, result) {
    if (result.isFromCache) { report.cached++; return report; }
    if (result.scanFailed || !result.reading) { report.unread++; return report; }
    const { offers, ...counts } = result.reading;
    report.records++;
    if (result.partial) report.incomplete++;
    report.offers += offers.length;
    Object.keys(counts).forEach(k => { report[k] += counts[k]; });
    offers.forEach(({ issues }) => Object.entries(issues).forEach(([field, { status, text }]) => {
      const total = report.fields[field];
      total[status]++;
      // Muestras de lo que decía la página, para comprobar con páginas reales que se clasificó bien.
      const samples = total.samples[status];
      if (samples && samples.length < MAX_SAMPLES && !samples.includes(text)) samples.push(text);
    }));
    return report;
  }

  /**
   * Lo que se cuenta al terminar, o null si no se midió nada. listSize: cuántos discos tiene la lista.
   * → { offers, missing: [{ field, n }], failed, unread, incomplete, cached, others }
   *   missing: lo que no estaba y lo que no se entendió (lo que Discogs dice que no tiene no es un dato que faltó leer)
   *   failed:  ofertas que no se pudieron leer; una fila sin tienda es una de ellas
   *   others:  discos de la lista que esta medición no vio (análisis cancelado, o retomado al reabrir la app)
   */
  function summary(report, listSize) {
    if (!report) return null;
    const { records, offers, unread, incomplete, cached } = report;
    const failed = report.failed + report.noShop;
    if (!offers && !failed && !unread) return null;
    const missing = FIELDS.map(field => ({ field, n: report.fields[field].empty + report.fields[field].unknown })).filter(({ n }) => n > 0);
    return { offers, missing, failed, unread, incomplete, cached, others: Math.max(0, listSize - records - unread - cached) };
  }

  const ReadingReport = { FIELDS, statusOf, readOffer, textWithout, newPage, joinPages, newReport, addRecord, summary };

  global.ReadingReport = ReadingReport;
  if (typeof module !== 'undefined' && module.exports) module.exports = ReadingReport;
})(typeof window !== 'undefined' ? window : globalThis);
