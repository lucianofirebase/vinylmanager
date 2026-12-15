/**
 * Vinyl Stock Manager • Shipping Policy Renderer (js/ui/shipping-policy-renderer.js)
 * Official v3 shipping policy badge rendering & batch verification UI.
 */

function getShippingPolicyService() {
  if (typeof discogsShippingService !== 'undefined' && discogsShippingService) return discogsShippingService;
  return (typeof window !== 'undefined' && window.discogsShippingService) || null;
}

// Nombre del país como lo muestra el selector de país de envío ("Brazil" → "Brasil").
function shippingCountryLabel(country) {
  const value = String(country || '').trim();
  if (!value) return 'tu país';
  const select = typeof document !== 'undefined' ? document.getElementById('buyer-country') : null;
  const option = select ? Array.from(select.options).find(o => o.value === value) : null;
  return (option && option.textContent.replace(/\s*\([A-Z]{2,3}\)\s*$/, '').trim()) || value;
}

// Política del vendedor para el país pedido: la que ya tiene o, si no, la guardada en caché
// (al reagrupar o refrescar un vendedor se crean objetos nuevos y la tarjeta no debe volver a "Consultando").
// No modifica al vendedor: loadSellerShippingPolicies aplica después la política (umbral de envío gratis).
function resolveSellerShippingPolicy(seller, country) {
  if (!seller) return null;
  const target = String(country || '').trim();
  if (seller.shippingPolicy && seller.shippingPolicy.country === target) return seller.shippingPolicy;
  const service = getShippingPolicyService();
  if (target && seller.sellerId && service && typeof service.getFromCache === 'function') {
    const cached = service.getFromCache(Number(seller.sellerId) || seller.sellerId, target);
    if (cached) return cached;
  }
  return seller.shippingPolicy || null;
}

// Estado que ve el usuario: consultando | envía | no envía | a consultar (la política no lo dice o falló).
function shippingPolicyState(policy, country) {
  if (!policy || policy.status === 'loading') return 'loading';
  const target = String(country || '').trim();
  if (policy.country && target && policy.country !== target) return 'loading';
  if (policy.status === 'error') return 'unknown';
  if (policy.status === 'not_shippable' || (policy.status === 'success' && policy.shipsToCountry === false)) return 'no_ships';
  if (policy.shipsToCountry === true) return 'ships';
  return 'unknown';
}

// Método de envío más barato con precio conocido (null si la política no informa costos).
function cheapestShippingMethod(policy) {
  const priced = (policy && Array.isArray(policy.methods) ? policy.methods : [])
    .filter(m => m && typeof m.price === 'number' && isFinite(m.price) && m.price >= 0);
  if (priced.length === 0) return null;
  return priced.reduce((min, m) => (m.price < min.price ? m : min));
}

function shippingStatusChip(state, text, tooltip) {
  const tip = tooltip ? ` data-tooltip="${escapeHTML(tooltip)}" data-tooltip-pos="top"` : '';
  return `<span class="ship-status ship-status--${state} inline-flex items-center gap-1 px-2 py-0.5 text-[9.5px] font-mono uppercase font-bold shadow-2xs" data-ship-state="${state}"${tip}>${text}</span>`;
}

function buildShippingPolicyBadgeHtml(policy, buyerCountryVal) {
  const country = escapeHTML(shippingCountryLabel(buyerCountryVal));
  const state = shippingPolicyState(policy, buyerCountryVal);

  if (state === 'loading') {
    return shippingStatusChip('loading', `<span class="text-[11px]" aria-hidden="true">⏳</span><span>Consultando envío a ${country}…</span>`,
      'Consultando la política de envío del vendedor en Discogs');
  }

  if (state === 'no_ships') {
    return shippingStatusChip('no-ships', `<span aria-hidden="true">✗</span><span>No envía a ${country}</span>`,
      'Según su política de envío en Discogs, este vendedor no envía a tu país');
  }

  if (state === 'unknown') {
    const reason = policy.httpStatus === 401
      ? 'Conectá tu cuenta de Discogs para ver la política de envío del vendedor.'
      : `La política de envío no dice si envía a tu país${policy.error ? ` (${policy.error})` : ''}. Consultalo con el vendedor en Discogs.`;
    return shippingStatusChip('unknown', `<span aria-hidden="true">?</span><span>Envío a ${country}: a consultar</span>`, reason);
  }

  const cheapest = cheapestShippingMethod(policy);
  const cost = cheapest
    ? (cheapest.price === 0 ? ' · gratis' : ` · desde ${escapeHTML(typeof formatPrice === 'function' ? formatPrice(cheapest.price, cheapest.currency || policy.currency) : `${cheapest.currency || policy.currency || ''} ${cheapest.price}`)}`)
    : '';
  const shipsChip = shippingStatusChip('ships', `<span aria-hidden="true">✓</span><span>Envía a ${country}${cost}</span>`,
    cheapest ? `Envío más barato informado por el vendedor (${cheapest.name || 'estándar'})` : 'El vendedor envía a tu país; el costo lo calcula Discogs al comprar');

  if (policy.freeShipping && policy.freeShippingMinimum != null) {
    const formatted = policy.formattedFreeShippingMinimum || `${policy.currency || 'EUR'} ${policy.freeShippingMinimum}`;
    return `<span class="inline-flex items-center gap-1.5 flex-wrap">
      ${shipsChip}
      <span class="inline-flex items-center gap-1 border border-emerald-400 bg-emerald-50 text-emerald-900 px-2 py-0.5 text-[9.5px] font-mono uppercase font-bold shadow-2xs" data-tooltip="Envío gratis garantizado para compras mayores a este importe" data-tooltip-pos="top">
        <span>🚚 Envío gratis desde ${escapeHTML(formatted)}</span>
      </span>
    </span>`;
  }

  return shipsChip;
}

function updateSellerShippingBadgeInDOM(sellerName, policy, country) {
  const badgeEl = document.getElementById(`shipping-policy-badge-${sellerName}`);
  if (badgeEl) {
    badgeEl.innerHTML = buildShippingPolicyBadgeHtml(policy, country);
  }
}

let isPolicyBatchLoading = false;
// Último pedido que llegó con un lote en curso (al refrescar un vendedor o al cambiar de país): se atiende al
// terminar; si no, las tarjetas nuevas quedan en "Consultando envío" para siempre.
let pendingPolicyBatch = null;
// Vendedores cuya tarjeta está en pantalla esperando su política: se consultan aunque estén más abajo de los
// primeros 20 del ranking (antes un vendedor en el puesto 87 quedaba en "Consultando envío" para siempre).
const requestedPolicySellers = new Set();
const POLICY_TOP_SELLERS = 20;

// Une dos pedidos sin repetir vendedores; el objeto más nuevo gana (al reagrupar se crean objetos nuevos).
function mergePolicyRequests(older, newer) {
  const byName = new Map();
  for (const s of [...(older || []), ...(newer || [])]) if (s && s.name) byName.set(s.name, s);
  return [...byName.values()];
}

function activePolicyCountry() {
  return ((typeof state !== 'undefined' && state?.buyerCountry) || (buyerCountry && buyerCountry.value) || '').trim();
}

async function loadSellerShippingPolicies(sellers, buyerCountryVal) {
  if (!sellers || sellers.length === 0) return;
  if (isPolicyBatchLoading) {
    const sameCountry = pendingPolicyBatch && pendingPolicyBatch.country === buyerCountryVal;
    pendingPolicyBatch = { sellers: sameCountry ? mergePolicyRequests(pendingPolicyBatch.sellers, sellers) : sellers, country: buyerCountryVal };
    return;
  }
  const policyService = getShippingPolicyService();
  if (!policyService || typeof policyService.getSellerShippingPolicy !== 'function') return;

  const targetCountry = (buyerCountryVal || (typeof state !== 'undefined' && state?.buyerCountry ? state.buyerCountry : 'Uruguay')).trim();

  // Find sellers in current filtered view that haven't loaded policy for targetCountry yet
  const candidates = sellers.filter(s => s && s.name && (!s.shippingPolicy || s.shippingPolicy.country !== targetCountry));
  if (candidates.length === 0) return;

  isPolicyBatchLoading = true;
  let updatedFreeShipping = false;
  try {
    // Los primeros del ranking, los que el usuario tiene en pantalla (primero) y los que ya están en caché
    // (no cuestan una consulta). El resto se consulta cuando su tarjeta aparece en pantalla.
    const cachedFor = (s) => Boolean(s.sellerId && typeof policyService.getFromCache === 'function' &&
      policyService.getFromCache(Number(s.sellerId) || s.sellerId, targetCountry));
    const batch = candidates
      .filter((s, i) => i < POLICY_TOP_SELLERS || requestedPolicySellers.has(s.name) || cachedFor(s))
      .sort((a, b) => Number(requestedPolicySellers.has(b.name)) - Number(requestedPolicySellers.has(a.name)));
    batch.forEach(s => requestedPolicySellers.delete(s.name));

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

      const fromCache = typeof policyService.getFromCache === 'function' && Boolean(policyService.getFromCache(Number(sId) || sId, targetCountry));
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

      // Gentle 200ms spacing (solo entre consultas reales a Discogs)
      if (!fromCache) await new Promise(r => setTimeout(r, 200));
    }
  } finally {
    isPolicyBatchLoading = false;
    if (updatedFreeShipping && typeof filterFreeShipping !== 'undefined' && filterFreeShipping && filterFreeShipping.checked && typeof renderResults === 'function') {
      renderResults();
    }
    if (pendingPolicyBatch) {
      const next = pendingPolicyBatch;
      pendingPolicyBatch = null;
      loadSellerShippingPolicies(next.sellers, next.country);
    }
  }
}

// Tarjetas que muestran "Consultando envío": al entrar en pantalla piden su política (ver requestedPolicySellers).
let shippingBadgeObserver = null;

function currentPolicyCountry() {
  return ((typeof buyerCountry !== 'undefined' && buyerCountry ? buyerCountry.value : (typeof state !== 'undefined' && state?.buyerCountry)) || 'Uruguay').trim();
}

function onShippingBadgesVisible(entries) {
  const names = new Set();
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    shippingBadgeObserver.unobserve(entry.target);
    if (entry.target.isConnected && entry.target.querySelector('[data-ship-state="loading"]')) {
      names.add(entry.target.id.replace('shipping-policy-badge-', ''));
    }
  }
  if (names.size === 0) return;
  names.forEach(n => requestedPolicySellers.add(n));
  loadSellerShippingPolicies((state.groupedSellers || []).filter(s => names.has(s.name)), currentPolicyCountry());
}

function watchShippingPolicyBadges(cards) {
  if (typeof IntersectionObserver === 'undefined') return;
  if (!shippingBadgeObserver) shippingBadgeObserver = new IntersectionObserver(onShippingBadgesVisible, { rootMargin: '300px 0px' });
  for (const card of cards || []) {
    const badge = card && card.querySelector && card.querySelector('.seller-shipping-policy-badge-wrapper');
    if (badge && badge.querySelector('[data-ship-state="loading"]')) shippingBadgeObserver.observe(badge);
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
