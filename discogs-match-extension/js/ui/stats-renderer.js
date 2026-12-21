/**
 * Vinyl Stock Manager • Wantlist Stats & Availability Renderer (js/ui/stats-renderer.js)
 * Wantlist availability classification and analytics dashboard view.
 */

async function enrichWantlistStats() {
  if (!state.wants || state.wants.length === 0) return;
  // Mark items that already have want/have count as enriched
  state.wants.forEach(w => {
    if (w.wantCount !== undefined && w.wantCount !== null) {
      w._statsEnriched = true;
    }
  });
  
  const itemsToFetch = state.wants.filter(w => !w._statsEnriched);
  if (itemsToFetch.length === 0) return;

  console.log(`[StatsEnrich 🚀] Omite llamadas innecesarias a la API para prevenir límite 429... (${itemsToFetch.length} sin stats)`);
  itemsToFetch.forEach(item => { item._statsEnriched = true; });
}

// Availability classification helper: partitions Wantlist into:
// 1) wantsForSale (at least 1 copy shipping to destination)
// 2) wantsBlockedByShipping (copies exist worldwide, but none ship to destination)
// 3) wantsTrulyUnavailable (scanned: 0 copies worldwide in all Discogs)
// 4) wantsUnverified (not scanned yet, or the scan failed: unknown, never shown as sold out)
function classifyWantlistAvailability(allWants = [], allListings = [], buyerCountryVal = 'Uruguay') {
  const wants = (allWants || []).filter(w => w && w.id != null);
  const listings = (allListings || []).filter(l => l && l.releaseId != null);
  
  // Fast lookup set of release IDs that have at least one valid listing
  const releasesWithListings = new Set(
    listings
      .filter(l => (typeof l.priceVal === 'number' ? l.priceVal : parseFloat(l.priceVal) || 0) > 0)
      .map(l => String(l.releaseId))
  );
  
  // Find releases that are actually for sale (have at least one match for the buyer)
  const wantsForSale = wants.filter(w => releasesWithListings.has(String(w.id)));
  
  // Find releases not for sale (0 matches for the buyer's destination)
  const wantsNotForSale = wants.filter(w => !releasesWithListings.has(String(w.id)));

  const isBlocked = (w) => {
    if (!w) return false;
    // If the release was scanned and confirmed to have 0 listings worldwide, it cannot be blocked by shipping
    if (typeof w.totalWorldListings === 'number' && w.totalWorldListings === 0 && !w.hasShippingBlockNotice && (!w.unshippableCount || w.unshippableCount === 0) && !w.isBlockedByShipping) {
      return false;
    }
    if (w.isBlockedByShipping) return true;
    if (w.hasShippingBlockNotice) return true;
    if (typeof w.unshippableCount === 'number' && w.unshippableCount > 0) return true;
    if (typeof w.totalWorldListings === 'number' && w.totalWorldListings > 0) return true;
    if (Array.isArray(w.unshippableLocations) && w.unshippableLocations.length > 0) return true;
    if (w.totalWorldListings === undefined && typeof w.forSaleCount === 'number' && w.forSaleCount > 0) return true;
    if (w.totalWorldListings === undefined && w.communityStats && w.communityStats.totalOffersCount > 0) return true;
    return false;
  };

  const getCount = (w) => {
    if (!w) return 0;
    if (typeof w.totalWorldListings === 'number') {
      if (w.totalWorldListings > 0) return w.totalWorldListings;
      if (!w.isBlockedByShipping && !w.hasShippingBlockNotice && (!w.unshippableCount || w.unshippableCount === 0)) return 0;
    }
    if (typeof w.unshippableCount === 'number' && w.unshippableCount > 0) return w.unshippableCount;
    if (typeof w.forSaleCount === 'number' && w.forSaleCount > 0) return w.forSaleCount;
    if (w.communityStats && typeof w.communityStats.totalOffersCount === 'number' && w.communityStats.totalOffersCount > 0) {
      return w.communityStats.totalOffersCount;
    }
    return isBlocked(w) ? 1 : 0;
  };

  // Sin datos de escaneo (o escaneo fallido): no se sabe si hay copias, así que no es "agotado".
  const isUnverified = (w) => !!w.scanFailed || (typeof w.totalWorldListings !== 'number' && !isBlocked(w));

  const wantsUnverified = wantsNotForSale.filter(w => isUnverified(w));
  const wantsBlockedByShipping = wantsNotForSale.filter(w => !isUnverified(w) && isBlocked(w));
  const wantsTrulyUnavailable = wantsNotForSale.filter(w => !isUnverified(w) && !isBlocked(w));

  return {
    totalWantsCount: wants.length,
    wantsForSale,
    wantsNotForSale,
    wantsBlockedByShipping,
    wantsTrulyUnavailable,
    wantsUnverified,
    buyerCountryVal,
    isBlockedByShipping: isBlocked,
    getWorldCount: getCount
  };
}

if (typeof window !== 'undefined') {
  window.classifyWantlistAvailability = classifyWantlistAvailability;
}

// Calculate and render all wantlist & marketplace statistics
function calculateAndRenderStats() {
  const statsView = document.getElementById('stats-view');
  if (!statsView) return;
  
  try {
    // País al que se envía: el del análisis (los datos son de ese país). "Origen" es de dónde manda el vendedor.
    const buyerCountryVal = (typeof state !== 'undefined' && state?.scanCountry) ||
      (typeof state !== 'undefined' && state?.buyerCountry) ||
      (buyerCountry ? buyerCountry.value : null) ||
      (typeof wizardBuyerCountry !== 'undefined' && wizardBuyerCountry ? wizardBuyerCountry.value : null) ||
      localStorage.getItem('buyer_country') ||
      'Uruguay';

    const allWants = (state.wants || []).filter(w => w && w.id != null);
    const allListings = (state.allListings || []).filter(l => l && l.releaseId != null);

    const classification = classifyWantlistAvailability(allWants, allListings, buyerCountryVal);
    const {
      wantsForSale,
      wantsNotForSale,
      wantsBlockedByShipping,
      wantsTrulyUnavailable,
      wantsUnverified,
      totalWantsCount,
      isBlockedByShipping,
      getWorldCount
    } = classification;

    // Sort blocked by shipping by world offers descending (most copies first),
    // and truly unavailable by wantlist popularity (wantCount)
    const sortedBlocked = [...wantsBlockedByShipping].sort((a, b) => getWorldCount(b) - getWorldCount(a));
    const sortedTrulyUnavailable = [...wantsTrulyUnavailable].sort((a, b) => (b.wantCount || 0) - (a.wantCount || 0));
    // Los bloqueados por envío ya tienen copias: el chequeo rápido sirve para los sin copias y los sin verificar.
    const stockCheckWants = [...sortedTrulyUnavailable, ...wantsUnverified];

    const renderNotForSaleItem = (w, isBlocked, isUnverified = false) => {
      const worldCount = getWorldCount(w);
      const locations = w.unshippableLocations || [];
      const locationsText = locations.length > 0
        ? `<span class="badge-seller-countries font-mono text-[9px] text-muted-graphite uppercase" title="${t('nfs.sellersIn', { list: escapeHTML(locations.join(', ')) })}">📍 ${escapeHTML(locations.slice(0, 3).join(', '))}${locations.length > 3 ? ' +' + (locations.length - 3) : ''}</span>`
        : '';
      
      const badgeHtml = isUnverified
        ? `<div class="flex items-center gap-1.5 mt-1">
             <span class="badge-unverified font-mono text-[9px] font-bold uppercase bg-surface-low text-muted-graphite border border-hairline-light px-1.5 py-0.5" title="${t('nfs.unverifiedTip')}">⏳ ${t('nfs.unverified')}</span>
           </div>`
        : isBlocked
        ? `<div class="flex items-center flex-wrap gap-1.5 mt-1">
             <span class="badge-shipping-blocked font-mono text-[9px] font-bold uppercase bg-amber-50 text-amber-800 border border-amber-300 px-1.5 py-0.5">🌍 ${worldCount > 0 ? t('nfs.forSaleN', { n: worldCount }) : t('nfs.forSale')} · ${t('nfs.noShipTo', { country: escapeHTML(shippingCountryLabel(buyerCountryVal)) })}</span>
             ${locationsText}
           </div>`
        : `<div class="flex items-center gap-1.5 mt-1">
             <span class="badge-truly-unavailable font-mono text-[9px] font-bold uppercase bg-prada-red-bg text-prada-red border border-prada-red/40 px-1.5 py-0.5">🚫 ${t('nfs.zero')}</span>
           </div>`;

      const discogsBtn = (isBlocked || isUnverified)
        ? `<a href="https://www.discogs.com/sell/release/${w ? w.id : ''}?limit=100" target="_blank" class="border border-hairline-dark hover:border-pitch-black bg-pure-white text-pitch-black font-mono text-[10px] font-bold uppercase tracking-wider px-2.5 py-1.5 transition-colors whitespace-nowrap inline-flex items-center gap-1 shadow-2xs" title="${t('nfs.otherCountriesTip')}"><span>${t('nfs.listings')} (${!isUnverified && worldCount > 0 ? worldCount : '↗'})</span><span class="material-symbols-outlined text-[12px]">open_in_new</span></a>`
        : `<a href="https://www.discogs.com/release/${w ? w.id : ''}" target="_blank" class="border border-hairline-dark hover:border-pitch-black bg-pure-white text-pitch-black font-mono text-[10px] font-bold uppercase tracking-wider px-2.5 py-1.5 transition-colors whitespace-nowrap inline-flex items-center gap-1 shadow-2xs" title="${t('nfs.releaseTip')}"><span>${t('nfs.release')}</span><span class="material-symbols-outlined text-[12px]">open_in_new</span></a>`;

      return `
        <div class="not-for-sale-row shrink-0 flex items-center justify-between p-3 border border-hairline-light bg-pure-white hover:border-pitch-black transition-all shadow-2xs font-mono" data-category="${isUnverified ? 'pending' : (isBlocked ? 'blocked' : 'zero')}" data-release-id="${w ? escapeHTML(String(w.id)) : ''}">
          <div class="not-for-sale-info flex items-center gap-3 min-w-0 flex-1">
            <div class="not-for-sale-cover w-11 h-11 border border-hairline-dark bg-bone shrink-0 overflow-hidden relative shadow-2xs" style="background-image: url('${(w && w.image) ? w.image : ''}'); background-size: cover; background-position: center;">
              ${(!w || !w.image) ? `<span class="flex items-center justify-center h-full text-muted-graphite"><span class="material-symbols-outlined text-lg">album</span></span>` : ''}
            </div>
            <div class="not-for-sale-text text-left min-w-0 flex-1">
              <span class="not-for-sale-title font-sans font-extrabold text-xs uppercase tracking-tight text-pitch-black block truncate" title="${escapeHTML(w ? w.title : '')}">${escapeHTML(w ? w.title : t('common.unknown'))}</span>
              <span class="not-for-sale-artist text-[10px] text-muted-graphite uppercase tracking-wider block truncate mt-0.5" title="${escapeHTML(w ? w.artist : '')}">${escapeHTML(w ? w.artist : t('common.unknown'))}</span>
              ${badgeHtml}
              <div class="stock-check-slot mt-1"></div>
            </div>
          </div>
          <div class="shrink-0 ml-2 flex items-center gap-1.5">
            ${w ? renderRescanReleaseButton(w.id) : ''}
            ${discogsBtn}
          </div>
        </div>
      `;
    };
    
    // Números del resumen (función pura, js/domain/wantlist-stats.js). Mismo criterio de precio que antes:
    // las copias en JPY con valores chicos vienen de un caché viejo que ya estaba en USD.
    const listingToUSD = (l) => {
      const priceVal = typeof l.priceVal === 'number' ? l.priceVal : (parseFloat(l.priceVal) || 0);
      const rate = (l.currency === 'JPY' && priceVal < 100) ? 1.0 : (CURRENCY_MAP[l.currency]?.rate || 1.0);
      return priceVal * rate;
    };
    // Precios con el filtro de estado (como el ranking de tiendas): sin él, la copia más barata podía ser una
    // Poor o "solo la funda" a US$0,50. La tienda con más discos cuenta las mismas copias y recalcula su envío.
    const minCondVal = typeof filterMinCondition !== 'undefined' && filterMinCondition ? filterMinCondition.value : 'any';
    const minCondRank = minCondVal === 'any' ? 0 : FilterEngine.getConditionRank(minCondVal);
    const acceptsCopy = minCondRank > 0 ? (l => FilterEngine.getConditionRank(l.mediaCondition) >= minCondRank) : null;
    const statsSellers = (state.groupedSellers || []).map(s => {
      if (!minCondRank) return s;
      const listings = FilterEngine.cheapestAcceptedCopies(s, minCondRank);
      const subtotal = listings.reduce((sum, l) => sum + (Number(l.priceVal) || 0), 0);
      return { ...s, listings, subtotal, estimatedShipping: listings.length ? calculateSellerShipping(s, listings) : 0 };
    });
    const stats = WantlistStats.compute({ wants: allWants, listings: allListings, sellers: statsSellers, toUSD: listingToUSD, acceptsCopy });

    // Todos los discos con copias, de la copia más barata a la más cara (lista "Más accesibles").
    const allCheapestReleases = stats.releases;
    
    // Render layout
    let html = `
      ${renderStatsInsights({ stats, classification, buyerCountryVal, minGrade: minCondRank > 0 ? minCondVal : null })}
      
      <div class="stats-grid grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <!-- COLUMN 1: MÁS ACCESIBLES -->
        <div id="stats-col-1" class="flex flex-col gap-6">
          
          <!-- CHEAPEST VINYL (ACCESIBLES RANKING CON PAGINACIÓN E INFINITO) -->
          <div class="stats-card-rich relative shadow-[4px_4px_0px_rgba(0,0,0,0.04)]" id="card-cheapest-ranking">
            <div class="absolute top-0 left-0 right-0 h-1 bg-prada-emerald"></div>
            <div class="stats-card-badge text-prada-emerald bg-emerald-50 border-prada-emerald/30">${t('cheap.badge')}</div>
            
            <div class="mb-3 pr-28">
              <h3 class="font-sans font-extrabold text-base uppercase tracking-tight text-pitch-black flex items-center gap-2">
                <span>💰 ${t('cheap.title')}</span>
                <span class="text-xs font-mono font-normal text-muted-graphite">(${allCheapestReleases.length})</span>
              </h3>
              <p class="font-mono text-[11px] text-muted-graphite mt-0.5 leading-relaxed">
                ${t('cheap.sub')}
              </p>
            </div>

            <!-- Filter & Page Size Selector Bar -->
            <div class="flex items-center justify-between gap-2 mb-2.5 pb-2.5 border-b border-hairline-light flex-wrap font-mono text-[10px]">
              <div class="flex items-center gap-1">
                <span class="text-muted-graphite uppercase font-bold text-[9px] mr-0.5">${t('page.view')}</span>
                <button type="button" class="btn-cheapest-size px-2 py-0.5 border border-pitch-black bg-pitch-black text-pure-white font-bold cursor-pointer transition-colors shadow-2xs" data-size="5">5</button>
                <button type="button" class="btn-cheapest-size px-2 py-0.5 border border-hairline-dark bg-pure-white text-pitch-black font-semibold hover:border-pitch-black cursor-pointer transition-colors shadow-2xs" data-size="10">10</button>
                <button type="button" class="btn-cheapest-size px-2 py-0.5 border border-hairline-dark bg-pure-white text-pitch-black font-semibold hover:border-pitch-black cursor-pointer transition-colors shadow-2xs" data-size="25">25</button>
                <button type="button" class="btn-cheapest-size px-2 py-0.5 border border-hairline-dark bg-pure-white text-pitch-black font-semibold hover:border-pitch-black cursor-pointer transition-colors shadow-2xs" data-size="all" data-tooltip="${t('cheap.allTip')}" data-tooltip-pos="top">${t('cheap.all')}</button>
              </div>
              <div class="relative min-w-[130px] flex-1 sm:flex-initial">
                <input type="text" id="cheapest-filter-input" placeholder="${t('cheap.filter')}" class="w-full text-[10px] uppercase font-mono px-2 py-1 border border-hairline-dark bg-pure-white text-pitch-black placeholder:text-muted-graphite focus:border-pitch-black focus:outline-none shadow-2xs" />
              </div>
            </div>

            <!-- List of items -->
            <div id="cheapest-list-container" class="flex flex-col">
              <!-- Rendered dynamically -->
            </div>

            <!-- Pagination Bar -->
            <div id="cheapest-pagination-bar" class="flex items-center justify-between mt-3 pt-2.5 border-t border-hairline-light font-mono text-[10px]">
              <!-- Rendered dynamically -->
            </div>
          </div>
          
        </div>
        
        <!-- COLUMN 2: NOT FOR SALE / RESTRICTED SHIPPING -->
        <div id="stats-col-2" class="flex flex-col gap-6 min-h-0">
          <div id="stats-not-for-sale-card" class="stats-card-rich flex flex-col relative shadow-[4px_4px_0px_rgba(0,0,0,0.04)] min-h-0">
            <div class="absolute top-0 left-0 right-0 h-1 bg-amber-500"></div>
            <div class="mb-4 shrink-0">
              <h3 class="font-sans font-extrabold text-base uppercase tracking-tight text-pitch-black">⚠️ ${t('nfs.title', { n: wantsNotForSale.length })}</h3>
              <p class="font-mono text-xs text-muted-graphite mt-1 leading-relaxed">
                ${t('nfs.sub', { country: escapeHTML(shippingCountryLabel(buyerCountryVal)) })}
              </p>
            </div>

            <!-- Filter tabs & Expand Toggle -->
            <div class="flex items-center justify-between gap-2 mb-3 flex-wrap font-mono shrink-0">
              <div class="not-for-sale-tabs flex gap-2 flex-wrap font-mono">
                <button type="button" class="not-for-sale-tab-btn active cursor-pointer" data-filter="all"
                  data-tooltip="${t('nfs.tabAllTip')}" data-tooltip-pos="top">
                  ${t('nfs.tabAll', { n: wantsNotForSale.length })}
                </button>
                <button type="button" class="not-for-sale-tab-btn cursor-pointer" data-filter="blocked"
                  data-tooltip="${t('nfs.tabBlockedTip', { country: escapeHTML(shippingCountryLabel(buyerCountryVal)) })}" data-tooltip-pos="top">
                  🌍 ${t('nfs.tabBlocked', { country: escapeHTML(shippingCountryLabel(buyerCountryVal)), n: wantsBlockedByShipping.length })}
                </button>
                <button type="button" class="not-for-sale-tab-btn cursor-pointer" data-filter="zero"
                  data-tooltip="${t('nfs.tabZeroTip')}" data-tooltip-pos="top">
                  🚫 ${t('nfs.tabZero', { n: wantsTrulyUnavailable.length })}
                </button>
                ${wantsUnverified.length > 0 ? `<button type="button" class="not-for-sale-tab-btn cursor-pointer" data-filter="pending"
                  data-tooltip="${t('nfs.tabPendingTip')}" data-tooltip-pos="top">
                  ⏳ ${t('nfs.tabPending', { n: wantsUnverified.length })}
                </button>` : ''}
              </div>
              ${wantsNotForSale.length > 0 ? `<button type="button" id="btn-rescan-not-for-sale" class="border border-hairline-dark hover:border-pitch-black bg-pure-white text-pitch-black font-mono text-[10px] font-bold uppercase tracking-wider px-2.5 py-1.5 transition-colors whitespace-nowrap inline-flex items-center gap-1.5 shadow-2xs cursor-pointer ml-auto disabled:opacity-60 disabled:cursor-wait" data-tooltip="${t('nfs.rescanTip', { n: wantsNotForSale.length })}" data-tooltip-pos="top">
                <span class="material-symbols-outlined text-[14px]">refresh</span>
                <span class="btn-rescan-text" data-progress-label data-progress-text="${t('nfs.rescanning')}">${t('nfs.rescan', { n: wantsNotForSale.length })}</span>
              </button>` : ''}
              ${stockCheckWants.length > 0 ? `<button type="button" id="btn-stock-check" class="border border-hairline-dark hover:border-pitch-black bg-pure-white text-pitch-black font-mono text-[10px] font-bold uppercase tracking-wider px-2.5 py-1.5 transition-colors whitespace-nowrap inline-flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-60 disabled:cursor-wait" data-tooltip="${t('nfs.stockTip', { n: stockCheckWants.length })}" data-tooltip-pos="top">
                <span class="material-symbols-outlined text-[14px]">travel_explore</span>
                <span data-progress-label>${t('nfs.stock', { n: stockCheckWants.length })}</span>
              </button>` : ''}
              <button type="button" id="btn-toggle-not-for-sale-height" class="border border-hairline-dark hover:border-pitch-black bg-pure-white text-pitch-black font-mono text-[10px] font-bold uppercase tracking-wider px-2.5 py-1.5 transition-colors whitespace-nowrap inline-flex items-center gap-1.5 shadow-2xs cursor-pointer ml-auto" data-tooltip="${t('nfs.toggleTip')}" data-tooltip-pos="top">
                <span class="material-symbols-outlined text-[14px]">unfold_more</span>
                <span class="btn-toggle-text">${t('nfs.expand')}</span>
              </button>
            </div>
            
            <div class="not-for-sale-list flex-1 min-h-0 overflow-y-auto flex flex-col gap-2 pr-1">
              ${wantsNotForSale.length > 0 ? (
                [...sortedBlocked.map(w => renderNotForSaleItem(w, true)),
                 ...sortedTrulyUnavailable.map(w => renderNotForSaleItem(w, false)),
                 ...wantsUnverified.map(w => renderNotForSaleItem(w, false, true))].join('')
              ) : `
                <p class="font-mono text-xs text-muted-graphite p-8 text-center bg-ivory-warm border border-hairline-dark">
                  ${t('nfs.allAvailable')}
                </p>
              `}
              <div id="not-for-sale-empty-tab" class="font-mono text-xs text-muted-graphite p-8 text-center bg-ivory-warm border border-hairline-dark" style="display: none;"></div>
            </div>
          </div>
        </div>
      </div>
    `;
    
    statsView.innerHTML = html;

    // Attach navigation & filter listeners
    statsView.querySelectorAll('.btn-back-to-sellers').forEach(btn => {
      btn.addEventListener('click', () => switchTab('sellers'));
    });

    const stockCheckBtn = statsView.querySelector('#btn-stock-check');
    if (stockCheckBtn) {
      stockCheckBtn.addEventListener('click', () => runStockCheck(stockCheckBtn, stockCheckWants, statsView.querySelector('.not-for-sale-list')));
    }

    const rescanBtn = statsView.querySelector('#btn-rescan-not-for-sale');
    if (rescanBtn) {
      rescanBtn.disabled = !!state.isScanning;
      rescanBtn.addEventListener('click', () => {
        runRescanFromButton(rescanBtn, wantsNotForSale, (n) => t('nfs.rescanDone', { n }),
          [statsView.querySelector('.not-for-sale-list')]);
      });
    }

    statsView.querySelectorAll('.not-for-sale-tab-btn[data-filter]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        statsView.querySelectorAll('.not-for-sale-tab-btn[data-filter]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const filter = btn.dataset.filter;
        let visibleCount = 0;
        statsView.querySelectorAll('.not-for-sale-row').forEach(row => {
          if (filter === 'all' || row.dataset.category === filter) {
            row.style.setProperty('display', 'flex', 'important');
            row.classList.remove('is-hidden');
            visibleCount++;
          } else {
            row.style.setProperty('display', 'none', 'important');
            row.classList.add('is-hidden');
          }
        });
        const emptyTabEl = statsView.querySelector('#not-for-sale-empty-tab');
        if (emptyTabEl) {
          if (visibleCount === 0) {
            emptyTabEl.style.display = 'block';
            if (filter === 'blocked') {
              emptyTabEl.innerHTML = t('nfs.emptyBlocked', { country: `<strong>${escapeHTML(shippingCountryLabel(buyerCountryVal))}</strong>` });
            } else if (filter === 'zero') {
              emptyTabEl.innerHTML = t('nfs.emptyZero');
            } else {
              emptyTabEl.innerHTML = t('nfs.emptyCategory');
            }
          } else {
            emptyTabEl.style.display = 'none';
          }
        }
        setTimeout(syncStatsColumnsHeight, 60);
      });
    });

    // Synchronize Column 2 card height to end exactly with Column 1 (end of "Preferencias de Diggers")
    function syncStatsColumnsHeight() {
      const col1 = statsView.querySelector('#stats-col-1');
      const col2Card = statsView.querySelector('#stats-not-for-sale-card');
      const nfsList = statsView.querySelector('.not-for-sale-list');
      if (!col1 || !col2Card || !nfsList) return;

      if (nfsList.classList.contains('is-expanded')) {
        col2Card.style.height = 'auto';
        col2Card.style.maxHeight = 'none';
        return;
      }

      if (window.innerWidth >= 1024) {
        const col1Height = col1.offsetHeight;
        if (col1Height > 300) {
          col2Card.style.height = `${col1Height}px`;
          col2Card.style.maxHeight = `${col1Height}px`;
        }
      } else {
        // En una columna, el tope de altura lo pone la lista (max-height 560px en dashboard.css); un tope igual
        // en la tarjeta, que además tiene título y botones, cortaba el final de la lista.
        col2Card.style.height = 'auto';
        col2Card.style.maxHeight = 'none';
      }
    }

    // Expand / Collapse toggle for not-for-sale-list
    const toggleHeightBtn = statsView.querySelector('#btn-toggle-not-for-sale-height');
    const nfsList = statsView.querySelector('.not-for-sale-list');
    const col2Card = statsView.querySelector('#stats-not-for-sale-card');
    if (toggleHeightBtn && nfsList) {
      toggleHeightBtn.addEventListener('click', () => {
        const isExpanded = nfsList.classList.toggle('is-expanded');
        const icon = toggleHeightBtn.querySelector('.material-symbols-outlined');
        const text = toggleHeightBtn.querySelector('.btn-toggle-text');
        if (isExpanded) {
          if (icon) icon.textContent = 'unfold_less';
          if (text) text.textContent = t('nfs.collapse');
          if (col2Card) {
            col2Card.style.height = 'auto';
            col2Card.style.maxHeight = 'none';
          }
        } else {
          if (icon) icon.textContent = 'unfold_more';
          if (text) text.textContent = t('nfs.expand');
          syncStatsColumnsHeight();
        }
      });
    }

    window.addEventListener('resize', syncStatsColumnsHeight);

    // Dynamic Pagination & Search for "MÁS ACCESIBLES"
    let cheapestState = {
      page: 1,
      pageSize: 5,
      query: ''
    };

    function updateCheapestList() {
      const container = statsView.querySelector('#cheapest-list-container');
      const paginationBar = statsView.querySelector('#cheapest-pagination-bar');
      if (!container || !paginationBar) return;

      const q = cheapestState.query.trim().toLowerCase();
      let filtered = allCheapestReleases;
      if (q) {
        filtered = allCheapestReleases.filter(x => {
          const title = (x.want?.title || '').toLowerCase();
          const artist = (x.want?.artist || '').toLowerCase();
          return title.includes(q) || artist.includes(q);
        });
      }

      if (filtered.length === 0) {
        container.innerHTML = `<p class="font-mono text-xs text-muted-graphite py-6 text-center">${t('cheap.noResults')}</p>`;
        paginationBar.innerHTML = '';
        return;
      }

      const totalItems = filtered.length;
      const isAll = cheapestState.pageSize === 'all';
      const pageSize = isAll ? totalItems : parseInt(cheapestState.pageSize, 10);
      const totalPages = Math.ceil(totalItems / pageSize) || 1;

      if (cheapestState.page > totalPages) cheapestState.page = totalPages;
      if (cheapestState.page < 1) cheapestState.page = 1;

      const startIdx = (cheapestState.page - 1) * pageSize;
      const endIdx = isAll ? totalItems : Math.min(startIdx + pageSize, totalItems);
      const pageItems = filtered.slice(startIdx, endIdx);

      // If showing many or all, add a max-height with smooth scroll
      if (pageSize > 10 || isAll) {
        container.className = 'flex flex-col max-h-[480px] overflow-y-auto pr-1 gap-1';
      } else {
        container.className = 'flex flex-col gap-1';
      }

      let rowsHtml = '';
      pageItems.forEach((x, i) => {
        const globalRank = startIdx + i + 1;
        const l = x.listing;
        const w = x.want || allWants.find(item => String(item.id) === String(l.releaseId)) || { title: 'Unknown', artist: 'Unknown', image: '' };
        rowsHtml += `
          <div class="stats-album-layout flex items-center justify-between py-2 border-b border-hairline-light font-mono hover:bg-ivory-warm/70 px-1.5 transition-colors">
            <div class="stats-album-cover w-11 h-11 border border-hairline-dark bg-bone shrink-0 shadow-2xs" style="background-image: url('${(w && w.image) ? w.image : ''}'); background-size: cover; background-position: center;"></div>
            <div class="stats-album-info ml-3 flex-1 min-w-0 text-left">
              <span class="font-sans font-bold text-xs uppercase tracking-tight text-pitch-black block truncate" title="${escapeHTML(w ? w.title : '')}">${globalRank}. ${escapeHTML(w ? w.title : t('common.unknown'))}</span>
              <span class="text-[10px] text-muted-graphite uppercase tracking-wider block truncate mt-0.5" title="${escapeHTML(w ? w.artist : '')}">${escapeHTML(w ? w.artist : t('common.unknown'))}</span>
              <div class="flex items-center justify-between mt-1 flex-wrap gap-2">
                <span class="font-mono font-bold text-xs text-emerald-700">${formatPrice(l.priceVal, l.currency)}</span>
                <span class="text-[9px] text-muted-graphite uppercase">👤 ${escapeHTML(l.sellerName || t('common.seller'))} (${escapeHTML(l.shipsFrom || 'N/A')})</span>
                <a href="${escapeHTML(discogsOfferUrl(l))}" target="_blank" class="border border-hairline-dark hover:border-pitch-black bg-pure-white text-pitch-black text-[9px] font-mono font-bold uppercase px-2 py-0.5 transition-colors shadow-2xs"
                  data-tooltip="${t('cheap.openTip')}" data-tooltip-pos="left">${t('cheap.open')}</a>
              </div>
            </div>
          </div>
        `;
      });
      container.innerHTML = rowsHtml;

      // Render Pagination Bar
      if (totalPages <= 1) {
        paginationBar.innerHTML = `
          <span class="uppercase text-[10px] text-muted-graphite">${t('cheap.showing', { n: totalItems })}</span>
          <span class="text-emerald-700 font-bold uppercase text-[10px]">${t('cheap.prices')}</span>
        `;
      } else {
        paginationBar.innerHTML = `
          <div class="flex items-center gap-1.5">
            <button type="button" id="btn-cheapest-prev" class="px-2 py-1 border border-hairline-dark bg-pure-white text-pitch-black hover:border-pitch-black cursor-pointer font-bold disabled:opacity-30 disabled:cursor-not-allowed transition-colors text-[10px] shadow-2xs" ${cheapestState.page <= 1 ? 'disabled' : ''}>
              &larr; ${t('cheap.prev')}
            </button>
            <button type="button" id="btn-cheapest-next" class="px-2 py-1 border border-hairline-dark bg-pure-white text-pitch-black hover:border-pitch-black cursor-pointer font-bold disabled:opacity-30 disabled:cursor-not-allowed transition-colors text-[10px] shadow-2xs" ${cheapestState.page >= totalPages ? 'disabled' : ''}>
              ${t('cheap.next')} &rarr;
            </button>
          </div>
          <span class="font-mono font-bold text-pitch-black text-[10px]">
            ${t('cheap.page', { page: cheapestState.page, total: totalPages })} <span class="text-muted-graphite font-normal">${t('cheap.range', { from: startIdx + 1, to: endIdx, n: totalItems })}</span>
          </span>
        `;

        const btnPrev = paginationBar.querySelector('#btn-cheapest-prev');
        const btnNext = paginationBar.querySelector('#btn-cheapest-next');
        if (btnPrev) {
          btnPrev.addEventListener('click', () => {
            if (cheapestState.page > 1) {
              cheapestState.page--;
              updateCheapestList();
            }
          });
        }
        if (btnNext) {
          btnNext.addEventListener('click', () => {
            if (cheapestState.page < totalPages) {
              cheapestState.page++;
              updateCheapestList();
            }
          });
        }
      }
      setTimeout(syncStatsColumnsHeight, 60);
    }

    // Page size selector listeners
    statsView.querySelectorAll('.btn-cheapest-size').forEach(btn => {
      btn.addEventListener('click', () => {
        statsView.querySelectorAll('.btn-cheapest-size').forEach(b => {
          b.className = 'btn-cheapest-size px-2 py-0.5 border border-hairline-dark bg-pure-white text-pitch-black font-semibold hover:border-pitch-black cursor-pointer transition-colors shadow-2xs';
        });
        btn.className = 'btn-cheapest-size px-2 py-0.5 border border-pitch-black bg-pitch-black text-pure-white font-bold cursor-pointer transition-colors shadow-2xs';
        cheapestState.pageSize = btn.dataset.size;
        cheapestState.page = 1;
        updateCheapestList();
      });
    });

    // Real-time search filter input
    const filterInput = statsView.querySelector('#cheapest-filter-input');
    if (filterInput) {
      filterInput.addEventListener('input', (e) => {
        cheapestState.query = e.target.value;
        cheapestState.page = 1;
        updateCheapestList();
      });
    }

    // Initial render of cheapest list & height synchronization
    updateCheapestList();
    setTimeout(syncStatsColumnsHeight, 100);
  } catch (err) {
    console.error('[calculateAndRenderStats Error]', err);
    statsView.innerHTML = `
      <div class="stats-card-rich" style="text-align: center; padding: 40px;">
        <span class="material-symbols-outlined text-4xl text-amber-500 mb-2">bar_chart</span>
        <h3 style="font-size: 16px; font-weight: 700; color: var(--on-surface);">${t('stats.error')}</h3>
        <p style="font-size: 12px; color: var(--tertiary); margin: 8px 0 16px;">${t('stats.errorDetail', { msg: escapeHTML(err.message) })}</p>
      </div>
    `;
  }
}



if (typeof module !== 'undefined' && module.exports) {
  module.exports = { classifyWantlistAvailability, calculateAndRenderStats, enrichWantlistStats };
}
