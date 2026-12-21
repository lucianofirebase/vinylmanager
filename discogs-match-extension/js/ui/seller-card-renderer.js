/**
 * Vinyl Stock Manager • Seller Card Renderer (js/ui/seller-card-renderer.js)
 * Tarjeta de cada vendedor en la grilla de resultados. Extraída de renderers.js: renderResults
 * en la etapa 3.1, sin cambios de comportamiento (snapshot test/characterization/renderResults.json).
 * Depende de globales de renderers.js, state.js y ui/shipping-policy-renderer.js (se usan en tiempo de ejecución).
 */

// Guarda qué tarjetas estaban expandidas y en qué página, para restaurarlas después de re-renderizar.
function rememberExpandedSellers(grid) {
  if (!state.expandedSellers) state.expandedSellers = new Set();
  if (!state.sellerCurrentPages) state.sellerCurrentPages = new Map();
  if (grid) {
    grid.querySelectorAll('.seller-card.is-expanded, .listings-details').forEach(el => {
      if (el.classList.contains('is-expanded')) {
        const sName = el.id.replace('seller-card-', '');
        if (sName) state.expandedSellers.add(sName);
      } else if (el.style && el.style.display !== 'none' && el.id && el.id.startsWith('details-')) {
        const sName = el.id.replace('details-', '');
        if (sName) state.expandedSellers.add(sName);
      }
    });

    grid.querySelectorAll('.seller-pagination').forEach(pEl => {
      const sName = pEl.getAttribute('data-seller');
      const curPage = parseInt(pEl.getAttribute('data-current-page'), 10) || 1;
      if (sName && curPage > 1) {
        state.sellerCurrentPages.set(sName, curPage);
      }
    });
  }
}

// Arma la tarjeta (div.seller-card) de un vendedor. ctx: { searchQuery, priorityIds }.
function createSellerCard(seller, idx, ctx) {
  const { searchQuery, priorityIds } = ctx;
  const card = document.createElement('div');
  card.className = 'seller-card';
  card.id = 'seller-card-' + seller.name;
  
  let activeListings = [...(seller.displayListings || seller.listings || [])];
  
  // If search query is active, sort matching listings to the top so they appear immediately
  if (searchQuery) {
    activeListings.sort((a, b) => {
      const wantA = state.wants.find(w => String(w.id) === String(a.releaseId));
      const wantB = state.wants.find(w => String(w.id) === String(b.releaseId));
      const strA = `${wantA?.artist || a.artist || ''} ${wantA?.title || a.title || ''} ${a.title || ''}`.toLowerCase();
      const strB = `${wantB?.artist || b.artist || ''} ${wantB?.title || b.title || ''} ${b.title || ''}`.toLowerCase();
      const hitA = strA.includes(searchQuery);
      const hitB = strB.includes(searchQuery);
      return (hitB ? 1 : 0) - (hitA ? 1 : 0);
    });
  }

  const cardBuyerCountryVal = resolveBuyerCountry();
  if (typeof getCachedAspBanner === 'function') {
    const cached = getCachedAspBanner(seller.name, cardBuyerCountryVal);
    if (cached !== undefined) {
      seller.aspBannerThreshold = cached;
      seller.freeShippingThreshold = cached;
      if (!cached) {
        seller.hasFreeShippingUnlocked = false;
      }
    }
  }

  const activeSubtotal = activeListings.reduce((sum, item) => sum + (item.priceVal || 0), 0);
  const activeShipping = calculateSellerShipping(seller, activeListings);
  const activeTotalPrice = activeSubtotal + activeShipping;
  const bundleItemShipping = activeShipping / Math.max(activeListings.length, 1);
  const rankNumber = String(idx + 1).padStart(2, '0');
  const matchPct = ((activeListings.length / Math.max(state.wants.length, 1)) * 100).toFixed(1);
  const buyerCountryVal = resolveBuyerCountry();
  const buyerCountryCode = buyerCountryVal.length <= 4 ? buyerCountryVal.toUpperCase() : buyerCountryVal.slice(0, 3).toUpperCase();
  const isManuallyExpanded = Boolean(state.expandedSellers && state.expandedSellers.has(seller.name));
  const isAutoExpanded = Boolean(searchQuery) || isManuallyExpanded;

  // Free shipping threshold evaluations
  const hasThreshold = Boolean(seller.freeShippingThreshold && seller.freeShippingThreshold.amount > 0);
  let thresholdAmount = hasThreshold ? seller.freeShippingThreshold.amount : 0;
  const thresholdCurrency = hasThreshold ? (seller.freeShippingThreshold.currency || seller.currency || '$') : '$';
  
  // Handle cross-currency threshold calculation if needed
  let thresholdInSellerCurrency = thresholdAmount;
  if (hasThreshold && seller.freeShippingThreshold.currency && seller.currency && seller.freeShippingThreshold.currency !== seller.currency) {
    const threshRate = CURRENCY_MAP[seller.freeShippingThreshold.currency]?.rate || 1.0;
    const sellerRate = CURRENCY_MAP[seller.currency]?.rate || 1.0;
    thresholdInSellerCurrency = (thresholdInSellerCurrency * threshRate) / sellerRate;
  }

  const isThresholdUnlocked = hasThreshold && (activeSubtotal >= thresholdInSellerCurrency);
  const remainingForFree = hasThreshold ? Math.max(0, thresholdInSellerCurrency - activeSubtotal) : 0;
  const isDirectFreeShipping = (activeShipping === 0 && !hasThreshold);

  let cardShippingBadgeClass = '';
  if (isThresholdUnlocked) {
    cardShippingBadgeClass = 'free-shipping-unlocked';
  } else if (hasThreshold) {
    cardShippingBadgeClass = 'free-shipping-threshold-available';
  } else if (isDirectFreeShipping) {
    cardShippingBadgeClass = 'free-shipping-included';
  }

  if (isAutoExpanded) {
    cardShippingBadgeClass += ' is-expanded';
  }

  card.className = `seller-card ${cardShippingBadgeClass}`.trim();
  if (isAutoExpanded) {
    card.style.borderColor = '#E02B20';
  }

  // Generate deep-dive catalog rows
  const currentSort = state.sellerSort?.get(seller.name);
  if (!searchQuery && currentSort) {
    activeListings = sortSellerListings(activeListings, currentSort.col, currentSort.dir);
  }
  const totalPages = Math.ceil(activeListings.length / 10);
  const listingsHtml = buildSellerListingRowsHtml(activeListings, seller, priorityIds, searchQuery, bundleItemShipping);
  
  const sellerShippingWarning = seller.isShippingOfficial 
    ? `<span class="inline-flex items-center text-[8.5px] font-bold bg-emerald-100 text-emerald-800 px-1 py-0.5 border border-emerald-300 rounded font-mono ml-1 shadow-2xs" data-tooltip="${t('card.officialTip')}" data-tooltip-pos="top">✓ ${t('card.official')}</span>` 
    : (seller.isShippingEstimated 
        ? `<button type="button" class="shipping-estimate-warning border-none bg-transparent cursor-pointer ml-1 p-0 text-amber-500 hover:scale-125 transition-transform inline-flex items-center" title="${t('card.estimateTip')}" data-seller-name="${escapeHTML(seller.name)}" data-seller-id="${seller.sellerId || ''}" data-ships-from="${escapeHTML(seller.shipsFrom || '')}"><span class="material-symbols-outlined text-[14px]" aria-hidden="true">warning</span></button>` 
        : '');
  
  const hasFreeShippingFeature = Boolean(isThresholdUnlocked || hasThreshold || isDirectFreeShipping);
  const sellerNameDisplay = hasFreeShippingFeature
    ? `<mark class="highlight-matched-text" style="background:#fde047; color:#000000; font-weight:900; padding:1px 6px; text-decoration:underline; text-decoration-color:#ca8a04; text-decoration-thickness:2px; font-size:1.05em;" data-tooltip="${hasThreshold ? t('card.freeSellerFrom', { amount: formatPrice(thresholdAmount, thresholdCurrency) }) : t('card.freeSellerDirect')}">${escapeHTML(seller.name)}</mark>`
    : escapeHTML(seller.name);

  card.innerHTML = `
    <!-- Linea Rossa Strip Indicator (visible when expanded) -->
    <div class="h-1 bg-prada-red w-full ${isAutoExpanded ? '' : 'hidden'}" id="strip-indicator-${seller.name}"></div>

    <!-- Collapsed Header Strip -->
    <div class="px-4 sm:px-6 py-3.5 sm:py-4 flex flex-wrap items-center justify-between gap-4 transition-colors shadow-sm bg-pure-white" id="header-strip-${seller.name}" style="${isAutoExpanded ? 'background-color: #FDF2F1;' : ''}">
      <div class="seller-card-identity flex items-center gap-3 sm:gap-6 min-w-0 flex-1">
        <span class="font-mono font-bold text-xs text-prada-red bg-prada-red-bg px-2 py-0.5 border border-prada-red/30 shrink-0 cursor-help"
          data-tooltip="${t('card.rankTip', { rank: rankNumber })}" data-tooltip-pos="top">#${rankNumber}</span>
        <div class="flex flex-col min-w-0">
          <div class="flex items-center gap-2 sm:gap-3 flex-wrap">
            <span class="font-sans font-bold text-base uppercase tracking-tight text-pitch-black truncate max-w-[240px] sm:max-w-none">${sellerNameDisplay}</span>
            <span class="border border-emerald-300 bg-prada-emerald-bg px-1.5 py-0.5 text-[9px] font-mono uppercase text-emerald-900 font-bold cursor-help"
              data-tooltip="${t('card.ratingTip')}" data-tooltip-pos="top">${seller.rating}%</span>
            <span class="font-mono text-[10px] text-prada-blue uppercase font-semibold cursor-help"
              data-tooltip="${t('card.originTip')}" data-tooltip-pos="top">${getCountryFlag(seller.shipsFrom)} ${escapeHTML(seller.shipsFrom)}</span>
            <span class="seller-shipping-policy-badge-wrapper inline-flex items-center" id="shipping-policy-badge-${escapeHTML(seller.name)}" aria-live="polite">
              ${typeof buildShippingPolicyBadgeHtml === 'function' ? buildShippingPolicyBadgeHtml(resolveSellerShippingPolicy(seller, cardBuyerCountryVal), cardBuyerCountryVal) : ''}
            </span>
            ${isThresholdUnlocked ? `
              <span class="inline-flex items-center gap-1 border border-emerald-500 bg-emerald-50 text-emerald-900 px-2 py-0.5 text-[9.5px] font-mono uppercase font-bold tracking-wide shadow-2xs cursor-help"
                data-tooltip="${t('card.unlockedTip', { subtotal: formatPrice(activeSubtotal, seller.currency), threshold: formatPrice(thresholdAmount, thresholdCurrency) })}" data-tooltip-pos="top">
                <span class="material-symbols-outlined text-[13px] text-emerald-600 font-bold">local_shipping</span>
                <span>${t('card.unlocked', { threshold: formatPrice(thresholdAmount, thresholdCurrency) })}</span>
              </span>
            ` : (hasThreshold ? `
              <span class="inline-flex items-center gap-1 border border-blue-400 bg-blue-50/90 text-blue-950 px-2 py-0.5 text-[9.5px] font-mono uppercase font-bold tracking-wide shadow-2xs cursor-help"
                data-tooltip="${t('card.thresholdTip', { threshold: formatPrice(thresholdAmount, thresholdCurrency), remaining: formatPrice(remainingForFree, seller.currency) })}" data-tooltip-pos="top">
                <span class="material-symbols-outlined text-[13px] text-blue-600 font-bold">local_shipping</span>
                <span>${t('card.freeFrom', { threshold: formatPrice(thresholdAmount, thresholdCurrency) })} <span class="text-blue-700 font-normal">${t('card.remaining', { remaining: formatPrice(remainingForFree, seller.currency) })}</span></span>
              </span>
            ` : (isDirectFreeShipping ? `
              <span class="inline-flex items-center gap-1 border border-emerald-400 bg-emerald-50/70 text-emerald-900 px-2 py-0.5 text-[9.5px] font-mono uppercase font-bold tracking-wide shadow-2xs cursor-help"
                data-tooltip="${t('card.directFreeTip')}" data-tooltip-pos="top">
                <span class="material-symbols-outlined text-[13px] text-emerald-600 font-bold">check_circle</span>
                <span>${t('card.directFree')}</span>
              </span>
            ` : ''))}
          </div>
          <span class="font-mono text-[10px] text-muted-graphite uppercase tracking-wider mt-0.5 truncate">${seller.ratingCount > 0 ? `${t('card.ratings', { n: seller.ratingCount })} • ` : ''}${seller.isDomestic ? t('card.domestic') : (seller.isEUToEU ? t('card.intraEU') : t('card.verified'))}</span>
        </div>
      </div>
      <!-- Architectural Commercial Metrics Pod -->
      <div class="metrics-pod flex items-center divide-x divide-hairline-light border border-hairline-light bg-ivory-warm/50 px-2 py-2 font-mono shadow-2xs">
        <div class="px-3 sm:px-5 text-right cursor-help"
          data-tooltip="${t('card.matchesTip', { pct: matchPct })}" data-tooltip-pos="top">
          <span class="text-[9px] text-muted-graphite uppercase tracking-widest block font-semibold mb-1">${t('card.matches')}</span>
          <span class="font-bold text-prada-red text-xs sm:text-[13px] whitespace-nowrap block">
            ${t('card.matchesOf', { n: activeListings.length, total: state.wants.length })} <span class="text-muted-graphite font-normal text-[10px]">(${matchPct}%)</span>
          </span>
        </div>
        <div class="px-3 sm:px-5 text-right cursor-help"
          data-tooltip="${t('card.subtotalTip')}" data-tooltip-pos="top">
          <span class="text-[9px] text-muted-graphite uppercase tracking-widest block font-semibold mb-1">${t('card.subtotal')}</span>
          <span class="font-bold text-pitch-black text-xs sm:text-[13px] whitespace-nowrap block">
            ${formatPrice(activeSubtotal, seller.currency)}
          </span>
        </div>
        <div class="px-3 sm:px-5 text-right cursor-help"
          data-tooltip="${isThresholdUnlocked ? t('card.shipUnlockedTip') : (hasThreshold ? t('card.shipThresholdTip', { remaining: formatPrice(remainingForFree, seller.currency) }) : t('card.shipEstTip', { country: escapeHTML(shippingCountryLabel(buyerCountryVal)) }))}" data-tooltip-pos="top">
          <span class="text-[9px] text-muted-graphite uppercase tracking-widest block font-semibold mb-1">${t('card.shipTo', { code: escapeHTML(buyerCountryCode) })}</span>
          ${activeShipping === 0 ? `
            <span class="font-bold text-emerald-700 text-xs sm:text-[13px] whitespace-nowrap block flex items-center justify-end gap-1">
              <span class="text-[9px] bg-emerald-100 text-emerald-800 px-1 py-0.5 border border-emerald-300 font-mono font-bold">${t('card.free')}</span>
              $0.00
            </span>
          ` : `
            <span class="font-bold text-prada-blue text-xs sm:text-[13px] whitespace-nowrap block">
              ${formatPrice(activeShipping, seller.currency)}${sellerShippingWarning}
            </span>
            ${shippingNoteHTML(seller, activeListings)}
            ${cartOrderLineHTML(seller, activeListings)}
            ${hasThreshold ? `
              <span class="text-[8.5px] text-blue-700 font-mono font-bold block mt-0.5">${t('card.freeFromShort', { threshold: formatPrice(thresholdAmount, thresholdCurrency) })}</span>
            ` : ''}
          `}
        </div>
        <div class="pl-3 sm:pl-5 pr-3 sm:pr-4 text-right min-w-[105px] sm:min-w-[125px] bg-pure-white/90 py-1 border-l border-hairline-light cursor-help"
          data-tooltip="${t('card.totalTip')}" data-tooltip-pos="top">
          <span class="text-[9px] text-muted-graphite uppercase tracking-widest block font-semibold mb-1">${t('card.total')}</span>
          <span class="font-bold text-sm sm:text-base tracking-tight text-pitch-black whitespace-nowrap block">
            ${formatPrice(activeTotalPrice, seller.currency)}
          </span>
        </div>
      </div>
      <div class="flex items-center gap-2 font-mono">
        <button type="button" class="btn-rescan-seller w-8 h-8 border border-hairline-light hover:border-pitch-black flex items-center justify-center text-pitch-black transition-colors cursor-pointer disabled:opacity-50" data-seller-name="${escapeHTML(seller.name)}" aria-label="${t('card.rescanAria')}"
          data-tooltip="${t('card.rescanTip')}" data-tooltip-pos="top">
          <span class="material-symbols-outlined text-[16px] pointer-events-none">refresh</span>
        </button>
        ${cartButtonHTML(activeListings, seller.name, 'icon')}
        <a class="border border-hairline-light hover:border-prada-blue px-4 py-2 text-[10px] uppercase tracking-widest text-pitch-black hover:text-prada-blue transition-colors flex items-center gap-1 font-semibold cursor-pointer" href="https://www.discogs.com/seller/${encodeURIComponent(seller.name)}/mywants" target="_blank" rel="noreferrer"
          data-tooltip="${t('card.discogsTip')}" data-tooltip-pos="top">
          <span>DISCOGS</span>
          <span class="material-symbols-outlined text-[13px]">open_in_new</span>
        </a>
        <button aria-label="${t('card.expand')}" class="btn-collapse w-8 h-8 border border-hairline-light hover:border-pitch-black flex items-center justify-center text-pitch-black transition-colors cursor-pointer" data-seller="${seller.name}" type="button"
          data-tooltip="${t('card.expandTip')}" data-tooltip-pos="top">
          <span class="material-symbols-outlined text-[16px] pointer-events-none">${isAutoExpanded ? 'expand_less' : 'expand_more'}</span>
        </button>
      </div>
    </div>
    
    <!-- Expanded Inventory Details Panel with Horizontal Scroller for Mobile Safety -->
    <div class="listings-details border-t border-hairline-dark bg-pure-white flex flex-col" id="details-${seller.name}" style="${isAutoExpanded ? 'display: flex;' : 'display: none;'}">
      <div class="overflow-x-auto overflow-y-hidden w-full">
        <div class="min-w-[620px]">
          <!-- Table Header -->
          <div class="grid grid-cols-12 gap-4 px-4 py-2 bg-ivory-warm border-b border-hairline-light font-mono text-[9px] uppercase tracking-widest text-muted-graphite font-bold select-none">
            <button type="button" class="btn-sort-col col-span-4 flex items-center gap-1.5 text-left hover:text-pitch-black transition-colors cursor-pointer ${currentSort?.col === 'title' ? 'text-prada-red font-extrabold' : 'text-muted-graphite'}" data-seller="${escapeHTML(seller.name)}" data-col="title" title="${t('card.sortTitle')}" data-tooltip="${t('card.sortTitleTip')}" data-tooltip-pos="top">
              <span>${t('card.colRecord')}</span>
              <span class="sort-icon font-mono text-[10px] ${currentSort?.col === 'title' ? 'text-prada-red font-bold' : 'text-muted-graphite/50 font-normal'}">${currentSort?.col === 'title' ? (currentSort.dir === 'asc' ? '↑' : '↓') : '↕'}</span>
            </button>
            <button type="button" class="btn-sort-col col-span-2 flex items-center justify-center gap-1.5 hover:text-pitch-black transition-colors cursor-pointer ${currentSort?.col === 'condition' ? 'text-prada-red font-extrabold' : 'text-muted-graphite'}" data-seller="${escapeHTML(seller.name)}" data-col="condition" title="${t('card.sortCond')}" data-tooltip="${t('card.sortCondTip')}" data-tooltip-pos="top">
              <span>${t('card.colCond')}</span>
              <span class="sort-icon font-mono text-[10px] ${currentSort?.col === 'condition' ? 'text-prada-red font-bold' : 'text-muted-graphite/50 font-normal'}">${currentSort?.col === 'condition' ? (currentSort.dir === 'asc' ? '↑' : '↓') : '↕'}</span>
            </button>
            <button type="button" class="btn-sort-col col-span-2 flex items-center justify-end gap-1.5 hover:text-pitch-black transition-colors cursor-pointer ${currentSort?.col === 'price' ? 'text-prada-red font-extrabold' : 'text-muted-graphite'}" data-seller="${escapeHTML(seller.name)}" data-col="price" title="${t('card.sortPrice')}" data-tooltip="${t('card.sortPriceTip')}" data-tooltip-pos="top">
              <span>${t('h.precio_item')}</span>
              <span class="sort-icon font-mono text-[10px] ${currentSort?.col === 'price' ? 'text-prada-red font-bold' : 'text-muted-graphite/50 font-normal'}">${currentSort?.col === 'price' ? (currentSort.dir === 'asc' ? '↑' : '↓') : '↕'}</span>
            </button>
            <button type="button" class="btn-sort-col col-span-2 flex items-center justify-end gap-1.5 hover:text-pitch-black transition-colors cursor-pointer ${currentSort?.col === 'shipping' ? 'text-prada-red font-extrabold' : 'text-muted-graphite'}" data-seller="${escapeHTML(seller.name)}" data-col="shipping" title="${t('card.sortShip')}" data-tooltip="${t('card.sortShipTip')}" data-tooltip-pos="top">
              <span>${t('card.colShip')}</span>
              <span class="sort-icon font-mono text-[10px] ${currentSort?.col === 'shipping' ? 'text-prada-red font-bold' : 'text-muted-graphite/50 font-normal'}">${currentSort?.col === 'shipping' ? (currentSort.dir === 'asc' ? '↑' : '↓') : '↕'}</span>
            </button>
            <div class="col-span-2 text-center">${t('card.colLink')}</div>
          </div>
          
          <!-- Rows container -->
          <div class="divide-y divide-hairline-light" id="rows-${seller.name}">
            ${listingsHtml}
          </div>
        </div>
      </div>

      <!-- Pagination Bar (if totalPages > 1) -->
      ${totalPages > 1 ? `
        <div class="seller-pagination px-4 py-3 bg-ivory-warm/60 border-t border-hairline-light flex flex-wrap items-center justify-between gap-3 font-mono text-xs" data-seller="${escapeHTML(seller.name)}" data-current-page="1" data-total-pages="${totalPages}">
          <div class="text-[11px] text-muted-graphite">
            ${t('page.range', { from: `<span class="seller-page-range font-bold text-pitch-black">1–${Math.min(10, activeListings.length)}</span>`, total: `<span class="font-bold text-pitch-black">${activeListings.length}</span>` })}
          </div>
          <div class="flex items-center gap-1.5">
            <button type="button" class="btn-seller-prev w-7 h-7 flex items-center justify-center border border-hairline-light bg-pure-white hover:border-pitch-black text-pitch-black transition-colors disabled:opacity-30 disabled:pointer-events-none cursor-pointer" disabled title="${t('page.prev')}"
              data-tooltip="${t('card.prevTip')}" data-tooltip-pos="top">
              <span class="material-symbols-outlined text-[14px]">chevron_left</span>
            </button>
            <div class="seller-page-btn-group flex items-center gap-1">
              ${buildSellerPageButtonsHtml(seller.name, 1, totalPages)}
            </div>
            <button type="button" class="btn-seller-next w-7 h-7 flex items-center justify-center border border-hairline-light bg-pure-white hover:border-pitch-black text-pitch-black transition-colors disabled:opacity-30 disabled:pointer-events-none cursor-pointer" ${totalPages <= 1 ? 'disabled' : ''} title="${t('page.next')}"
              data-tooltip="${t('card.nextTip')}" data-tooltip-pos="top">
              <span class="material-symbols-outlined text-[14px]">chevron_right</span>
            </button>
          </div>
        </div>
      ` : ''}
    </div>
  </div>
`;

  return card;
}

// ── Dibujo progresivo del ranking ──
// Con cientos de vendedores, armar todas las tarjetas de una vez trababa la página 1-2 s en cada cambio de
// filtro (casi todo el tiempo es crear el DOM de cada tarjeta). Las primeras se dibujan al instante y el resto
// en tandas que no bloquean; un render nuevo cancela las tandas pendientes del anterior.
const SELLER_CARDS_FIRST_BATCH = 30;
const SELLER_CARDS_BATCH = 60;
// Las tarjetas se dibujan a medida que se baja: con 2.000 tiendas, dibujarlas todas eran ~260.000 elementos y
// casi 1 s de trabajo después de cada filtro. Una marca al final de la grilla pide la tanda siguiente cuando
// queda a menos de SELLER_CARDS_AHEAD_PX de la pantalla.
const SELLER_CARDS_AHEAD_PX = 1500;
let sellerCardsJob = null;

function cancelSellerCardsJob() {
  if (!sellerCardsJob) return;
  const job = sellerCardsJob;
  clearTimeout(job.timer);
  if (job.observer) job.observer.disconnect();
  if (job.sentinel) job.sentinel.remove();
  job.grid.style.minHeight = '';
  sellerCardsJob = null;
}

function appendSellerCardsBatch(job, count) {
  const fragment = document.createDocumentFragment();
  const end = Math.min(job.next + count, job.sellers.length);
  for (; job.next < end; job.next++) {
    const seller = job.sellers[job.next];
    try {
      if (!seller || !seller.name) continue;
      fragment.appendChild(createSellerCard(seller, job.next, job.ctx));
    } catch (cardErr) {
      console.error('Error rendering seller card for:', seller?.name, cardErr);
    }
  }
  bindResultsGridEvents(fragment);
  const cards = [...fragment.children];
  job.grid.insertBefore(fragment, job.sentinel && job.sentinel.parentNode === job.grid ? job.sentinel : null);
  // Las tarjetas que quedan en "Consultando envío" piden su política al aparecer en pantalla.
  if (typeof watchShippingPolicyBadges === 'function') watchShippingPolicyBadges(cards);
  if (job.next >= job.sellers.length) cancelSellerCardsJob();
}

// ¿La marca del final está cerca de la pantalla? (con la grilla oculta, no: se completa al mostrarse)
function sellerCardsNeedMore(job) {
  if (!job.sentinel || !job.grid.offsetParent) return false;
  return job.sentinel.getBoundingClientRect().top < window.innerHeight + SELLER_CARDS_AHEAD_PX;
}

// Agrega tandas mientras la marca siga cerca (por ejemplo, si quien mira estaba más abajo antes de filtrar).
function fillSellerCards(job) {
  while (sellerCardsJob === job && sellerCardsNeedMore(job)) appendSellerCardsBatch(job, SELLER_CARDS_BATCH);
  if (sellerCardsJob === job) job.grid.style.minHeight = '';
}

function renderSellerCardsProgressively(grid, sellers, ctx) {
  cancelSellerCardsJob();
  // Mientras se arma la primera tanda, la grilla conserva su alto: así no salta el scroll de quien está más abajo.
  const previousHeight = grid.offsetHeight;
  // Al filtrar u ordenar, los vendedores que siguen en pantalla se deslizan a su nuevo lugar (MotionPolish).
  const sellerKey = el => el.id;
  const before = MotionPolish.flipCapture(grid, '.seller-card', sellerKey);
  grid.innerHTML = '';
  const job = sellerCardsJob = { grid, sellers, ctx, next: 0, timer: null, sentinel: null, observer: null };
  if (sellers.length > SELLER_CARDS_FIRST_BATCH) {
    grid.style.minHeight = previousHeight + 'px';
    job.sentinel = document.createElement('div');
    job.sentinel.className = 'seller-cards-more';
    job.sentinel.setAttribute('aria-hidden', 'true');
    job.sentinel.style.height = '1px';
    grid.appendChild(job.sentinel);
  }
  appendSellerCardsBatch(job, SELLER_CARDS_FIRST_BATCH);
  MotionPolish.flipPlay(grid, '.seller-card', sellerKey, before);
  if (sellerCardsJob !== job) return;
  if (typeof IntersectionObserver !== 'undefined') {
    job.observer = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) fillSellerCards(job);
    }, { rootMargin: `0px 0px ${SELLER_CARDS_AHEAD_PX}px 0px` });
    job.observer.observe(job.sentinel);
    // Después del primer cuadro (ya con la grilla visible y su alto real) completa lo que haga falta.
    job.timer = setTimeout(() => fillSellerCards(job), 0);
  } else {
    const step = () => {
      if (sellerCardsJob !== job) return;
      appendSellerCardsBatch(job, SELLER_CARDS_BATCH);
      if (sellerCardsJob === job) job.timer = setTimeout(step, 0);
    };
    job.timer = setTimeout(step, 0);
  }
}

// Dibuja ya las tarjetas que faltan (p. ej. para ir a un vendedor que todavía no se dibujó).
function flushSellerCards() {
  const job = sellerCardsJob;
  if (job) appendSellerCardsBatch(job, job.sellers.length);
}
