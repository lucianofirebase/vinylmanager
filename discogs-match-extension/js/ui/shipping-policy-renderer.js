/**
 * Vinyl Stock Manager • Shipping Policy Renderer (js/ui/shipping-policy-renderer.js)
 * Official v3 shipping policy badge rendering & batch verification UI.
 */

function buildShippingPolicyBadgeHtml(policy, buyerCountryVal) {
  const countryName = escapeHTML(buyerCountryVal || 'tu país');
  const flag = typeof getCountryFlag === 'function' ? getCountryFlag(buyerCountryVal) : '📦';

  if (!policy || policy.status === 'loading') {
    return `<span class="inline-flex items-center gap-1 border border-neutral-300 bg-neutral-50 text-neutral-600 px-2 py-0.5 text-[9.5px] font-mono uppercase font-medium shadow-2xs" title="Consultando políticas oficiales de envío en Discogs">
      <span class="text-[11px]">⏳</span>
      <span>Consultando envío...</span>
    </span>`;
  }

  if (policy.status === 'error') {
    return `<span class="inline-flex items-center gap-1 border border-neutral-200 bg-neutral-50 text-neutral-500 px-2 py-0.5 text-[9.5px] font-mono uppercase shadow-2xs" title="${escapeHTML(policy.error || 'Información de envío no disponible')}">
      <span>ℹ️ Información de envío no disponible</span>
    </span>`;
  }

  if (policy.shipsToCountry === false || policy.status === 'not_shippable') {
    return `<span class="inline-flex items-center gap-1 border border-rose-300 bg-rose-50 text-rose-800 px-2 py-0.5 text-[9.5px] font-mono uppercase font-bold shadow-2xs">
      <span>🚫 No realiza envíos a ${countryName}</span>
    </span>`;
  }

  // Seller ships to country
  if (policy.freeShipping && policy.freeShippingMinimum != null) {
    const formatted = policy.formattedFreeShippingMinimum || `${policy.currency || 'EUR'} ${policy.freeShippingMinimum}`;
    return `<span class="inline-flex items-center gap-1.5 flex-wrap">
      <span class="inline-flex items-center gap-1 border border-emerald-400 bg-emerald-50 text-emerald-900 px-2 py-0.5 text-[9.5px] font-mono uppercase font-bold shadow-2xs" data-tooltip="Envío gratis garantizado para compras mayores a este importe" data-tooltip-pos="top">
        <span>🚚 Envío gratis desde ${escapeHTML(formatted)}</span>
      </span>
      <span class="inline-flex items-center gap-1 border border-hairline-light bg-surface-low text-pitch-black px-1.5 py-0.5 text-[9px] font-mono uppercase font-semibold">
        <span>${flag} Envíos a ${countryName}</span>
      </span>
    </span>`;
  }

  return `<span class="inline-flex items-center gap-1 border border-blue-300 bg-blue-50 text-blue-900 px-2 py-0.5 text-[9.5px] font-mono uppercase font-bold shadow-2xs">
    <span>🚚 Envío disponible a ${countryName}</span>
  </span>`;
}

function updateSellerShippingBadgeInDOM(sellerName, policy, country) {
  const badgeEl = document.getElementById(`shipping-policy-badge-${sellerName}`);
  if (badgeEl) {
    badgeEl.innerHTML = buildShippingPolicyBadgeHtml(policy, country);
  }
}

let isPolicyBatchLoading = false;
// Último pedido que llegó con un lote en curso (p. ej. el usuario cambió de país): se atiende al terminar.
let pendingPolicyRequest = null;

function activePolicyCountry() {
  return ((typeof state !== 'undefined' && state?.buyerCountry) || (buyerCountry && buyerCountry.value) || '').trim();
}

async function loadSellerShippingPolicies(sellers, buyerCountryVal) {
  if (!sellers || sellers.length === 0) return;
  if (isPolicyBatchLoading) {
    pendingPolicyRequest = { sellers, buyerCountryVal };
    return;
  }
  const policyService = (typeof discogsShippingService !== 'undefined' && discogsShippingService) || (typeof window !== 'undefined' && window.discogsShippingService);
  if (!policyService || typeof policyService.getSellerShippingPolicy !== 'function') return;

  const targetCountry = (buyerCountryVal || (typeof state !== 'undefined' && state?.buyerCountry ? state.buyerCountry : 'Uruguay')).trim();

  // Find sellers in current filtered view that haven't loaded policy for targetCountry yet
  const candidates = sellers.filter(s => s && s.name && (!s.shippingPolicy || s.shippingPolicy.country !== targetCountry));
  if (candidates.length === 0) return;

  isPolicyBatchLoading = true;
  let updatedFreeShipping = false;
  try {
    const batch = candidates.slice(0, 20); // Top 20 sellers in view

    // Si el país cambia a mitad del lote, se corta: sus respuestas ya no corresponden a las tarjetas.
    const countryChanged = () => { const now = activePolicyCountry(); return Boolean(now) && now !== targetCountry; };
    for (const seller of batch) {
      if (countryChanged()) break;
      let sId = seller.sellerId;
      if (!sId && typeof resolveSellerId === 'function') {
        try {
          sId = await resolveSellerId(seller.name);
          if (sId) seller.sellerId = sId;
        } catch (e) {}
      }

      if (!sId) {
        seller.shippingPolicy = {
          sellerId: null,
          country: targetCountry,
          shipsToCountry: false,
          freeShipping: false,
          status: 'error',
          error: 'ID de vendedor no disponible'
        };
        updateSellerShippingBadgeInDOM(seller.name, seller.shippingPolicy, targetCountry);
        continue;
      }

      try {
        const policy = await policyService.getSellerShippingPolicy(sId, targetCountry);
        if (countryChanged()) break;
        seller.shippingPolicy = policy;

        // If free shipping is officially confirmed, link to seller properties for threshold math
        if (policy && policy.freeShipping && policy.freeShippingMinimum != null) {
          seller.aspBannerThreshold = {
            amount: policy.freeShippingMinimum,
            currency: policy.currency || 'USD',
            scope: 'asp_banner',
            raw: `Envío gratis desde ${policy.formattedFreeShippingMinimum || policy.freeShippingMinimum}`
          };
          seller.freeShippingThreshold = seller.aspBannerThreshold;
          let thresholdInSellerCurrency = seller.freeShippingThreshold.amount;
          if (seller.freeShippingThreshold.currency && seller.currency && seller.freeShippingThreshold.currency !== seller.currency && typeof CURRENCY_MAP !== 'undefined') {
            const threshRate = CURRENCY_MAP[seller.freeShippingThreshold.currency]?.rate || 1.0;
            const sellerRate = CURRENCY_MAP[seller.currency]?.rate || 1.0;
            thresholdInSellerCurrency = (thresholdInSellerCurrency / threshRate) * sellerRate;
          }
          seller.hasFreeShippingUnlocked = (seller.subtotal || 0) >= thresholdInSellerCurrency;
          updatedFreeShipping = true;
        } else if (policy && (policy.shipsToCountry === false || policy.freeShipping === false)) {
          if (!seller.freeShippingThreshold || seller.freeShippingThreshold.scope === 'asp_banner') {
            seller.aspBannerThreshold = null;
            seller.freeShippingThreshold = null;
            seller.hasFreeShippingUnlocked = false;
          }
        }

        updateSellerShippingBadgeInDOM(seller.name, policy, targetCountry);
      } catch (err) {
        seller.shippingPolicy = {
          sellerId: sId,
          country: targetCountry,
          status: 'error',
          error: err.message
        };
        updateSellerShippingBadgeInDOM(seller.name, seller.shippingPolicy, targetCountry);

        if (err.message && (err.message.includes('401') || err.status === 401)) {
          console.warn('[DiscogsShippingService] 401 Unauthorized en shipping policies. Deteniendo lote para evitar spam.');
          break;
        }
      }

      // Gentle 200ms spacing
      await new Promise(r => setTimeout(r, 200));
    }
  } finally {
    isPolicyBatchLoading = false;
    const pending = pendingPolicyRequest;
    pendingPolicyRequest = null;
    if (pending) loadSellerShippingPolicies(pending.sellers, pending.buyerCountryVal);
    if (updatedFreeShipping && typeof filterFreeShipping !== 'undefined' && filterFreeShipping && filterFreeShipping.checked && typeof renderResults === 'function') {
      renderResults();
    }
  }
}

let isVerifyingAsp = false;

// Delegated listener for CSP-compliant shipping estimate warning button clicks
if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.shipping-estimate-warning');
    if (btn) {
      e.stopPropagation();
      e.preventDefault();
      const sName = btn.getAttribute('data-seller-name');
      const sId = btn.getAttribute('data-seller-id');
      const sFrom = btn.getAttribute('data-ships-from');
      if (typeof window.checkManualSellerShipping === 'function') {
        window.checkManualSellerShipping(sName, sId ? Number(sId) : null, sFrom || '');
      }
    }
  });
}

async function verifyDisplayedSellersAsp(displayedSellers) {
  if (isVerifyingAsp || !displayedSellers || displayedSellers.length === 0) return;
  if (typeof isAspRateLimited === 'function' && isAspRateLimited()) return;
  
  // Find sellers in view that haven't been checked yet, prioritized by match count descending
  const unchecked = displayedSellers
    .filter(s => s && s.name && !s.aspChecked)
    .sort((a, b) => ((b.displayListings || b.listings || []).length) - ((a.displayListings || a.listings || []).length));
    
  if (unchecked.length === 0) return;

  isVerifyingAsp = true;
  try {
    const buyerCountryVal = (buyerCountry ? buyerCountry.value : (typeof state !== 'undefined' && state && state.buyerCountry ? state.buyerCountry : '')) || '';

    // Prioritize official Discogs v3 shipping policies API over legacy ASP banner scraping
    if (typeof loadSellerShippingPolicies === 'function' && buyerCountryVal) {
      await loadSellerShippingPolicies(displayedSellers, buyerCountryVal);
    }

    // Prioritize top sellers with multiple matches or significant subtotal (checking 150 sellers causes 429 blocks)
    const isFreeShipFilterActive = filterFreeShipping && filterFreeShipping.checked;
    const maxBatch = isFreeShipFilterActive ? 15 : 8;
    const batch = unchecked.slice(0, maxBatch);
    const CONCURRENCY = 1; // Strictly sequential through proxy tab to avoid Discogs 429 rate limit
    let updatedAny = false;

    for (let i = 0; i < batch.length; i += CONCURRENCY) {
      if (typeof isAspRateLimited === 'function' && isAspRateLimited()) {
        console.warn('[ASP Banner] Deteniendo verificación automática por rate-limit activo (429).');
        break;
      }

      const chunk = batch.slice(i, i + CONCURRENCY);
      let chunkUpdated = false;
      let performedNetworkFetch = false;

      for (const seller of chunk) {
        seller.aspChecked = true;
        if (seller.shippingPolicy && seller.shippingPolicy.country === buyerCountryVal && seller.shippingPolicy.status !== 'error') {
          continue;
        }
        let thresh = typeof getCachedAspBanner === 'function' ? getCachedAspBanner(seller.name, buyerCountryVal) : undefined;
        // Legacy shop-page-api/sell_item endpoint is deprecated (422); rely on official v3 shippingPolicy above.

        if (thresh) {
          console.log(`[ASP Banner] Official banner detected for ${seller.name}:`, thresh);
          seller.aspBannerThreshold = thresh;
          seller.freeShippingThreshold = thresh;
          
          const activeListings = seller.displayListings || seller.listings || [];
          const activeSubtotal = activeListings.reduce((sum, item) => sum + (item.priceVal || 0), 0);
          seller.estimatedShipping = calculateSellerShipping(seller, activeListings);
          seller.totalPrice = activeSubtotal + seller.estimatedShipping;
          
          if (seller.freeShippingThreshold && seller.freeShippingThreshold.amount > 0) {
            let thresholdInSellerCurrency = seller.freeShippingThreshold.amount;
            if (seller.freeShippingThreshold.currency && seller.currency && seller.freeShippingThreshold.currency !== seller.currency) {
              const threshRate = (typeof CURRENCY_MAP !== 'undefined' && CURRENCY_MAP[seller.freeShippingThreshold.currency]?.rate) || 1.0;
              const sellerRate = (typeof CURRENCY_MAP !== 'undefined' && CURRENCY_MAP[seller.currency]?.rate) || 1.0;
              thresholdInSellerCurrency = (thresholdInSellerCurrency / threshRate) * sellerRate;
            }
            seller.hasFreeShippingUnlocked = activeSubtotal >= thresholdInSellerCurrency;
          }

          updatedAny = true;
          chunkUpdated = true;
        } else if (thresh === null) {
          // Confirmed negative: seller does not offer free shipping to this destination country
          if (seller.freeShippingThreshold || seller.aspBannerThreshold || seller.hasFreeShippingUnlocked) {
            seller.aspBannerThreshold = null;
            seller.freeShippingThreshold = null;
            seller.hasFreeShippingUnlocked = false;
            const activeListings = seller.displayListings || seller.listings || [];
            const activeSubtotal = activeListings.reduce((sum, item) => sum + (item.priceVal || 0), 0);
            seller.estimatedShipping = calculateSellerShipping(seller, activeListings);
            seller.totalPrice = activeSubtotal + seller.estimatedShipping;
            updatedAny = true;
            chunkUpdated = true;
          }
        }
      }

      if (chunkUpdated) {
        scheduleAspRenderResults();
      }

      if (performedNetworkFetch) {
        // Safe 1000ms delay between storefront page scrapes to keep Discogs happy
        await new Promise(r => setTimeout(r, 1000));
      }
    }

    if (updatedAny) {
      if (aspRenderDebounceTimer) {
        clearTimeout(aspRenderDebounceTimer);
        aspRenderDebounceTimer = null;
      }
      renderResults();
    }
  } catch (e) {
    console.warn('[ASP Banner] Error in verifyDisplayedSellersAsp:', e);
  } finally {
    isVerifyingAsp = false;
  }
}
