/**
 * Vinyl Stock Manager • UI Renderers Module (js/renderers.js)
 * Seller rankings directory, Wantlist crate cards, animated counters, statistics & toasts
 */

function updatePriorityFilterUI() {
  const priorityCount = state.wants ? state.wants.filter(w => w.isPriority).length : 0;
  const filterPriorityOnly = document.getElementById('filter-priority-only');
  const label = document.getElementById('label-filter-priority') || (filterPriorityOnly ? filterPriorityOnly.closest('label') : null);
  if (!filterPriorityOnly || !label) return;

  if (priorityCount === 0) {
    filterPriorityOnly.disabled = true;
    filterPriorityOnly.checked = false;
    label.classList.add('opacity-40', 'cursor-not-allowed');
    label.classList.remove('cursor-pointer');
    filterPriorityOnly.classList.add('cursor-not-allowed');
    label.setAttribute('data-tooltip', t('fav.noneTip'));
  } else {
    filterPriorityOnly.disabled = false;
    label.classList.remove('opacity-40', 'cursor-not-allowed');
    label.classList.add('cursor-pointer');
    filterPriorityOnly.classList.remove('cursor-not-allowed');
    label.setAttribute('data-tooltip', t('h.mostrar_unicamente_tiendas_con_discos'));
    
    // User preference from localStorage (default to false if not set)
    const saved = localStorage.getItem('filter_priority_only');
    if (saved !== null) {
      filterPriorityOnly.checked = (saved === 'true');
    }
  }
}

// Dynamic lock/unlock filters section
function toggleFiltersState(enabled) {
  const displayCurrencySelect = document.getElementById('display-currency');
  if (displayCurrencySelect) displayCurrencySelect.disabled = !enabled;
  filterMinMatches.disabled = !enabled;
  if (filterMinCondition) filterMinCondition.disabled = !enabled;
  filterCountry.disabled = !enabled;
  filterRating.disabled = !enabled;
  sortBy.disabled = !enabled;
  if (enabled) {
    updatePriorityFilterUI();
  } else {
    filterPriorityOnly.disabled = true;
  }
  if (filterHasShipping) filterHasShipping.disabled = !enabled;
  if (filterFreeShipping) filterFreeShipping.disabled = !enabled;
  
  const filterSection = document.querySelector('.filter-section');
  if (filterSection) {
    if (enabled) {
      filterSection.style.opacity = '1';
      filterSection.style.pointerEvents = 'auto';
    } else {
      filterSection.style.opacity = '0.4';
      filterSection.style.pointerEvents = 'none';
    }
  }

  // Only show horizontal filter toolbar and navigation row when results exist and are active
  const filterToolbarEl = document.getElementById('filter-toolbar');
  if (filterToolbarEl) {
    filterToolbarEl.style.display = enabled ? 'block' : 'none';
  }
  const headerNavRowEl = document.getElementById('header-nav-row');
  if (headerNavRowEl) {
    headerNavRowEl.style.display = enabled ? 'flex' : 'none';
  }
}


function animateCounter(elementId, startVal, endVal, duration = 800) {
  const el = document.getElementById(elementId);
  if (!el) return;
  
  const startTime = performance.now();
  const step = (now) => {
    const elapsed = now - startTime;
    const progress = Math.min(elapsed / duration, 1);
    const easeProgress = 1 - (1 - progress) * (1 - progress);
    const currentVal = Math.floor(startVal + (endVal - startVal) * easeProgress);
    el.textContent = I18n.formatNumber(currentVal);
    
    if (progress < 1) {
      requestAnimationFrame(step);
    }
  };
  requestAnimationFrame(step);
}

// Motion Shader: Radar Canvas Animation for Active Scanning Status


// Render loaded wants list inside Wantlist Manager for marking favorites (★)
// Pagination state for Wantlist Manager
let wantsCurrentPage = 1;
let wantsPageSize = 48; // default 48 per page; can be 24, 48, 96, or 'all'

function renderWantsListInManager(resetPage = false) {
  if (resetPage) wantsCurrentPage = 1;
  updateWantsTicker();
  updatePriorityFilterUI();
  const wantsListGrid = document.getElementById('wants-list-grid');
  const paginationBar = document.getElementById('wants-pagination-bar') || wantsPaginationBar;
  if (!wantsListGrid) return;

  // Al ordenar o buscar, los discos que siguen en pantalla se deslizan a su nuevo lugar.
  const wantKey = el => el.dataset.wantId;
  const wantsBefore = MotionPolish.flipCapture(wantsListGrid, '.record-card', wantKey);
  wantsListGrid.innerHTML = '';
  const searchVal = (wantsSearchInput ? wantsSearchInput.value : '').trim();
  
  const sortSelect = document.getElementById('wants-sort');
  const filteredWants = WantlistSync.sortWants(state.wants, sortSelect ? sortSelect.value : 'added-desc').filter(w => {
    if (!searchVal) return true;
    return FilterEngine.listingMatchesSearch(null, w, searchVal);
  });

  if (filteredWants.length === 0) {
    wantsListGrid.innerHTML = `<p style="grid-column: 1/-1; text-align: center; color: var(--tertiary); padding: 30px;" class="text-body-md font-mono text-xs uppercase text-muted-graphite">${t('wants.noSearchResults')}</p>`;
    if (paginationBar) {
      paginationBar.style.display = 'none';
      paginationBar.innerHTML = '';
    }
    return;
  }

  // Calculate pagination metrics
  const totalItems = filteredWants.length;
  const isAll = wantsPageSize === 'all';
  const pageSizeNum = isAll ? totalItems : (parseInt(wantsPageSize, 10) || 48);
  const totalPages = isAll ? 1 : Math.max(1, Math.ceil(totalItems / pageSizeNum));

  if (wantsCurrentPage > totalPages) wantsCurrentPage = totalPages;
  if (wantsCurrentPage < 1) wantsCurrentPage = 1;

  const startIndex = isAll ? 0 : (wantsCurrentPage - 1) * pageSizeNum;
  const endIndex = isAll ? totalItems : Math.min(startIndex + pageSizeNum, totalItems);
  const itemsToRender = filteredWants.slice(startIndex, endIndex);

  itemsToRender.forEach((item, index) => {
    const card = document.createElement('div');
    const isChecked = item.isPriority ? 'checked' : '';
    const starId = `star-want-${item.id || index}`;
    
    // Título y artista para mostrar (WantlistSync.displayNames, compartido con el escaneo)
    let { title: displayTitle, artist: displayArtist } = WantlistSync.displayNames(item);
    if (!displayTitle) {
      displayTitle = displayArtist || t('wants.recordN', { id: item.id || index });
      displayArtist = t('wants.unknownArtist');
    }

    card.className = `record-card record-card-animated bg-pure-white border border-hairline-dark p-2.5 flex flex-col items-center relative transition-all duration-200 hover:shadow-md cursor-pointer ${item.isPriority ? 'active-priority' : ''}`;
    card.style.animationDelay = `${Math.min(index * 0.02, 0.5)}s`;
    card.dataset.wantId = String(item.id);
    card.dataset.title = displayTitle.toLowerCase();
    card.dataset.artist = displayArtist.toLowerCase();
    
    card.innerHTML = `
      <div class="record-hover-tooltip">
        <p class="font-bold mb-0.5 leading-snug">${escapeHTML(displayTitle)}</p>
        <p class="text-zinc-400 text-[10px] leading-tight">${escapeHTML(displayArtist)}</p>
      </div>
      <div class="record-card-top-actions absolute top-2 right-2 flex items-center gap-1 z-10">
        <button type="button" class="record-star-btn ${item.isPriority ? 'active' : ''}" aria-label="${t('wants.starAria')}" data-tooltip="${item.isPriority ? t('wants.unstar') : t('wants.star')}" data-tooltip-pos="top">
          <span class="material-symbols-outlined star-icon" style="font-variation-settings: 'FILL' ${item.isPriority ? 1 : 0};">star</span>
        </button>
      </div>
      <input type="checkbox" id="${starId}" class="star-checkbox sr-only" ${isChecked}>
      <div class="record-cover-wrapper w-full aspect-square bg-surface-low mb-2 overflow-hidden border border-hairline-light flex items-center justify-center relative shadow-xs">
        ${item.image ? `<img src="${upgradeDiscogsImageUrl(item.image)}" referrerpolicy="no-referrer" class="w-full h-full object-cover select-none transition-transform duration-300 hover:scale-105" alt="${escapeHTML(displayTitle)}" loading="lazy">` : `<span class="material-symbols-outlined text-3xl text-muted-graphite">album</span>`}
      </div>
      <div class="w-full text-center px-0.5">
        <p class="font-sans font-extrabold text-[11px] uppercase tracking-tight text-pitch-black truncate w-full leading-tight mb-1" title="${escapeHTML(displayTitle)}">
          ${escapeHTML(displayTitle)}
        </p>
        <p class="font-mono text-[10px] uppercase tracking-wider text-muted-graphite truncate w-full leading-tight font-medium" title="${escapeHTML(displayArtist)}">
          ${escapeHTML(displayArtist)}
        </p>
      </div>
    `;

    const coverImg = card.querySelector('.record-cover-wrapper img');
    if (coverImg) {
      coverImg.addEventListener('error', function() {
        this.style.display = 'none';
        const wrapper = this.closest('.record-cover-wrapper');
        if (wrapper && !wrapper.querySelector('.material-symbols-outlined')) {
          wrapper.innerHTML = '<span class="material-symbols-outlined text-3xl text-muted-graphite">album</span>';
        }
      });
    }

    const starBtn = card.querySelector('.record-star-btn');
    const starIcon = card.querySelector('.record-star-btn .star-icon');
    const starCheckbox = card.querySelector('.star-checkbox');
    const inspectBtn = card.querySelector('.record-inspect-btn');

    // Handle Quick Inspector & audio preview
    if (inspectBtn) {
      inspectBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (typeof openQuickInspector === 'function') {
          openQuickInspector(null, item.id);
        }
      });
    }

    const toggleStar = (e) => {
      if (e) {
        e.stopPropagation();
        e.preventDefault();
      }
      item.isPriority = !item.isPriority;
      cacheRepository.savePriorityFromWants(state.username, state.wants);
      updatePriorityFilterUI();
      if (starCheckbox) starCheckbox.checked = item.isPriority;
      if (starBtn) {
        starBtn.classList.toggle('active', item.isPriority);
        starBtn.setAttribute('data-tooltip', item.isPriority ? t('wants.unstar') : t('wants.star'));
        if (item.isPriority) {
          starBtn.classList.add('star-pop-anim');
          starBtn.addEventListener('animationend', () => starBtn.classList.remove('star-pop-anim'), { once: true });
        }
      }
      if (starIcon) {
        starIcon.style.fontVariationSettings = `'FILL' ${item.isPriority ? 1 : 0}`;
      }
      card.classList.toggle('active-priority', item.isPriority);

      if (item.isPriority && window.Motion && window.Motion.starBurst) {
        window.Motion.starBurst(starBtn || card, true);
      }
    };

    if (starBtn) {
      starBtn.addEventListener('click', (e) => toggleStar(e));
    }
    card.addEventListener('click', (e) => {
      if (e.target.closest('.record-star-btn')) return;
      toggleStar(e);
    });

    wantsListGrid.appendChild(card);
  });
  MotionPolish.flipPlay(wantsListGrid, '.record-card', wantKey, wantsBefore, 'record-card-animated');

  // Render Archival Pagination Bar
  if (paginationBar) {
    renderWantsPaginationBar(paginationBar, totalItems, totalPages, startIndex, endIndex);
  }

  // Patch star burst microanimations after render
  if (window.Motion) {
    requestAnimationFrame(() => window.Motion.patchStarCards());
  }
}

function renderWantsPaginationBar(container, totalItems, totalPages, startIndex, endIndex) {
  if (totalItems <= 0) {
    container.style.display = 'none';
    container.innerHTML = '';
    return;
  }
  container.style.display = 'block';

  // Build page numbers (smart window)
  const pagesToShow = [];
  if (totalPages <= 7) {
    for (let p = 1; p <= totalPages; p++) pagesToShow.push(p);
  } else {
    pagesToShow.push(1);
    if (wantsCurrentPage > 3) {
      pagesToShow.push('ellipsis-1');
    }
    const windowStart = Math.max(2, wantsCurrentPage - 1);
    const windowEnd = Math.min(totalPages - 1, wantsCurrentPage + 1);
    for (let p = windowStart; p <= windowEnd; p++) {
      if (!pagesToShow.includes(p)) pagesToShow.push(p);
    }
    if (wantsCurrentPage < totalPages - 2) {
      pagesToShow.push('ellipsis-2');
    }
    if (!pagesToShow.includes(totalPages)) {
      pagesToShow.push(totalPages);
    }
  }

  const chipsHtml = pagesToShow.map(p => {
    if (typeof p === 'string' && p.startsWith('ellipsis')) {
      return `<span class="w-6 h-8 flex items-center justify-center text-muted-graphite font-mono text-xs select-none">…</span>`;
    }
    if (p === wantsCurrentPage) {
      return `
        <button type="button" class="w-8 h-8 flex items-center justify-center bg-pitch-black text-pure-white font-mono font-extrabold text-xs border border-pitch-black shadow-xs cursor-default relative"
          data-tooltip="${t('page.current', { p })}" data-tooltip-pos="top">
          <span class="absolute top-0 left-0 right-0 h-0.5 bg-prada-red"></span>
          ${p}
        </button>
      `;
    }
    return `
      <button type="button" class="wants-page-btn w-8 h-8 flex items-center justify-center bg-pure-white hover:bg-surface-low text-pitch-black font-mono font-semibold text-xs border border-hairline-dark hover:border-pitch-black transition-colors cursor-pointer" data-page="${p}" title="${t('page.goTo', { p })}"
        data-tooltip="${t('page.goTo', { p })}" data-tooltip-pos="top">
        ${p}
      </button>
    `;
  }).join('');

  const sizes = [24, 48, 96, 'all'];
  const sizeChipsHtml = sizes.map(s => {
    const label = s === 'all' ? t('page.all') : s;
    const isSelected = wantsPageSize === s || (s === 'all' && wantsPageSize === 'all');
    if (isSelected) {
      return `<span class="bg-pitch-black text-pure-white font-mono font-bold text-[10px] px-2.5 py-1 uppercase tracking-wider select-none" data-tooltip="${s === 'all' ? t('page.showingAll') : t('page.showingN', { n: s })}" data-tooltip-pos="top">${label}</span>`;
    }
    return `<button type="button" class="wants-size-btn bg-pure-white hover:bg-surface-low text-pitch-black font-mono text-[10px] font-semibold px-2.5 py-1 uppercase tracking-wider border-l border-hairline-dark transition-colors cursor-pointer" data-size="${s}"
      data-tooltip="${s === 'all' ? t('page.showAll') : t('page.showN', { n: s })}" data-tooltip-pos="top">${label}</button>`;
  }).join('');

  container.innerHTML = `
    <div class="flex flex-col md:flex-row items-center justify-between gap-4 p-4 bg-pure-white border border-hairline-dark font-mono shadow-xs">
      <!-- Left: Item Count & Range Info -->
      <div class="flex items-center gap-2 text-xs text-muted-graphite tracking-wide">
        <span class="inline-block w-2 h-2 bg-prada-red shrink-0 shadow-xs"></span>
        <span>${t('page.range', { from: `<strong class="text-pitch-black font-bold font-mono">${totalItems === 0 ? 0 : startIndex + 1} - ${endIndex}</strong>`, total: `<strong class="text-pitch-black font-bold font-mono">${totalItems}</strong>` })}</span>
        <span class="text-neutral-400">|</span>
        <span>${t('page.of', { page: `<strong class="text-pitch-black font-bold font-mono">${wantsCurrentPage}</strong>`, total: `<strong class="text-pitch-black font-bold font-mono">${totalPages}</strong>` })}</span>
      </div>

      <!-- Center: Navigation Buttons (Previous, Chips, Next) -->
      <div class="flex items-center gap-1.5 flex-wrap justify-center">
        <!-- First Page -->
        <button type="button" class="wants-page-btn px-2 h-8 border border-hairline-dark bg-pure-white hover:bg-surface-low text-pitch-black text-xs font-mono font-bold uppercase transition-colors hover:border-pitch-black disabled:opacity-25 disabled:pointer-events-none cursor-pointer flex items-center justify-center" data-page="1" ${wantsCurrentPage === 1 ? 'disabled' : ''} title="${t('page.first')}"
          data-tooltip="${t('page.firstTip')}" data-tooltip-pos="top">
          <span class="material-symbols-outlined text-[16px] leading-none">first_page</span>
        </button>

        <!-- Previous -->
        <button type="button" class="wants-page-btn px-2.5 h-8 border border-hairline-dark bg-pure-white hover:bg-surface-low text-pitch-black text-xs font-mono font-bold uppercase transition-colors hover:border-pitch-black disabled:opacity-25 disabled:pointer-events-none cursor-pointer flex items-center gap-1" data-page="${wantsCurrentPage - 1}" ${wantsCurrentPage === 1 ? 'disabled' : ''} title="${t('page.prev')}"
          data-tooltip="${t('page.prev')}" data-tooltip-pos="top">
          <span class="material-symbols-outlined text-[15px] leading-none">chevron_left</span>
          <span class="hidden sm:inline text-[10px] tracking-wider">${t('page.prevShort')}</span>
        </button>

        <!-- Page Chips -->
        ${chipsHtml}

        <!-- Next -->
        <button type="button" class="wants-page-btn px-2.5 h-8 border border-hairline-dark bg-pure-white hover:bg-surface-low text-pitch-black text-xs font-mono font-bold uppercase transition-colors hover:border-pitch-black disabled:opacity-25 disabled:pointer-events-none cursor-pointer flex items-center gap-1" data-page="${wantsCurrentPage + 1}" ${wantsCurrentPage === totalPages ? 'disabled' : ''} title="${t('page.next')}"
          data-tooltip="${t('page.next')}" data-tooltip-pos="top">
          <span class="hidden sm:inline text-[10px] tracking-wider">${t('page.nextShort')}</span>
          <span class="material-symbols-outlined text-[15px] leading-none">chevron_right</span>
        </button>

        <!-- Last Page -->
        <button type="button" class="wants-page-btn px-2 h-8 border border-hairline-dark bg-pure-white hover:bg-surface-low text-pitch-black text-xs font-mono font-bold uppercase transition-colors hover:border-pitch-black disabled:opacity-25 disabled:pointer-events-none cursor-pointer flex items-center justify-center" data-page="${totalPages}" ${wantsCurrentPage === totalPages ? 'disabled' : ''} title="${t('page.last', { n: totalPages })}"
          data-tooltip="${t('page.lastTip', { n: totalPages })}" data-tooltip-pos="top">
          <span class="material-symbols-outlined text-[16px] leading-none">last_page</span>
        </button>
      </div>

      <!-- Right: Page Size Selector -->
      <div class="flex items-center gap-2 text-xs">
        <span class="text-muted-graphite uppercase text-[10px] tracking-wider font-mono hidden md:inline">${t('page.view')}</span>
        <div class="inline-flex border border-hairline-dark overflow-hidden">
          ${sizeChipsHtml}
        </div>
      </div>
    </div>
  `;

  // Attach click events to page buttons
  container.querySelectorAll('.wants-page-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const targetPage = parseInt(btn.dataset.page, 10);
      if (!isNaN(targetPage) && targetPage >= 1 && targetPage <= totalPages && targetPage !== wantsCurrentPage) {
        wantsCurrentPage = targetPage;
        renderWantsListInManager(false);
        const scrollTarget = document.querySelector('.wantlist-toolbar') || document.getElementById('wants-list-grid');
        if (scrollTarget) {
          scrollTarget.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    });
  });

  // Attach click events to size buttons
  container.querySelectorAll('.wants-size-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const newSize = btn.dataset.size;
      wantsPageSize = newSize === 'all' ? 'all' : (parseInt(newSize, 10) || 48);
      wantsCurrentPage = 1;
      renderWantsListInManager(false);
      const scrollTarget = document.querySelector('.wantlist-toolbar') || document.getElementById('wants-list-grid');
      if (scrollTarget) {
        scrollTarget.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });
}

function filterWantsInManager() {
  renderWantsListInManager(true);
}

function populateCountryFilter() {
  if (!filterCountry) return;
  
  const currentSelection = filterCountry.value;
  
  // Collect all unique shipsFrom strings
  const rawCountries = state.groupedSellers
    .map(s => s.shipsFrom ? s.shipsFrom.trim() : '')
    .filter(Boolean);

  // Map and clean up common country representations
  const uniqueMap = new Map();
  rawCountries.forEach(c => {
    // El mismo agrupamiento que usa el filtro (FilterEngine.countryKeyOf).
    const clean = FilterEngine.countryKeyOf(c, COUNTRY_CONFIG);

    const key = clean.toLowerCase();
    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, clean);
    }
  });

  // Sort alphabetically
  const sortedCountries = Array.from(uniqueMap.values()).sort((a, b) => I18n.countryName(a).localeCompare(I18n.countryName(b)));

  // Build options HTML
  let optionsHtml = `<option value="all" data-i18n="h.cualquier_pais">${t('h.cualquier_pais')}</option>`;
  optionsHtml += `<option value="Europe">${t('filter.europe')}</option>`;

  sortedCountries.forEach(countryName => {
    optionsHtml += `<option value="${escapeHTML(countryName)}">${escapeHTML(I18n.countryName(countryName))}</option>`;
  });

  filterCountry.innerHTML = optionsHtml;

  // Preserve previous selection if it still exists
  if (Array.from(filterCountry.options).some(o => o.value === currentSelection)) {
    filterCountry.value = currentSelection;
  } else {
    filterCountry.value = 'all';
  }
}


// Highlight matching query text with fluorescent mark
function highlightQueryText(text, query) {
  return FilterEngine.splitByMatch(text, query)
    .map(p => (p.hit ? `<mark class="highlight-matched-text">${escapeHTML(p.text)}</mark>` : escapeHTML(p.text))).join('');
}

// Envío que informó Discogs para este listado, o null si no lo informó (no se inventa un valor).
function knownListingShipping(l) {
  if (l && l.isDirectFree) return 0;
  const v = l && (typeof l.shippingVal === 'number' ? l.shippingVal : parseFloat(l.shippingVal));
  return v > 0 ? v : null;
}

// Sort seller listings by column and direction
function sortSellerListings(listings, col, dir = 'asc') {
  const sorted = [...listings];
  sorted.sort((a, b) => {
    if (col === 'price') {
      const pA = typeof a.priceVal === 'number' ? a.priceVal : (parseFloat(a.priceVal) || 0);
      const pB = typeof b.priceVal === 'number' ? b.priceVal : (parseFloat(b.priceVal) || 0);
      return dir === 'asc' ? pA - pB : pB - pA;
    }
    if (col === 'condition') {
      const rA = getConditionRank(a.mediaCondition);
      const rB = getConditionRank(b.mediaCondition);
      // Las copias sin dato de estado van al final en ambos sentidos.
      if (rA === null || rB === null) return (rA === null) - (rB === null);
      // asc = best condition first (Mint down to Poor), desc = worst first
      return dir === 'asc' ? rB - rA : rA - rB;
    }
    if (col === 'shipping') {
      // Los listados sin envío informado van al final en ambos sentidos.
      const sA = knownListingShipping(a);
      const sB = knownListingShipping(b);
      if (sA === null || sB === null) return (sA === null) - (sB === null);
      return dir === 'asc' ? sA - sB : sB - sA;
    }
    if (col === 'title') {
      const wantA = (state.wants || []).find(w => String(w.id) === String(a.releaseId));
      const wantB = (state.wants || []).find(w => String(w.id) === String(b.releaseId));
      const strA = `${wantA?.artist || a.releaseArtist || a.artist || ''} — ${wantA?.title || a.releaseTitle || a.title || ''}`.toLowerCase();
      const strB = `${wantB?.artist || b.releaseArtist || b.artist || ''} — ${wantB?.title || b.releaseTitle || b.title || ''}`.toLowerCase();
      return dir === 'asc' ? strA.localeCompare(strB) : strB.localeCompare(strA);
    }
    return 0;
  });
  return sorted;
}

// Generate the HTML for catalog rows of a seller
function buildSellerListingRowsHtml(activeListings, seller, priorityIds, searchQuery, bundleItemShipping) {
  let listingsHtml = '';
  if (!searchQuery) activeListings = budgetPicksFirst(seller.name, activeListings); // buscando, primero lo que coincide
  activeListings.forEach((list, rowIdx) => {
    const budgetPick = budgetPickMark(seller.name, list);
    const pageNumber = Math.floor(rowIdx / 10) + 1;
    const isHiddenStyle = pageNumber > 1 ? 'display: none;' : '';
    const wantInfo = (state.wants || []).find(w => String(w.id) === String(list.releaseId)) || { title: '', artist: t('wants.unknownArtist') };
    const isPriority = priorityIds.some(pid => String(pid) === String(list.releaseId));
    const starHtml = isPriority ? `<span class="text-prada-red mr-1" title="${t('wants.priority')}">★</span>` : '';
    const coverRaw = wantInfo.image || wantInfo.cover || wantInfo.thumb || wantInfo.coverImage || wantInfo.cover_image || list.image || '';
    const coverThumb = typeof upgradeDiscogsImageUrl === 'function' ? upgradeDiscogsImageUrl(coverRaw) : coverRaw;
    const imgHtml = coverThumb
      ? `<img alt="${escapeHTML(wantInfo.title || 'Vinyl')}" referrerpolicy="no-referrer" class="w-full h-full object-cover select-none group-hover/img:scale-110 transition-transform duration-300" src="${escapeHTML(coverThumb)}" loading="lazy"/>
         <div class="w-full h-full hidden items-center justify-center bg-stone-100 text-stone-400"><span class="material-symbols-outlined text-sm">album</span></div>`
      : `<div class="w-full h-full flex items-center justify-center bg-stone-100 text-stone-400"><span class="material-symbols-outlined text-sm">album</span></div>`;

    const artistLabel = wantInfo.artist || list.releaseArtist || list.artist || 'Unknown Artist';
    const titleLabel = wantInfo.title || list.releaseTitle || list.title || t('wants.recordN', { id: list.releaseId });
    const labelText = [wantInfo.label || list.label || '', wantInfo.catno || list.catno || '', wantInfo.year || list.year || ''].filter(Boolean).join(' • ');

    const isSearchHit = Boolean(searchQuery && FilterEngine.listingMatchesSearch(list, wantInfo, searchQuery));

    const rowHighlightClass = isSearchHit ? 'is-search-hit' : '';
    const titleHighlightClass = isSearchHit ? 'highlight-marker-title' : '';
    const priceHighlightHtml = isSearchHit
      ? `<span class="highlight-marker-price text-sm tracking-tight">${formatPrice(list.priceVal, list.currency)}</span>`
      : `<span class="font-bold text-sm text-pitch-black tracking-tight">${formatPrice(list.priceVal, list.currency)}</span>`;

    const formattedTitle = isSearchHit
      ? highlightQueryText(`${artistLabel} — ${titleLabel}`, searchQuery)
      : escapeHTML(`${artistLabel} — ${titleLabel}`);

    listingsHtml += `
      <div class="seller-listing-row ${rowHighlightClass}${isRecordExcluded(seller, list) ? ' is-out' : ''}${budgetPick.className} grid grid-cols-12 gap-3 items-center px-4 py-2.5 hover:bg-ivory-warm transition-colors cursor-pointer" data-seller="${escapeHTML(seller.name)}"${budgetPick.attrs} data-page="${pageNumber}" style="${isHiddenStyle}">
        <div class="col-span-4 flex items-center gap-3">
          <input ${isRecordExcluded(seller, list) ? '' : 'checked=""'} data-include-record="${escapeHTML(String(list.releaseId))}" aria-label="${escapeHTML(t('row.includeAria', { title: titleLabel }))}" class="h-4 w-4 border-hairline-dark text-prada-red shrink-0 focus:ring-0 cursor-pointer" type="checkbox"
            data-tooltip="${t('row.includeTip')}" data-tooltip-pos="top"/>
          <div class="w-12 h-12 bg-bone border border-hairline-light shrink-0 overflow-hidden relative group/img cursor-pointer"
            data-action="inspect" data-seller="${escapeHTML(seller.name)}" data-release-id="${list.releaseId}" data-listing-id="${list.listingId || ''}"
            data-tooltip="${t('row.inspectTip')}" data-tooltip-pos="top">
            ${imgHtml}
          </div>
          <div class="flex flex-col min-w-0 font-mono">
            <span class="font-sans font-bold text-xs sm:text-sm tracking-tight text-pitch-black shop-row__title hover:text-prada-red transition-colors cursor-pointer ${titleHighlightClass}"
              data-action="inspect" data-seller="${escapeHTML(seller.name)}" data-release-id="${list.releaseId}" data-listing-id="${list.listingId || ''}"
              data-tooltip="${t('row.inspectTip')}" data-tooltip-pos="top">
              ${starHtml}${formattedTitle}
            </span>
            <span class="text-[10px] text-muted-graphite uppercase truncate mt-0.5">${escapeHTML(labelText || 'DISCOGS MARKETPLACE ITEM')}</span>${scanChangeTagHTML(list)}
          </div>
        </div>
        <div class="col-span-2 flex justify-center items-center gap-1.5 font-mono text-[10px]">
          ${renderGoldmineTag(list.mediaCondition, false)}
          ${renderGoldmineTag(list.sleeveCondition, true)}
        </div>
        <div class="col-span-2 text-right font-mono">
          ${priceHighlightHtml}
          ${salesBadgeSlot(list)}
        </div>
        <div class="col-span-2 text-right font-mono text-[11px]">
          ${knownListingShipping(list) !== null
            ? `<span class="text-muted-graphite line-through text-[10px] block" data-tooltip="${t('row.shipKnownTip')}" data-tooltip-pos="top">${formatPrice(knownListingShipping(list), list.currency)}</span>`
            : `<span class="text-muted-graphite line-through text-[10px] block" data-tooltip="${t('row.shipEstTip')}" data-tooltip-pos="top">≈ ${formatPrice(ShippingEngine.calculateSellerShipping(seller, [list]), seller.currency)}</span>`}
          <span class="font-bold text-prada-emerald block row-bundle" data-tooltip="${t('row.bundleTip')}" data-tooltip-pos="top">${t('row.bundle')} ${formatPrice(bundleItemShipping, seller.currency)}</span>
        </div>
        <div class="col-span-2 flex justify-center gap-1">
          <button type="button" class="preview-btn" data-preview-release="${escapeHTML(String(list.releaseId))}" data-preview-title="${escapeHTML(titleLabel)}" data-preview-artist="${escapeHTML(artistLabel)}" data-preview-cover="${escapeHTML(coverThumb || '')}"
            aria-label="${t('row.listenAria', { title: escapeHTML(titleLabel) })}" data-tooltip="${t('row.listenTip')}" data-tooltip-pos="left">
            <span class="material-symbols-outlined">play_arrow</span>
          </button>
          ${renderRescanReleaseButton(list.releaseId)}
          <a href="${escapeHTML(discogsOfferUrl(list))}" target="_blank" class="w-7 h-7 border border-hairline-light hover:border-prada-blue hover:text-prada-blue flex items-center justify-center text-pitch-black transition-colors" title="${t('row.openListing')}"
            data-tooltip="${t('row.openListingTip')}" data-tooltip-pos="left">
            <span class="material-symbols-outlined text-[15px]">arrow_forward</span>
          </a>
        </div>
      </div>
    `;
  });
  return listingsHtml;
}

// Handle column header clicks to sort seller listings
function handleSellerColumnSort(sellerName, col) {
  if (!state.sellerSort) state.sellerSort = new Map();
  const current = state.sellerSort.get(sellerName);
  
  let newDir = 'asc';
  if (current && current.col === col) {
    newDir = current.dir === 'asc' ? 'desc' : 'asc';
  } else if (col === 'condition') {
    newDir = 'asc'; // Mint down to Poor
  }
  
  state.sellerSort.set(sellerName, { col, dir: newDir });
  if (budgetPicks.seller === sellerName) budgetPicks.first = false; // siguen marcados, pero en el orden elegido
  
  const seller = (state.groupedSellers || []).find(s => s.name === sellerName);
  if (!seller) return;
  
  const rawListings = [...(seller.displayListings || seller.listings || [])];
  const sortedListings = sortSellerListings(rawListings, col, newDir);
  seller.displayListings = sortedListings;
  
  const rowsContainer = document.getElementById(`rows-${sellerName}`);
  if (rowsContainer) {
    const priorityIds = (state.wants || []).filter(w => w.isPriority).map(w => w.id);
    const searchQuery = filterSearchRelease ? filterSearchRelease.value.trim().toLowerCase() : '';
    const bundleItemShipping = sellerBundleShipping(seller);
    
    rowsContainer.innerHTML = buildSellerListingRowsHtml(sortedListings, seller, priorityIds, searchQuery, bundleItemShipping);
  }
  
  // Update header classes and indicators
  const detailsDiv = document.getElementById(`details-${sellerName}`);
  if (detailsDiv) {
    const sortBtns = detailsDiv.querySelectorAll('.btn-sort-col');
    sortBtns.forEach(btn => {
      const bCol = btn.getAttribute('data-col');
      const icon = btn.querySelector('.sort-icon');
      if (bCol === col) {
        btn.classList.add('text-prada-red', 'font-extrabold');
        btn.classList.remove('text-muted-graphite');
        if (icon) {
          icon.textContent = newDir === 'asc' ? '↑' : '↓';
          icon.className = 'sort-icon font-mono text-[10px] text-prada-red font-bold';
        }
      } else {
        btn.classList.remove('text-prada-red', 'font-extrabold');
        btn.classList.add('text-muted-graphite');
        if (icon) {
          icon.textContent = '↕';
          icon.className = 'sort-icon font-mono text-[10px] text-muted-graphite/50 font-normal';
        }
      }
    });
  }
  
  // Reset pagination to page 1
  if (typeof goToSellerPage === 'function') {
    goToSellerPage(sellerName, 1);
  }
}

// Render dynamic results card matching filters
// --- Piezas de renderResults (etapa 3.1) ---

// Vista "sin resultados" para los filtros actuales.
function showNoResultsView() {
  emptyState.style.display = 'none';
  resultsGrid.style.display = 'none';
  const resultsViewWrapper = document.getElementById('results-view-wrapper');
  if (resultsViewWrapper) resultsViewWrapper.style.display = 'none';
  noResultsState.style.display = 'block';
  const smartCard = document.getElementById('smart-purchase-card');
  if (smartCard) smartCard.style.display = 'none';
  const headerNavRow = document.getElementById('header-nav-row');
  if (headerNavRow) headerNavRow.style.display = 'flex';
  const tabNavigation = document.getElementById('tab-navigation');
  if (tabNavigation) tabNavigation.style.display = 'flex';
  const filterToolbar = document.getElementById('filter-toolbar');
  if (filterToolbar) filterToolbar.style.display = 'block';
  const statsView = document.getElementById('stats-view');
  if (statsView) statsView.style.display = 'none';
  currentAppView = 'results-no-results';
  updateForwardAndBackButtons();
}

// Anima los contadores del encabezado desde su valor actual.
function animateHeaderMetrics() {
  const currentWantsVal = parseInt(document.getElementById('metric-wants-count')?.textContent.replace(/,/g, '') || '0', 10) || 0;
  const currentSellersVal = parseInt(document.getElementById('metric-sellers-count')?.textContent.replace(/,/g, '') || '0', 10) || 0;
  const currentMatchesVal = parseInt(document.getElementById('metric-matches-count')?.textContent.replace(/,/g, '') || '0', 10) || 0;

  animateCounter('metric-wants-count', currentWantsVal, state.wants.length);
  animateCounter('metric-sellers-count', currentSellersVal, state.groupedSellers.length);
  animateCounter('metric-matches-count', currentMatchesVal, state.allListings.length);
}

// Muestra la vista de resultados según la pestaña activa.
function showResultsView() {
  emptyState.style.display = 'none';
  noResultsState.style.display = 'none';
  const headerNavRow = document.getElementById('header-nav-row');
  if (headerNavRow) headerNavRow.style.display = 'flex';
  const tabNavigation = document.getElementById('tab-navigation');
  if (tabNavigation) tabNavigation.style.display = 'flex';
  const filterToolbar = document.getElementById('filter-toolbar');
  if (filterToolbar) filterToolbar.style.display = 'block';
  const refreshWantsBtn = document.getElementById('refresh-wants-btn');
  if (refreshWantsBtn) {
    refreshWantsBtn.style.display = 'flex';
    refreshWantsBtn.disabled = false;
  }
  const currentActiveTab = state.currentTab || 'sellers';
  currentAppView = `results-${currentActiveTab}`;
  updateForwardAndBackButtons();
  resultsGrid.style.display = currentActiveTab === 'sellers' ? 'flex' : 'none';
  const resultsViewWrapper = document.getElementById('results-view-wrapper');
  if (resultsViewWrapper) resultsViewWrapper.style.display = currentActiveTab === 'sellers' ? 'flex' : 'none';
  const smartCard = document.getElementById('smart-purchase-card');
  if (smartCard) smartCard.style.display = currentActiveTab === 'sellers' ? 'block' : 'none';
  const statsView = document.getElementById('stats-view');
  if (statsView) statsView.style.display = currentActiveTab === 'stats' ? 'flex' : 'none';
  const localView = document.getElementById('local-view');
  if (localView) localView.style.display = currentActiveTab === 'local' ? 'block' : 'none';
  document.getElementById('recos-view').style.display = currentActiveTab === 'recos' ? 'block' : 'none';
  if (currentActiveTab === 'stats') {
    calculateAndRenderStats();
  }
}

// Indicadores superiores (ticker) y animación de entrada de la grilla.
// "N discos" de la barra de arriba. Se actualiza al cargar o mostrar la lista de deseos, no solo al dibujar
// resultados: antes, al abrir la app con la lista guardada, decía "0 discos".
function updateWantsTicker() {
  const tickerWants = document.getElementById('ticker-wants-count');
  if (tickerWants) tickerWants.textContent = t('ticker.records', { n: (state.wants || []).length });
}

function updateResultsTickers(filtered) {
  updateWantsTicker();
  const tickerSellers = document.getElementById('ticker-sellers-count');
  if (tickerSellers) tickerSellers.textContent = `${filtered.length}`;
  const tickerMatches = document.getElementById('ticker-matches-count');
  // Lo que se ve en las tarjetas; buscando un disco o un artista, solo las ofertas que coinciden.
  const query = filterSearchRelease ? filterSearchRelease.value.trim().toLowerCase() : '';
  const wantsById = query ? new Map((state.wants || []).map(w => [String(w.id), w])) : null;
  const isHit = l => !query || FilterEngine.listingMatchesSearch(l, wantsById.get(String(l.releaseId)), query);
  const totalOffersCount = filtered.reduce((s, sel) => s + (sel.displayListings || sel.listings || []).filter(isHit).length, 0);
  if (tickerMatches) tickerMatches.textContent = I18n.formatNumber(totalOffersCount);
  const selectionSummary = document.getElementById('selection-sellers-summary');
  if (selectionSummary) {
    const n = filtered.length;
    selectionSummary.textContent = t('results.summary', { n });
  }

  if (window.Motion) {
    const wantsCount   = parseInt(document.getElementById('metric-wants-count')?.textContent || '0');
    const sellersCount = filtered.length;
    const matchesCount = totalOffersCount;
    window.Motion.animateMetrics(wantsCount, sellersCount, matchesCount);

    requestAnimationFrame(() => {
      const resultsEl = document.getElementById('results-grid');
      if (resultsEl) resultsEl.classList.add('visible');
    });
  }
}

// Conecta los eventos de las tarjetas de la grilla (expandir, paginar, ordenar columnas, abrir inspector)
// y restaura la página en la que estaba cada vendedor. Extraída de renderResults (etapa 3.1).
// root: dónde buscar (cada tanda de tarjetas se enlaza sola antes de agregarse a la grilla).
function bindResultsGridEvents(root = document) {
  // Attach expand / collapse event listeners to cards with Prada styling
  // (el botón de la flecha o cualquier parte libre del encabezado). La tarjeta crece en el lugar.
  root.querySelectorAll('.btn-collapse').forEach(btn => {
    const sName = btn.getAttribute('data-seller');
    const toggle = () => {
      const detailsDiv = document.getElementById(`details-${sName}`);
      const card = document.getElementById(`seller-card-${sName}`);
      const before = card ? card.offsetHeight : 0;
      if (detailsDiv && detailsDiv.style.display !== 'none') collapseSellerCard(sName);
      else expandSellerCard(sName);
      MotionPolish.growFrom(card, before, 'card');
    };
    btn.addEventListener('click', toggle);
    const header = btn.closest('[id^="header-strip-"]');
    if (header) header.addEventListener('click', (e) => {
      // Ni sobre otro control, ni al terminar de seleccionar texto (copiar el nombre de la tienda).
      if (e.target.closest('button, a, input') || String(window.getSelection())) return;
      toggle();
    });
  });

  // Attach pagination event listeners inside seller cards
  root.querySelectorAll('.seller-pagination').forEach(paginationEl => {
    const sName = paginationEl.getAttribute('data-seller');
    const prevBtn = paginationEl.querySelector('.btn-seller-prev');
    const nextBtn = paginationEl.querySelector('.btn-seller-next');
    const btnGroup = paginationEl.querySelector('.seller-page-btn-group');

    if (prevBtn) {
      prevBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const curPage = parseInt(paginationEl.getAttribute('data-current-page'), 10) || 1;
        goToSellerPage(sName, curPage - 1);
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const curPage = parseInt(paginationEl.getAttribute('data-current-page'), 10) || 1;
        goToSellerPage(sName, curPage + 1);
      });
    }

    if (btnGroup) {
      btnGroup.addEventListener('click', (e) => {
        e.stopPropagation();
        const pageBtn = e.target.closest('.btn-seller-page');
        if (pageBtn) {
          const page = parseInt(pageBtn.getAttribute('data-page'), 10);
          if (page) goToSellerPage(sName, page);
        }
      });
    }
  });

  // Attach in-card column sort event listeners
  root.querySelectorAll('.btn-sort-col').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const sName = btn.getAttribute('data-seller');
      const col = btn.getAttribute('data-col');
      if (sName && col && typeof handleSellerColumnSort === 'function') {
        handleSellerColumnSort(sName, col);
      }
    });
  });

  // Handle click on listing row to inspect and listen to audio in modal
  root.querySelectorAll('.seller-listing-row').forEach(row => {
    row.addEventListener('click', (e) => {
      // Do nothing if user is clicking on checkbox or the external Discogs arrow link
      if (e.target.closest('input[type="checkbox"], a')) return;

      const sName = row.getAttribute('data-seller');
      const inspectEl = row.querySelector('[data-action="inspect"]');
      const rId = inspectEl ? inspectEl.getAttribute('data-release-id') : null;
      const lId = inspectEl ? inspectEl.getAttribute('data-listing-id') : null;
      if (typeof openQuickInspector === 'function' && rId) {
        openQuickInspector(sName, rId, lId);
      }
    });
  });
}

function renderResults() {
  // Un pedido que venía de antes (envíos, cotización) puede terminar en pleno escaneo: el escaneo dibuja al terminar.
  if (state.resultsOnHold) return;
  if (state.groupedSellers.length === 0) {
    if (state.wants.length > 0) {
      showWantlistManager(false);
    } else {
      emptyState.style.display = 'flex';
      resultsGrid.style.display = 'none';
      const resultsViewWrapper = document.getElementById('results-view-wrapper');
      if (resultsViewWrapper) resultsViewWrapper.style.display = 'none';
      noResultsState.style.display = 'none';
      const smartCard = document.getElementById('smart-purchase-card');
      if (smartCard) smartCard.style.display = 'none';
      const tabNavigation = document.getElementById('tab-navigation');
      if (tabNavigation) tabNavigation.style.display = 'none';
      const statsView = document.getElementById('stats-view');
      if (statsView) statsView.style.display = 'none';
      document.getElementById('recos-view').style.display = 'none';
      toggleFiltersState(false);
      currentAppView = 'wizard-1';
    }
    updateForwardAndBackButtons();
    return;
  }
  
  // Enable filters since we have results
  toggleFiltersState(true);
  
  syncFreeShippingSortOption();

  // Extract filters
  const minMatches = parseInt(filterMinMatches.value, 10);
  const countryFilter = filterCountry.value;
  const minRating = parseFloat(filterRating.value);
  const sortCriteria = sortBy.value;
  const searchQuery = filterSearchRelease ? filterSearchRelease.value.trim().toLowerCase() : '';
  const minCondVal = filterMinCondition ? filterMinCondition.value : 'any';
  const minCondRank = minCondVal === 'any' ? 0 : getConditionRank(minCondVal);
  
  // Priority items filtering setup
  const priorityIds = state.wants.filter(w => w.isPriority).map(w => w.id);
  const priorityFilterActive = filterPriorityOnly.checked && priorityIds.length > 0;
  
  // Filter + sort (lógica en FilterEngine, etapa 3.1)
  const resultsBuyerCountry = resolveBuyerCountry();
  const filters = {
    minMatches,
    minRating,
    country: countryFilter,
    minCondRank,
    priorityOnly: priorityFilterActive,
    priorityIds,
    searchQuery,
    wants: state.wants,
    hasShipping: Boolean(filterHasShipping && filterHasShipping.checked),
    freeShippingOnly: Boolean(filterFreeShipping && filterFreeShipping.checked),
    countryConfig: COUNTRY_CONFIG,
    buyerCountry: resultsBuyerCountry,
    aspCacheResolver: getCachedAspBanner,
    shippingStateOf: (seller) => shippingPolicyState(resolveSellerShippingPolicy(seller, resultsBuyerCountry), resultsBuyerCountry)
  };
  // Tiendas que tienen lo buscado pero quedan afuera solo por "Lote" (aviso arriba del listado).
  const hiddenByLot = searchQuery && minMatches > 1
    ? FilterEngine.applyFilters(state.groupedSellers, { ...filters, minMatches: 1 }).filter(s => s.displayListings.length < minMatches).length : 0;
  // Las que quedan afuera solo porque no se sabe su calificación (otro aviso).
  const hiddenByRating = minRating > 0 ? FilterEngine.applyFilters(
    state.groupedSellers.filter(s => FilterEngine.knownRating(s.rating) === null), { ...filters, minRating: 0 }).length : 0;
  let filtered = FilterEngine.applyFilters(state.groupedSellers, { ...filters, ...sellerPricing() });
  filtered = FilterEngine.sortSellers(filtered, sortCriteria, CURRENCY_MAP);
  state.visibleSellers = filtered;
  renderLotNotice(hiddenByLot, minMatches);
  renderRatingNotice(hiddenByRating);
  renderReadingSummary();
  
  // UI Display
  if (filtered.length === 0) {
    cancelSellerCardsJob();
    updateResultsTickers(filtered); // el encabezado seguía con las coincidencias de antes de filtrar
    showNoResultsView();
    document.getElementById('purchase-bar').hidden = true; // vuelve sola al haber resultados

    // Only verify ASP if free shipping filter is active
    if (typeof verifyDisplayedSellersAsp === 'function' && state && state.groupedSellers && filterFreeShipping && filterFreeShipping.checked) {
      verifyDisplayedSellersAsp(state.groupedSellers);
    }
    return;
  }
  
  renderSortTabs(filtered);

  // Render Smart Purchase recommendation card
  renderSmartPurchase(filtered);

  renderScanChanges();

  animateHeaderMetrics();
  
  showResultsView();

  rememberExpandedSellers(resultsGrid);

  // Tarjetas: las primeras al instante, el resto en tandas (ui/seller-card-renderer.js); cada tarjeta con su
  // propio manejo de errores y sus eventos enlazados.
  renderSellerCardsProgressively(resultsGrid, filtered, { searchQuery, priorityIds });

  updateResultsTickers(filtered);

  // Trigger background ASP banner verification for visible sellers that don't have it yet
  if (typeof verifyDisplayedSellersAsp === 'function') {
    const isFreeShipFilterActive = filterFreeShipping && filterFreeShipping.checked;
    const targetSellers = isFreeShipFilterActive ? (state.groupedSellers || filtered) : filtered;
    verifyDisplayedSellersAsp(targetSellers);
  }

  // Asynchronously resolve official Discogs shipping policies for rendered sellers
  if (typeof loadSellerShippingPolicies === 'function') {
    const currentBuyerCountry = resolveBuyerCountry();
    loadSellerShippingPolicies(filtered, currentBuyerCountry);
  }
}

// ==========================================
// DYNAMIC DISCOGS SHIPPING POLICIES UI
// ==========================================

// Shipping policy UI moved to js/ui/shipping-policy-renderer.js

// Build pagination number buttons for seller crate table
function buildSellerPageButtonsHtml(sellerName, currentPage, totalPages) {
  let pages = [];
  if (totalPages <= 5) {
    for (let i = 1; i <= totalPages; i++) pages.push(i);
  } else {
    if (currentPage <= 3) {
      pages = [1, 2, 3, 4, '...', totalPages];
    } else if (currentPage >= totalPages - 2) {
      pages = [1, '...', totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    } else {
      pages = [1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages];
    }
  }

  return pages.map(p => {
    if (p === '...') {
      return `<span class="w-5 text-center text-muted-graphite text-[10px] font-mono select-none">…</span>`;
    }
    const isActive = p === currentPage;
    return `<button type="button" class="btn-seller-page w-7 h-7 flex items-center justify-center border text-[10px] font-mono font-bold transition-colors cursor-pointer ${isActive ? 'bg-prada-red text-pure-white border-prada-red shadow-xs' : 'bg-pure-white text-pitch-black border-hairline-light hover:border-pitch-black'}" data-seller="${escapeHTML(sellerName)}" data-page="${p}">${p}</button>`;
  }).join('');
}

// Navigate to specific page inside a seller card
function goToSellerPage(sellerName, newPage, scroll = true) {
  const card = document.getElementById(`seller-card-${sellerName}`);
  if (!card) return;
  const paginationEl = card.querySelector(`.seller-pagination[data-seller="${CSS.escape(sellerName)}"]`);
  if (!paginationEl) return;

  const totalPages = parseInt(paginationEl.getAttribute('data-total-pages'), 10) || 1;
  const targetPage = Math.max(1, Math.min(newPage, totalPages));
  paginationEl.setAttribute('data-current-page', targetPage);

  // Update visible rows
  const allRows = card.querySelectorAll(`.seller-listing-row[data-seller="${CSS.escape(sellerName)}"]`);
  allRows.forEach(row => {
    const rowPage = parseInt(row.getAttribute('data-page'), 10);
    if (rowPage === targetPage) {
      row.style.display = '';
    } else {
      row.style.display = 'none';
    }
  });

  // Update range and current indicator text
  const totalListings = allRows.length;
  const startIdx = (targetPage - 1) * 10 + 1;
  const endIdx = Math.min(targetPage * 10, totalListings);

  const rangeEl = paginationEl.querySelector('.seller-page-range');
  if (rangeEl) rangeEl.textContent = `${startIdx}–${endIdx}`;

  const currentEl = paginationEl.querySelector('.seller-page-current');
  if (currentEl) currentEl.textContent = `${targetPage}`;

  // Update prev / next buttons
  const prevBtn = paginationEl.querySelector('.btn-seller-prev');
  if (prevBtn) prevBtn.disabled = targetPage <= 1;

  const nextBtn = paginationEl.querySelector('.btn-seller-next');
  if (nextBtn) nextBtn.disabled = targetPage >= totalPages;

  // Update page number buttons
  const btnGroup = paginationEl.querySelector('.seller-page-btn-group');
  if (btnGroup) {
    btnGroup.innerHTML = buildSellerPageButtonsHtml(sellerName, targetPage, totalPages);
  }

  if (!scroll) return;
  // Smooth scroll up to header strip if user scrolled down
  const headerStrip = document.getElementById(`header-strip-${sellerName}`);
  if (headerStrip) {
    const rect = headerStrip.getBoundingClientRect();
    if (rect.top < 70) {
      headerStrip.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }
}

// Function to expand a seller card and reveal its vinyl inventory
function expandSellerCard(sName) {
  // Desde la compra inteligente se puede pedir un vendedor que todavía no se dibujó.
  if (!document.getElementById(`seller-card-${sName}`)) flushSellerCards();
  if (typeof state !== 'undefined' && state) {
    if (!state.expandedSellers) state.expandedSellers = new Set();
    state.expandedSellers.add(sName);
  }
  const detailsDiv = document.getElementById(`details-${sName}`);
  const parentCard = document.getElementById(`seller-card-${sName}`);
  const stripIndicator = document.getElementById(`strip-indicator-${sName}`);
  const collapseBtn = document.querySelector(`.btn-collapse[data-seller="${CSS.escape(sName)}"]`);

  if (detailsDiv) {
    detailsDiv.style.display = 'flex';
  }
  if (parentCard) {
    // Borde y sombra de la tarjeta abierta: .seller-card.is-expanded (dashboard.css, Noir en theme-noir.css).
    parentCard.classList.add('is-expanded');
  }
  if (stripIndicator) stripIndicator.classList.remove('hidden');
  if (collapseBtn) {
    MotionPolish.swapIcon(collapseBtn.querySelector('.material-symbols-outlined'), 'expand_less');
  }
}

// Function to collapse a seller card
function collapseSellerCard(sName) {
  if (typeof state !== 'undefined' && state && state.expandedSellers) {
    state.expandedSellers.delete(sName);
  }
  const detailsDiv = document.getElementById(`details-${sName}`);
  const parentCard = document.getElementById(`seller-card-${sName}`);
  const stripIndicator = document.getElementById(`strip-indicator-${sName}`);
  const collapseBtn = document.querySelector(`.btn-collapse[data-seller="${CSS.escape(sName)}"]`);

  if (detailsDiv) {
    detailsDiv.style.display = 'none';
  }
  if (parentCard) {
    parentCard.classList.remove('is-expanded');
  }
  if (stripIndicator) stripIndicator.classList.add('hidden');
  if (collapseBtn) {
    MotionPolish.swapIcon(collapseBtn.querySelector('.material-symbols-outlined'), 'expand_more');
  }
}
window.expandSellerCard = expandSellerCard;
window.collapseSellerCard = collapseSellerCard;


// Wantlist Manager UI functions
function showWantlistManager(pushHistory = true) {
  navigateToView('wantlist', pushHistory);
  if (wantsSearchInput) wantsSearchInput.value = '';
  if (refreshWantsBtn) {
    refreshWantsBtn.style.display = 'flex';
    refreshWantsBtn.disabled = false;
  }
  renderWantsManagerList();
}

function renderWantsManagerList() {
  renderWantsListInManager();
}



// action: { label, run } agrega un botón (por ejemplo, "Deshacer"); al tocarlo el aviso se va.
function showToast(message, type = 'info', duration = 3500, action = null) {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  // Sin emojis: una marca cuadrada del color del tipo (controls.css), como el resto de la app.
  const toast = document.createElement('div');
  toast.className = `toast-item ${['info', 'success', 'warning', 'error'].includes(type) ? type : 'info'}`;
  toast.innerHTML = `
    <span class="toast-icon" aria-hidden="true"></span>
    <span>${escapeHTML(message)}</span>${action ? `
    <button type="button" class="toast-item__action">${escapeHTML(action.label)}</button>` : ''}
  `;

  container.appendChild(toast);
  ToastStack.layout(container);

  // Trigger smooth enter animation
  requestAnimationFrame(() => {
    toast.classList.add('show');
  });

  const leave = () => {
    toast.classList.remove('show');
    setTimeout(() => {
      toast.remove();
      ToastStack.layout(container);
    }, 300);
  };
  if (action) toast.querySelector('.toast-item__action').addEventListener('click', () => { leave(); action.run(); }, { once: true });
  ToastStack.countdown(toast, duration, leave);
}


// Wantlist availability & stats UI moved to js/ui/stats-renderer.js

function setGridDensity(density) {
  const wantsGrid = document.getElementById('wants-list-grid');
  const btnDensityCompact = document.getElementById('btn-density-compact');
  const btnDensityStandard = document.getElementById('btn-density-standard');
  if (!wantsGrid) return;
  localStorage.setItem('wants_grid_density', density);
  const activeClass = 'px-2.5 py-1 bg-pitch-black text-pure-white font-bold uppercase text-[10px] flex items-center gap-1 cursor-pointer transition-colors shadow-xs';
  const inactiveClass = 'px-2.5 py-1 bg-transparent text-muted-graphite hover:text-pitch-black font-semibold uppercase text-[10px] flex items-center gap-1 cursor-pointer transition-colors';

  if (density === 'standard') {
    wantsGrid.classList.remove('density-compact');
    wantsGrid.classList.add('density-standard');
    if (btnDensityStandard) btnDensityStandard.className = activeClass;
    if (btnDensityCompact) btnDensityCompact.className = inactiveClass;
  } else {
    wantsGrid.classList.remove('density-standard');
    wantsGrid.classList.add('density-compact');
    if (btnDensityCompact) btnDensityCompact.className = activeClass;
    if (btnDensityStandard) btnDensityStandard.className = inactiveClass;
  }
}
window.setGridDensity = setGridDensity;
window.renderResults = renderResults;
window.showToast = showToast;
window.showWantlistManager = showWantlistManager;



if (typeof module !== 'undefined' && module.exports) {
  module.exports = require('./ui/stats-renderer.js');
}
