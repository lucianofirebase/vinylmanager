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
  if (!value) return t('ship.yourCountry');
  const select = typeof document !== 'undefined' ? document.getElementById('buyer-country') : null;
  const option = select ? Array.from(select.options).find(o => o.value === value) : null;
  return (option && option.textContent.replace(/\s*\([A-Z]{2,3}\)\s*$/, '').trim()) || value;
}

// La política que le sirve al comprador: pasar a buscar el pedido a otro país no es un envío (js/domain/shipping-table.js).
// El costo publicado en las ofertas es del país con el que se analizó: con otro país elegido no dice nada.
function buyerShippingPolicy(policy, seller, country) {
  const sameCountry = !state.scanCountry || state.scanCountry.trim().toLowerCase() === String(country || '').trim().toLowerCase();
  return ShippingTable.forBuyer(policy, {
    domestic: ShippingEngine.isDomesticSeller(seller.shipsFrom, country),
    publishesCost: sameCountry && (seller.allCopies || seller.listings || []).some(l => l && l.shippingVal > 0)
  });
}

// Política del vendedor para el país pedido: la que ya tiene o, si no, la guardada en caché
// (al reagrupar o refrescar un vendedor se crean objetos nuevos y la tarjeta no debe volver a "Consultando").
// No modifica al vendedor: loadSellerShippingPolicies aplica después la política (umbral de envío gratis).
function resolveSellerShippingPolicy(seller, country) {
  if (!seller) return null;
  const target = String(country || '').trim();
  if (seller.shippingPolicy && seller.shippingPolicy.country === target) return buyerShippingPolicy(seller.shippingPolicy, seller, target);
  const service = getShippingPolicyService();
  if (target && seller.sellerId && service && typeof service.getFromCache === 'function') {
    const cached = service.getFromCache(Number(seller.sellerId) || seller.sellerId, target);
    if (cached) return buyerShippingPolicy(cached, seller, target);
  }
  return seller.shippingPolicy || null;
}

// Desde qué monto la tienda envía gratis, según su política para el país; null si no lo ofrece.
function policyFreeShippingThreshold(policy) {
  if (!policy || !policy.freeShipping || policy.freeShippingMinimum == null) return null;
  return {
    amount: policy.freeShippingMinimum,
    currency: policy.currency || 'USD',
    scope: 'asp_banner',
    raw: t('ship.freeFrom', { amount: policy.formattedFreeShippingMinimum || policy.freeShippingMinimum })
  };
}

// Estado que ve el usuario: consultando | envía | no envía | a consultar (la política no lo dice, o no se pudo leer).
function shippingPolicyState(policy, country) {
  if (!policy || policy.status === 'loading') return 'loading';
  const target = String(country || '').trim();
  if (policy.country && target && policy.country !== target) return 'loading';
  if (policy.status === 'error') return 'unknown';
  if (target === 'Other') return 'unknown'; // "Otro (Internacional)" no es un país: no hay con qué comparar la política
  if (policy.status === 'not_shippable' || (policy.status === 'success' && policy.shipsToCountry === false)) return 'no_ships';
  if (policy.shipsToCountry === true) return 'ships';
  return 'unknown';
}

// Método de envío más barato con precio conocido (null si la política no informa costos). Solo los que valen
// para cualquier pedido: no los limitados a ciertos formatos ni a un subtotal (p. ej. "solo menos de €20").
function cheapestShippingMethod(policy) {
  const priced = (policy && Array.isArray(policy.methods) ? policy.methods : [])
    .filter(m => m && typeof m.price === 'number' && isFinite(m.price) && m.price >= 0)
    .filter(m => m.price * getCurrencyRate(m.currency || policy.currency) < ShippingTable.MAX_SHIPPING_USD)
    .filter(m => !(m.formatIds && m.formatIds.length) && m.constraintType !== 'lt' && !(m.constraintType === 'gte' && m.constraintPrice > 0));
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
    return shippingStatusChip('loading', `<span>${t('ship.checking', { country })}</span>`,
      t('ship.checkingTip'));
  }

  if (state === 'no_ships') {
    return shippingStatusChip('no-ships', `<span aria-hidden="true">✗</span><span>${t('ship.noShips', { country })}</span>`,
      t('ship.noShipsTip'));
  }

  if (policy.status === 'error') {
    return shippingStatusChip('unknown', `<span aria-hidden="true">?</span><span>${t('ship.failed', { country })}</span>`,
      t(policy.httpStatus === 401 ? 'ship.unknown401' : 'ship.failedTip'));
  }

  if (state === 'unknown') {
    const reason = t(buyerCountryVal === 'Other' ? 'ship.pickCountry' : 'ship.unknownTip');
    return shippingStatusChip('unknown', `<span aria-hidden="true">?</span><span>${t('ship.unknown', { country })}</span>`, reason);
  }

  const cheapest = cheapestShippingMethod(policy);
  const cost = cheapest
    ? (cheapest.price === 0 ? t('ship.costFree') : t('ship.costFrom', { price: '' }) + `${escapeHTML(typeof formatPrice === 'function' ? formatPrice(cheapest.price, cheapest.currency || policy.currency) : `${cheapest.currency || policy.currency || ''} ${cheapest.price}`)}`)
    : '';
  const shipsChip = shippingStatusChip('ships', `<span aria-hidden="true">✓</span><span>${t('ship.ships', { country })}${cost}</span>`,
    cheapest ? t('ship.cheapestTip', { method: cheapest.name || t('ship.standard') }) : t('ship.shipsTip'));

  if (policy.freeShipping && policy.freeShippingMinimum != null) {
    const formatted = policy.formattedFreeShippingMinimum || `${policy.currency || 'EUR'} ${policy.freeShippingMinimum}`;
    return `<span class="inline-flex items-center gap-1.5 flex-wrap">
      ${shipsChip}
      <span class="ship-free inline-flex items-center gap-1 border border-emerald-400 bg-emerald-50 text-emerald-900 px-2 py-0.5 text-[9.5px] font-mono uppercase font-bold shadow-2xs" data-tooltip="${t('ship.freeTip')}" data-tooltip-pos="top">
        <span> ${t('ship.freeFrom', { amount: escapeHTML(formatted) })}</span>
      </span>
    </span>`;
  }

  return shipsChip;
}

// La respuesta puede cambiar el total (no te envía, envío gratis) y no solo la etiqueta: se rehacen el renglón y la cuenta.
function updateSellerShippingBadgeInDOM(sellerName, policy, country) {
  const badgeEl = document.getElementById(`shipping-policy-badge-${sellerName}`);
  if (!badgeEl) return;
  const seller = (state.visibleSellers || []).find(s => s.name === sellerName);
  if (seller && policy && seller.shippingPolicy === policy && !badgeEl.closest('.is-refreshing')) refreshSellerCardSummary(seller);
  else badgeEl.innerHTML = buildShippingPolicyBadgeHtml(policy, country);
}

// El número de la tienda en Discogs: sin él no se puede preguntar su política. Se anota también en sus ofertas, porque
// las tiendas se vuelven a armar a partir de ellas (parser.js).
async function ensureSellerId(seller) {
  if (seller.sellerId) return seller.sellerId;
  const id = await resolveSellerId(seller.name).catch(() => null);
  if (!id) return null;
  seller.sellerId = id;
  (seller.allCopies || seller.listings || []).forEach(l => { if (!l.sellerId) l.sellerId = id; });
  return id;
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

  const targetCountry = resolveBuyerCountry(buyerCountryVal);

  // Find sellers in current filtered view that haven't loaded policy for targetCountry yet
  const candidates = sellers.filter(s => s && s.name && (!s.shippingPolicy || s.shippingPolicy.country !== targetCountry));
  if (candidates.length === 0) return;

  isPolicyBatchLoading = true;
  let updatedFreeShipping = false;
  let foundNoShips = false; // la tienda que no envía sale de la lista (con "Envía a mi país") o deja de mostrar un total con envío
  let gotShippingTable = false; // una tabla de envío nueva cambia los envíos estimados (js/domain/shipping-table.js)
  // Si el país cambia a mitad del lote, se corta: sus respuestas ya no corresponden a las tarjetas.
  const countryChanged = () => { const now = activePolicyCountry(); return Boolean(now) && now !== targetCountry; };
  try {
    // Los primeros del ranking, los que el usuario tiene en pantalla (primero) y los que ya están en caché
    // (no cuestan una consulta). El resto se consulta cuando su tarjeta aparece en pantalla.
    const cachedFor = (s) => Boolean(s.sellerId && typeof policyService.getFromCache === 'function' &&
      policyService.getFromCache(Number(s.sellerId) || s.sellerId, targetCountry));
    const batch = candidates
      .filter((s, i) => i < POLICY_TOP_SELLERS || requestedPolicySellers.has(s.name) || cachedFor(s))
      .sort((a, b) => Number(requestedPolicySellers.has(b.name)) - Number(requestedPolicySellers.has(a.name)));
    batch.forEach(s => requestedPolicySellers.delete(s.name));

    for (const seller of batch) {
      if (countryChanged()) break;
      const stateBefore = shippingPolicyState(resolveSellerShippingPolicy(seller, targetCountry), targetCountry);
      const sId = await ensureSellerId(seller);

      if (!sId) {
        seller.shippingPolicy = {
          sellerId: null,
          country: targetCountry,
          shipsToCountry: false,
          freeShipping: false,
          status: 'error',
          error: t('ship.noSellerId')
        };
        updateSellerShippingBadgeInDOM(seller.name, seller.shippingPolicy, targetCountry);
        continue;
      }

      const fromCache = typeof policyService.getFromCache === 'function' && Boolean(policyService.getFromCache(Number(sId) || sId, targetCountry));
      try {
        const policy = buyerShippingPolicy(await policyService.getSellerShippingPolicy(sId, targetCountry), seller, targetCountry);
        if (countryChanged()) break;
        seller.shippingPolicy = policy;
        if (!fromCache && policy && Array.isArray(policy.methods) && policy.methods.some(m => m.ranges && m.ranges.length)) gotShippingTable = true;
        if (stateBefore !== 'no_ships' && shippingPolicyState(policy, targetCountry) === 'no_ships') foundNoShips = true;

        // If free shipping is officially confirmed, link to seller properties for threshold math
        if (policy && policy.freeShipping && policy.freeShippingMinimum != null) {
          seller.aspBannerThreshold = policyFreeShippingThreshold(policy);
          seller.freeShippingThreshold = seller.aspBannerThreshold;
          let thresholdInSellerCurrency = seller.freeShippingThreshold.amount;
          if (seller.freeShippingThreshold.currency && seller.currency && seller.freeShippingThreshold.currency !== seller.currency && typeof CURRENCY_MAP !== 'undefined') {
            const threshRate = CURRENCY_MAP[seller.freeShippingThreshold.currency]?.rate || 1.0;
            const sellerRate = CURRENCY_MAP[seller.currency]?.rate || 1.0;
            thresholdInSellerCurrency = (thresholdInSellerCurrency * threshRate) / sellerRate;
          }
          seller.hasFreeShippingUnlocked = (seller.subtotal || 0) >= thresholdInSellerCurrency;
          updatedFreeShipping = true;
          if (!fromCache) gotShippingTable = true; // también cambia los totales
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
    // Con tablas nuevas se recalculan los totales de cada tienda y se vuelve a dibujar; también si apareció una que
    // no envía. Lo que ya estaba en caché se usa desde el primer dibujo, así que esto no se repite en bucle.
    if ((gotShippingTable || foundNoShips) && !countryChanged() && typeof renderResults === 'function') {
      scheduleTableRedraw();
    } else if (updatedFreeShipping && typeof filterFreeShipping !== 'undefined' && filterFreeShipping && filterFreeShipping.checked && typeof renderResults === 'function') {
      renderResults();
    }
    if (pendingPolicyBatch) {
      const next = pendingPolicyBatch;
      pendingPolicyBatch = null;
      loadSellerShippingPolicies(next.sellers, next.country);
    }
  }
}

// Se conectó la cuenta: se vuelve a preguntar por las tiendas cuya política no se había podido leer.
function retryFailedShippingPolicies() {
  getShippingPolicyService().resetAuthorization();
  const failed = (state.groupedSellers || []).filter(s => s.shippingPolicy && s.shippingPolicy.status === 'error');
  if (!failed.length) return;
  const country = resolveBuyerCountry();
  failed.forEach(s => { s.shippingPolicy = null; updateSellerShippingBadgeInDOM(s.name, null, country); });
  loadSellerShippingPolicies(failed, country);
  watchShippingPolicyBadges(document.querySelectorAll('.seller-card')); // las que no entran en el lote, al verse
}

// Llegaron tablas de envío nuevas: se recalculan los totales y se redibuja UNA vez, cuando dejan de llegar
// (al bajar por la lista llegan de a tandas; sin esto se redibujaría todo por cada tanda).
let tableRedrawTimer = null;
function scheduleTableRedraw() {
  clearTimeout(tableRedrawTimer);
  tableRedrawTimer = setTimeout(() => {
    tableRedrawTimer = null;
    if (!(state.groupedSellers || []).length) return;
    // Con un lote en curso, o fuera de los resultados (dibujarlos te sacaría de la lista de deseos), espera.
    if (isPolicyBatchLoading || !currentAppView.startsWith('results')) return scheduleTableRedraw();
    if (state.resultsOnHold) return; // hay un escaneo en curso: al terminar recalcula y dibuja todo
    if (typeof groupListingsBySeller === 'function') groupListingsBySeller();
    renderResults();
  }, 2500);
}

// Tarjetas que muestran "Consultando envío": al entrar en pantalla piden su política (ver requestedPolicySellers).
let shippingBadgeObserver = null;

function currentPolicyCountry() {
  return resolveBuyerCountry();
}

function onShippingBadgesVisible(entries) {
  const names = new Set();
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    shippingBadgeObserver.unobserve(entry.target);
    if (entry.target.isConnected && entry.target.querySelector('[data-ship-state="loading"]')) {
      names.add(entry.target.id.replace('seller-card-', ''));
    }
  }
  requestSellerShippingPolicies(names);
}

// Pide ya la política (y su tabla de envío) de esas tiendas, aunque su tarjeta no esté en pantalla: las usan
// el presupuesto y la compra inteligente. Solo las que todavía no la tienen para el país (si no, nada).
function requestSellerShippingPolicies(names) {
  const country = currentPolicyCountry();
  const wanted = new Set(names);
  const sellers = (state.groupedSellers || []).filter(s => wanted.has(s.name) && !resolveSellerShippingPolicy(s, country));
  if (sellers.length === 0) return;
  sellers.forEach(s => requestedPolicySellers.add(s.name));
  loadSellerShippingPolicies(sellers, country);
}

function watchShippingPolicyBadges(cards) {
  if (typeof IntersectionObserver === 'undefined') return;
  if (!shippingBadgeObserver) shippingBadgeObserver = new IntersectionObserver(onShippingBadgesVisible, { rootMargin: '300px 0px' });
  for (const card of cards || []) {
    const badge = card && card.querySelector && card.querySelector('.seller-shipping-policy-badge-wrapper');
    if (badge && badge.querySelector('[data-ship-state="loading"]')) shippingBadgeObserver.observe(card); // la etiqueta no se ve con la tienda cerrada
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
          
          const activeListings = FilterEngine.buyable(seller);
          const activeSubtotal = activeListings.reduce((sum, item) => sum + (item.priceVal || 0), 0);
          seller.estimatedShipping = calculateSellerShipping(seller, activeListings);
          seller.totalPrice = activeSubtotal + seller.estimatedShipping;
          
          if (seller.freeShippingThreshold && seller.freeShippingThreshold.amount > 0) {
            let thresholdInSellerCurrency = seller.freeShippingThreshold.amount;
            if (seller.freeShippingThreshold.currency && seller.currency && seller.freeShippingThreshold.currency !== seller.currency) {
              const threshRate = (typeof CURRENCY_MAP !== 'undefined' && CURRENCY_MAP[seller.freeShippingThreshold.currency]?.rate) || 1.0;
              const sellerRate = (typeof CURRENCY_MAP !== 'undefined' && CURRENCY_MAP[seller.currency]?.rate) || 1.0;
              thresholdInSellerCurrency = (thresholdInSellerCurrency * threshRate) / sellerRate;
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
            const activeListings = FilterEngine.buyable(seller);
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
