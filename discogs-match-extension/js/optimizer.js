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
  // Mismas ofertas que suma la tarjeta del ranking: las que pasan el filtro de estado y están marcadas,
  // no todas las del vendedor. Copia superficial: no se toca el vendedor original.
  const visibleSellers = filteredSellers.map(s => ({ ...s, listings: FilterEngine.buyable(s), forSaleTotal: s.listings.length - (s.displayListings || s.listings).length + FilterEngine.buyable(s).length })).filter(s => s.listings.length);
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
  // El título solo se ve con un monto puesto (purchase.css): separa esto de las opciones del presupuesto.
  smartPurchaseCard.innerHTML = `<h2 class="smart-heading">${t('smart.heading')}</h2>${bentoGridHtml}`;

  smartPurchaseCard.style.display = 'block';

  revealSmartPurchase(smartPurchaseCard);

  bindSmartPurchaseEvents(smartPurchaseCard);
}
