/**
 * Vinyl Stock Manager • Ir a una tienda del listado (js/ui/go-to-shop.js)
 * goToShop(tienda) y goToShopRecord(tienda, disco, publicación): desde cualquier vista, abren la tienda en el listado; la
 * segunda, en la página de ese disco y señalándolo. Si tus filtros esconden la tienda o el disco, se dice.
 * Las usan el detalle de un disco (inspector-sellers.js) y el reproductor (preview-player.js). También el que vuelve de su detalle
 * (record-origin.js) se señala con pointAtRecord. Estilo: motion.css.
 */
const RECORD_POINTED_MS = 2200;
let pointedRecordTimer = null;

const isShopListed = (sellerName) => (state.visibleSellers || []).some(s => s.name === sellerName);

// Deja a la vista el listado de tiendas. false si esa tienda no está.
function openShopList(sellerName) {
  if (!isShopListed(sellerName)) { showToast(t('inspector.shopHidden', { seller: sellerName }), 'info', 5000); return false; }
  if (currentAppView !== 'results-sellers') navigateToView('results-sellers');
  switchTab('sellers', true);
  return true;
}

function goToShop(sellerName) {
  if (openShopList(sellerName)) scrollToSellerCard(sellerName);
}

// Señala un momento dónde está un disco: su fila, su tarjeta o su renglón.
function pointAtRecord(row) {
  clearTimeout(pointedRecordTimer);
  document.querySelectorAll('.is-here').forEach(r => r.classList.remove('is-here'));
  row.classList.remove('is-arriving'); // si no, la llegada de los discos del presupuesto (budget.css) tapa el destello
  void row.offsetWidth; // y si se señala dos veces seguidas, destella de nuevo
  row.classList.add('is-here');
  pointedRecordTimer = setTimeout(() => row.classList.remove('is-here'), RECORD_POINTED_MS);
}

function goToShopRecord(sellerName, releaseId, listingId) {
  if (!openShopList(sellerName)) return;
  expandSellerCard(sellerName);
  const refs = [...document.querySelectorAll(`.seller-listing-row[data-seller="${CSS.escape(sellerName)}"] [data-release-id="${CSS.escape(String(releaseId))}"]`)];
  const ref = refs.find(el => listingId && el.dataset.listingId === String(listingId)) || refs[0];
  if (!ref) {
    showToast(t('shop.recordGone', { seller: sellerName }), 'info', 5000);
    scrollToSellerCard(sellerName);
    return;
  }
  const row = ref.closest('.seller-listing-row');
  goToSellerPage(sellerName, Number(row.dataset.page));
  row.scrollIntoView({ behavior: 'smooth', block: 'center' });
  pointAtRecord(row);
}
