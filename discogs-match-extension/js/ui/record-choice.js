/**
 * Vinyl Stock Manager • Qué discos entran en la cuenta (js/ui/record-choice.js)
 * La casilla de cada disco de una tienda: desmarcado, no suma en el total de la tienda, en las pestañas de orden,
 * en "Tu compra", en las opciones de compra ni en "Al carrito". Vale para esta sesión y sigue al cambiar filtros.
 * Las cuentas las hace FilterEngine.priceSeller; acá está lo elegido y el redibujo de la tarjeta.
 */

const excludedRecords = new Set(); // "tienda|disco"

function isRecordExcluded(seller, listing) {
  return excludedRecords.has(seller.name + '|' + listing.releaseId);
}

// Con qué se calcula el total de cada tienda (FilterEngine.applyFilters y priceSeller).
function sellerPricing() {
  return { shippingOf: (seller, listings) => calculateSellerShipping(seller, listings), isExcluded: isRecordExcluded };
}

// Parte del envío que le toca a cada disco marcado.
function sellerBundleShipping(seller) {
  const listings = FilterEngine.buyable(seller);
  return listings.length ? calculateSellerShipping(seller, listings) / listings.length : 0;
}

function excludedCountHTML(n) {
  return n > 0 ? `<span class="shop-excluded">${t('shop.excluded', { n })}</span>` : '';
}

// La tienda con más discos de las que se ven: contra ella se compara la barra de cada tarjeta.
function mostRecordsInAShop() {
  return (state.visibleSellers || []).reduce((max, s) => Math.max(max, FilterEngine.buyable(s).length), 0);
}

// Redibuja el resumen de la tarjeta sin tocar sus filas: no se pierden la página, el orden ni el foco.
function refreshSellerCardSummary(seller) {
  const card = document.getElementById('seller-card-' + seller.name);
  if (!card) return;
  const searchQuery = filterSearchRelease ? filterSearchRelease.value.trim().toLowerCase() : '';
  const fresh = createSellerCard(seller, 0, { searchQuery, priorityIds: [] });
  bindResultsGridEvents(fresh);
  card.className = fresh.className;
  card.querySelector('.shop-head').replaceWith(fresh.querySelector('.shop-head'));
  const bundle = `${t('row.bundle')} ${formatPrice(sellerBundleShipping(seller), seller.currency)}`;
  card.querySelectorAll('.row-bundle').forEach(el => { el.textContent = bundle; });
  watchShippingPolicyBadges([card]);
}

document.addEventListener('change', (e) => {
  const box = e.target.closest('[data-include-record]');
  if (!box) return;
  const row = box.closest('.seller-listing-row');
  const seller = (state.visibleSellers || []).find(s => s.name === row.dataset.seller);
  if (!seller) return;
  const key = seller.name + '|' + box.dataset.includeRecord;
  if (box.checked) excludedRecords.delete(key); else excludedRecords.add(key);
  row.classList.toggle('is-out', !box.checked);
  FilterEngine.priceSeller(seller, sellerPricing());
  refreshSellerCardSummary(seller);
  renderSortTabs(state.visibleSellers);
  renderSmartPurchase(state.visibleSellers); // y con ella, el presupuesto y "Tu compra"
});
