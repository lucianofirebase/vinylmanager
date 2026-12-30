/**
 * Vinyl Stock Manager • Volver al disco que abriste (js/ui/record-origin.js)
 * rememberRecordOrigin(botón), al abrir el detalle de un disco; returnToRecordOrigin(), al cerrarlo: el foco vuelve a ese
 * botón y su fila, tarjeta o renglón se señala un momento (pointAtRecord, go-to-shop.js). Si la lista se redibujó
 * mientras tanto, lo busca por sus datos. Lo usa modals.js.
 */
const RECORD_PLACES = '.seller-listing-row, .reco, .scan-change, .st-disc, .not-for-sale-row, .stats-album-layout';
let recordOrigin = null; // { el, selector, index }: index, cuál es entre los iguales (un disco puede estar en dos listas)

function rememberRecordOrigin(el) {
  const selector = [...el.attributes].filter(a => /^data-(?!tooltip)/.test(a.name)).map(a => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
  recordOrigin = { el, selector, index: selector ? [...document.querySelectorAll(selector)].indexOf(el) : -1 };
}

// point: false si al cerrar se va a otro lado ("Ver la tienda").
function returnToRecordOrigin(point) {
  if (!recordOrigin) return;
  const { el, selector, index } = recordOrigin;
  recordOrigin = null;
  const same = el.isConnected || !selector ? [el] : [...document.querySelectorAll(selector)];
  const back = same[index] || same[0];
  if (!back || !back.isConnected) return;
  back.focus({ preventScroll: true });
  const place = back.closest(RECORD_PLACES);
  if (!point || !place || !place.checkVisibility()) return;
  const { top, bottom } = place.getBoundingClientRect();
  if (bottom < 0 || top > innerHeight) place.scrollIntoView({ block: 'center' });
  pointAtRecord(place);
}
