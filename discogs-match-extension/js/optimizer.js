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
  const candidates = OptimizerService.calculateSmartPurchaseCandidates(filteredSellers, targetReleases, state.wants.length);
  if (!candidates) {
    smartPurchaseCard.style.display = 'none';
    return;
  }

  const bentoGridHtml = buildSmartPurchaseHtml(candidates);
  smartPurchaseCard.className = 'smart-purchase-card w-full mb-8';
  smartPurchaseCard.innerHTML = bentoGridHtml;

  smartPurchaseCard.style.display = 'block';

  revealSmartPurchase(smartPurchaseCard);

  bindSmartPurchaseEvents(smartPurchaseCard);
}
