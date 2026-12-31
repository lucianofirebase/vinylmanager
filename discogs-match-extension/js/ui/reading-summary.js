/**
 * Vinyl Stock Manager • Resumen de lectura (js/ui/reading-summary.js)
 * Línea arriba del listado, y también si ninguna tienda pasa los filtros: cuántas ofertas leyó el último análisis y qué dato faltó en cuántas. Los números salen de
 * ReadingReport.summary (js/domain/reading-report.js); sin nada medido, no aparece. Tampoco si después
 * se releyeron discos o cambió la lista (scanner.js borra la medición): esos números ya no serían los de lo que se ve.
 */
function readingSummaryText({ offers, missing, failed, unread, incomplete, cached, others }) {
  const lacking = missing.length ? `${missing.map(({ field, n }) => t(`reading.no.${field}`, { n })).join(', ')}.` : t('reading.complete');
  return [
    t('reading.offers', { n: offers }),
    offers ? lacking : '',
    failed ? t('reading.failed', { n: failed }) : '',
    unread ? t('reading.unread', { n: unread }) : '',
    incomplete ? t('reading.incomplete', { n: incomplete }) : '',
    cached ? t('reading.cached', { n: cached }) : '',
    others ? t('reading.others', { n: others }) : ''
  ].filter(Boolean).join(' ');
}

function renderReadingSummary() {
  const summary = ReadingReport.summary(state.readingReport, state.wants.length);
  document.querySelectorAll('.reading-summary').forEach(root => {
    root.hidden = !summary;
    root.textContent = summary ? readingSummaryText(summary) : '';
  });
}
