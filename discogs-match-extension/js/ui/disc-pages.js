/**
 * Listas de discos de Estadísticas de a páginas (js/ui/disc-pages.js): favoritos, una sola copia en venta y precio
 * frente a ventas recientes. discPagesHTML(key, items, row) dibuja la lista con "Anterior" y "Siguiente"; cada lista
 * recuerda su página al redibujar (key). También abre el detalle de un disco desde Estadísticas. Estilos: stats.css.
 */
const DISC_PAGE_SIZE = 10;
// Atributos del botón que abre el detalle del disco: con la copia de la lista o, si nadie lo vende, sin copia.
function discInspectAttrs(releaseId, listing) {
  const l = listing || {};
  return `data-inspect-release="${escapeHTML(String(releaseId))}" data-inspect-seller="${escapeHTML(l.sellerName || '')}" data-inspect-listing="${escapeHTML(String(l.listingId || ''))}"`;
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-inspect-release]');
  if (!btn) return;
  const { inspectSeller, inspectRelease, inspectListing } = btn.dataset;
  openQuickInspector(inspectSeller || null, inspectRelease, inspectListing || null);
});

const discPages = new Map(); // key → { items, row, page }

function discPagesBody(list) {
  const total = Math.ceil(list.items.length / DISC_PAGE_SIZE);
  const from = (list.page - 1) * DISC_PAGE_SIZE;
  const shown = list.items.slice(from, from + DISC_PAGE_SIZE);
  const button = (step, label, off) => `<button type="button" data-disc-step="${step}"${off ? ' disabled' : ''}>${label}</button>`;
  return `<ul class="st-discs">${shown.map(list.row).join('')}</ul>${total > 1 ? `
    <div class="st-pages">${button(-1, t('cheap.prev'), list.page === 1)}${button(1, t('cheap.next'), list.page === total)}
      <span role="status">${t('cheap.page', { page: list.page, total })} ${t('cheap.range', { from: from + 1, to: from + shown.length, n: list.items.length })}</span></div>` : ''}`;
}

function discPagesHTML(key, items, row) {
  if (!items.length) return '';
  const last = Math.ceil(items.length / DISC_PAGE_SIZE);
  const list = { items, row, page: Math.min(discPages.get(key)?.page || 1, last) };
  discPages.set(key, list);
  return `<div data-disc-pages="${key}">${discPagesBody(list)}</div>`;
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-disc-step]');
  if (!btn) return;
  const box = btn.closest('[data-disc-pages]');
  const list = discPages.get(box.dataset.discPages);
  const step = Number(btn.dataset.discStep);
  // La última página es más corta: la lista guarda su alto para que los botones no se muevan.
  const height = box.querySelector('.st-discs').offsetHeight;
  list.page += step;
  box.innerHTML = discPagesBody(list);
  box.querySelector('.st-discs').style.minHeight = `${height}px`;
  (box.querySelector(`[data-disc-step="${step}"]:not(:disabled)`) || box.querySelector('[data-disc-step]:not(:disabled)')).focus({ preventScroll: true });
});
