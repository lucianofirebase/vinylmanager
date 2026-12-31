/**
 * Vinyl Stock Manager • Qué discos entran en la cuenta (js/ui/record-choice.js)
 * La casilla de cada disco de una tienda, y "Todos", que marca o desmarca los que se listan (todas las páginas): desmarcado, no suma en el total de la tienda, en las pestañas de orden,
 * en "Tu compra", en las opciones de compra ni en "Al carrito". Vale para esta sesión y sigue al cambiar filtros.
 * Las cuentas las hace FilterEngine.priceSeller; acá está lo elegido y el redibujo de la tarjeta.
 */

const excludedRecords = new Set(); // "tienda|disco"

const recordKey = (seller, listing) => seller.name + '|' + listing.releaseId;
const isRecordExcluded = (seller, listing) => excludedRecords.has(recordKey(seller, listing));

// Los discos que la tienda lista: los que pasan tus filtros.
const shownRecords = (seller) => seller.displayListings || seller.listings || [];

// Con qué se calcula el total de cada tienda (FilterEngine.applyFilters y priceSeller).
function sellerPricing() {
  return { shippingOf: (seller, listings) => calculateSellerShipping(seller, listings), isExcluded: isRecordExcluded };
}

function excludedCountHTML(n) {
  return n > 0 ? `<span class="shop-excluded">${t('shop.excluded', { n })}</span>` : '';
}

// La tienda con más discos de las que se ven: contra ella se compara la barra de cada tarjeta.
function mostRecordsInAShop() {
  return (state.visibleSellers || []).reduce((max, s) => Math.max(max, FilterEngine.buyable(s).length), 0);
}

// "Todos": marcada, vacía o a medias (eso no se puede escribir en el HTML: hay que ponerlo después de dibujar).
function paintIncludeAll(root, seller) {
  const all = root.querySelector('[data-include-all]');
  if (!all) return;
  const shown = shownRecords(seller), out = shown.filter(l => isRecordExcluded(seller, l)).length;
  all.checked = out === 0;
  all.indeterminate = out > 0 && out < shown.length;
}

// Las casillas de la tarjeta dicen lo elegido.
function paintRecordChoice(card, seller) {
  card.querySelectorAll('[data-include-record]').forEach(box => {
    const out = isRecordExcluded(seller, { releaseId: box.dataset.includeRecord });
    box.checked = !out;
    box.closest('.seller-listing-row').classList.toggle('is-out', out);
  });
  paintIncludeAll(card, seller);
}

// Redibuja el resumen de la tarjeta sin tocar sus filas: no se pierden la página, el orden ni el foco.
function refreshSellerCardSummary(seller) {
  const card = document.getElementById('seller-card-' + seller.name);
  if (!card) return;
  const searchQuery = filterSearchRelease ? filterSearchRelease.value.trim().toLowerCase() : '';
  const fresh = createSellerCard(seller, 0, { searchQuery, priorityIds: [] });
  bindResultsGridEvents(fresh);
  card.className = fresh.className;
  const controls = () => [...card.querySelectorAll('.shop-head :is(button, a)')];
  const focused = controls().indexOf(document.activeElement);
  ['.shop-head', '.shop-foot'].forEach(part => card.querySelector(part).replaceWith(fresh.querySelector(part)));
  if (focused >= 0) controls()[focused]?.focus({ preventScroll: true });
  watchShippingPolicyBadges([card]);
}

document.addEventListener('change', (e) => {
  const box = e.target.closest('[data-include-record], [data-include-all]');
  if (!box) return;
  const seller = (state.visibleSellers || []).find(s => s.name === box.closest('[data-seller]').dataset.seller);
  if (!seller) return;
  const records = box.matches('[data-include-all]') ? shownRecords(seller) : [{ releaseId: box.dataset.includeRecord }];
  records.forEach(l => excludedRecords[box.checked ? 'delete' : 'add'](recordKey(seller, l)));
  paintRecordChoice(box.closest('.seller-card'), seller);
  FilterEngine.priceSeller(seller, sellerPricing());
  refreshSellerCardSummary(seller);
  renderSortTabs(state.visibleSellers);
  renderSmartPurchase(state.visibleSellers); // y con ella, el presupuesto y "Tu compra"
});
