/**
 * Vinyl Stock Manager • Purchase Optimizer Module (js/optimizer.js)
 * Coordina la tarjeta "compra inteligente": cálculo en OptimizerService, HTML y eventos en ui/smart-purchase-renderer.js
 */

function renderSmartPurchase(filteredSellers) {
  const smartPurchaseCard = document.getElementById('smart-purchase-card');
  if (!smartPurchaseCard) return;

  const priorityIds = state.wants.filter(w => w.isPriority).map(w => w.id);
  const priorityFilterActive = filterPriorityOnly.checked && priorityIds.length > 0;
  const targetReleases = priorityFilterActive ? priorityIds : state.wants.map(w => w.id);

  // Opción A (más discos) y B (mejor costo promedio): cálculo en OptimizerService (etapa 3.3)
  // Mismas ofertas que muestra la tarjeta del ranking: las que pasan el filtro de estado (displayListings),
  // no todas las del vendedor. Copia superficial: no se toca el vendedor original.
  const visibleSellers = filteredSellers.map(s => (s.displayListings ? { ...s, listings: s.displayListings, forSaleTotal: s.listings.length } : s));
  const candidates = OptimizerService.calculateSmartPurchaseCandidates(visibleSellers, targetReleases, state.wants.length);
  // Las tiendas recomendadas necesitan su tabla de envío aunque su tarjeta no esté en pantalla.
  if (candidates) requestSellerShippingPolicies([candidates.sellerA, candidates.sellerB].filter(Boolean).map(c => c.seller.name));
  // "¿Cuánto querés gastar?": las compras que entran en el presupuesto, con las mismas tiendas y discos.
  updateBudgetPlanner(candidates ? visibleSellers : [], targetReleases);
  updatePurchasePanel();
  if (!candidates) {
    smartPurchaseCard.style.display = 'none';
    return;
  }

  const bentoGridHtml = buildSmartPurchaseHtml(candidates);
  smartPurchaseCard.className = 'smart-purchase-card w-full';
  smartPurchaseCard.innerHTML = bentoGridHtml;

  smartPurchaseCard.style.display = 'block';

  revealSmartPurchase(smartPurchaseCard);

  bindSmartPurchaseEvents(smartPurchaseCard);
}
