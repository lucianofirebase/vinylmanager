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
    label.setAttribute('data-tooltip', 'No has marcado ningún disco como favorito (★)');
  } else {
    filterPriorityOnly.disabled = false;
    label.classList.remove('opacity-40', 'cursor-not-allowed');
    label.classList.add('cursor-pointer');
    filterPriorityOnly.classList.remove('cursor-not-allowed');
    label.setAttribute('data-tooltip', 'Mostrar únicamente tiendas con discos prioritarios ★');
    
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
    el.textContent = currentVal.toLocaleString();
    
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
  updatePriorityFilterUI();
  const wantsListGrid = document.getElementById('wants-list-grid');
  const paginationBar = document.getElementById('wants-pagination-bar') || wantsPaginationBar;
  if (!wantsListGrid) return;
  
  wantsListGrid.innerHTML = '';
  const searchVal = (wantsSearchInput ? wantsSearchInput.value : '').toLowerCase().trim();
  
  const filteredWants = state.wants.filter(w => {
    if (!searchVal) return true;
    return (w.title || '').toLowerCase().includes(searchVal) || (w.artist || '').toLowerCase().includes(searchVal);
  });

  if (filteredWants.length === 0) {
    wantsListGrid.innerHTML = `<p style="grid-column: 1/-1; text-align: center; color: var(--tertiary); padding: 30px;" class="text-body-md font-mono text-xs uppercase text-muted-graphite">No se encontraron vinilos en la búsqueda.</p>`;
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
    
    // Resolve clean title and artist for display
    let displayTitle = (item.title || '').trim();
    let displayArtist = (item.artist || '').trim();
    if ((!displayTitle || displayTitle === 'Título del Disco' || displayTitle === 'Unknown Title') && (displayArtist.includes(' - ') || displayArtist.includes(' – '))) {
      let clean = displayArtist.replace(/\s*\d+\s*(?:en venta|for sale)\s*(?:desde|from)\s*.*$/i, '').trim();
      const parts = clean.split(/\s+[-–—]\s+/);
      if (parts.length >= 2) {
        displayArtist = parts[0].trim();
        displayTitle = parts.slice(1).join(' - ').replace(/\s*\([^)]*\)\s*$/, '').trim();
      }
    } else if (!displayTitle || displayTitle === 'Título del Disco' || displayTitle === 'Unknown Title') {
      displayTitle = displayArtist || `Disco #${item.id || index}`;
      displayArtist = 'Desconocido';
    }
    displayArtist = displayArtist.replace(/\s*\d+\s*(?:en venta|for sale)\s*(?:desde|from)\s*.*$/i, '').trim();

    const isPurchased = typeof isReleasePurchased === 'function' && isReleasePurchased(item.id, displayTitle, displayArtist);

    card.className = `record-card record-card-animated bg-pure-white border border-hairline-dark p-2.5 flex flex-col items-center relative transition-all duration-200 hover:shadow-md cursor-pointer ${item.isPriority ? 'active-priority' : ''} ${isPurchased ? 'is-purchased-card' : ''}`;
    card.style.animationDelay = `${Math.min(index * 0.02, 0.5)}s`;
    card.dataset.title = displayTitle.toLowerCase();
    card.dataset.artist = displayArtist.toLowerCase();
    
    card.innerHTML = `
      <div class="record-hover-tooltip">
        <p class="font-bold mb-0.5 leading-snug">${escapeHTML(displayTitle)}</p>
        <p class="text-zinc-400 text-[10px] leading-tight">${escapeHTML(displayArtist)}</p>
      </div>
      <div class="record-card-top-actions absolute top-2 right-2 flex items-center gap-1 z-10">
        <button type="button" class="record-purchased-btn ${isPurchased ? 'active' : ''}" aria-label="Marcar como comprado" data-tooltip="${isPurchased ? 'En tu colección (Click para quitar)' : 'Marcar como ya comprado'}" data-tooltip-pos="top">
          <span class="material-symbols-outlined purchased-icon text-[15px]">${isPurchased ? 'check_circle' : 'shopping_bag'}</span>
        </button>
        <button type="button" class="record-star-btn ${item.isPriority ? 'active' : ''}" aria-label="Priorizar disco" data-tooltip="${item.isPriority ? 'Quitar de prioritarios' : 'Destacar disco favorito'}" data-tooltip-pos="top">
          <span class="material-symbols-outlined star-icon" style="font-variation-settings: 'FILL' ${item.isPriority ? 1 : 0};">star</span>
        </button>
      </div>
      <input type="checkbox" id="${starId}" class="star-checkbox sr-only" ${isChecked}>
      <div class="record-cover-wrapper w-full aspect-square bg-surface-low mb-2 overflow-hidden border border-hairline-light flex items-center justify-center relative shadow-xs">
        ${item.image ? `<img src="${upgradeDiscogsImageUrl(item.image)}" referrerpolicy="no-referrer" class="w-full h-full object-cover select-none transition-transform duration-300 hover:scale-105" alt="${escapeHTML(displayTitle)}" loading="lazy">` : `<span class="material-symbols-outlined text-3xl text-muted-graphite">album</span>`}
        ${isPurchased ? `
          <div class="record-purchased-overlay-tag absolute bottom-1 left-1 bg-pitch-black/90 text-pure-white text-[9px] font-mono font-bold px-1.5 py-0.5 tracking-wider uppercase border border-white/20 flex items-center gap-1 shadow-sm">
            <span class="w-1.5 h-1.5 bg-emerald-400"></span> COMPRADO
          </div>
        ` : ''}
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
    const purchasedBtn = card.querySelector('.record-purchased-btn');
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

    // Handle toggle purchased status
    if (purchasedBtn) {
      purchasedBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        const currentlyPurchased = isReleasePurchased(item.id, displayTitle, displayArtist);
        if (currentlyPurchased) {
          unmarkPurchased(item.id || displayTitle);
          if (typeof showToast === 'function') {
            showToast(`Disco removido de 'Comprados': ${displayTitle}`, 'info');
          }
        } else {
          markAsPurchased({
            id: item.id,
            title: displayTitle,
            artist: displayArtist,
            year: item.year || '',
            image: item.image || '',
            format: 'Vinyl'
          });
          if (typeof showToast === 'function') {
            showToast(`✓ ¡Añadido a 'Discos Comprados'!: ${displayTitle}`, 'success');
          }
        }
        renderWantsListInManager();
        if (typeof renderCollectionView === 'function' && document.getElementById('collection-view')?.style.display !== 'none') {
          renderCollectionView();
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
        starBtn.setAttribute('data-tooltip', item.isPriority ? 'Quitar de prioritarios' : 'Destacar disco favorito');
        starBtn.title = item.isPriority ? 'Quitar prioridad' : 'Marcar como prioritario';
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
      if (e.target.closest('.record-star-btn') || e.target.closest('.record-purchased-btn')) return;
      toggleStar(e);
    });

    wantsListGrid.appendChild(card);
  });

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
          data-tooltip="Página actual (${p})" data-tooltip-pos="top">
          <span class="absolute top-0 left-0 right-0 h-0.5 bg-prada-red"></span>
          ${p}
        </button>
      `;
    }
    return `
      <button type="button" class="wants-page-btn w-8 h-8 flex items-center justify-center bg-pure-white hover:bg-surface-low text-pitch-black font-mono font-semibold text-xs border border-hairline-dark hover:border-pitch-black transition-colors cursor-pointer" data-page="${p}" title="Ir a la página ${p}"
        data-tooltip="Ir a la página ${p}" data-tooltip-pos="top">
        ${p}
      </button>
    `;
  }).join('');

  const sizes = [24, 48, 96, 'all'];
  const sizeChipsHtml = sizes.map(s => {
    const label = s === 'all' ? 'TODOS' : s;
    const isSelected = wantsPageSize === s || (s === 'all' && wantsPageSize === 'all');
    if (isSelected) {
      return `<span class="bg-pitch-black text-pure-white font-mono font-bold text-[10px] px-2.5 py-1 uppercase tracking-wider select-none" data-tooltip="Mostrando actualmente ${s === 'all' ? 'todos los' : s} discos por página" data-tooltip-pos="top">${label}</span>`;
    }
    return `<button type="button" class="wants-size-btn bg-pure-white hover:bg-surface-low text-pitch-black font-mono text-[10px] font-semibold px-2.5 py-1 uppercase tracking-wider border-l border-hairline-dark transition-colors cursor-pointer" data-size="${s}"
      data-tooltip="Mostrar ${s === 'all' ? 'todos los' : s} discos por página" data-tooltip-pos="top">${label}</button>`;
  }).join('');

  container.innerHTML = `
    <div class="flex flex-col md:flex-row items-center justify-between gap-4 p-4 bg-pure-white border border-hairline-dark font-mono shadow-xs">
      <!-- Left: Item Count & Range Info -->
      <div class="flex items-center gap-2 text-xs text-muted-graphite tracking-wide">
        <span class="inline-block w-2 h-2 bg-prada-red shrink-0 shadow-xs"></span>
        <span>MOSTRANDO <strong class="text-pitch-black font-bold font-mono">${totalItems === 0 ? 0 : startIndex + 1} - ${endIndex}</strong> DE <strong class="text-pitch-black font-bold font-mono">${totalItems}</strong> DISCOS</span>
        <span class="text-neutral-400">|</span>
        <span>PÁGINA <strong class="text-pitch-black font-bold font-mono">${wantsCurrentPage}</strong> DE <strong class="text-pitch-black font-bold font-mono">${totalPages}</strong></span>
      </div>

      <!-- Center: Navigation Buttons (Previous, Chips, Next) -->
      <div class="flex items-center gap-1.5 flex-wrap justify-center">
        <!-- First Page -->
        <button type="button" class="wants-page-btn px-2 h-8 border border-hairline-dark bg-pure-white hover:bg-surface-low text-pitch-black text-xs font-mono font-bold uppercase transition-colors hover:border-pitch-black disabled:opacity-25 disabled:pointer-events-none cursor-pointer flex items-center justify-center" data-page="1" ${wantsCurrentPage === 1 ? 'disabled' : ''} title="Primera página"
          data-tooltip="Ir a la primera página" data-tooltip-pos="top">
          <span class="material-symbols-outlined text-[16px] leading-none">first_page</span>
        </button>

        <!-- Previous -->
        <button type="button" class="wants-page-btn px-2.5 h-8 border border-hairline-dark bg-pure-white hover:bg-surface-low text-pitch-black text-xs font-mono font-bold uppercase transition-colors hover:border-pitch-black disabled:opacity-25 disabled:pointer-events-none cursor-pointer flex items-center gap-1" data-page="${wantsCurrentPage - 1}" ${wantsCurrentPage === 1 ? 'disabled' : ''} title="Página anterior"
          data-tooltip="Página anterior" data-tooltip-pos="top">
          <span class="material-symbols-outlined text-[15px] leading-none">chevron_left</span>
          <span class="hidden sm:inline text-[10px] tracking-wider">ANT</span>
        </button>

        <!-- Page Chips -->
        ${chipsHtml}

        <!-- Next -->
        <button type="button" class="wants-page-btn px-2.5 h-8 border border-hairline-dark bg-pure-white hover:bg-surface-low text-pitch-black text-xs font-mono font-bold uppercase transition-colors hover:border-pitch-black disabled:opacity-25 disabled:pointer-events-none cursor-pointer flex items-center gap-1" data-page="${wantsCurrentPage + 1}" ${wantsCurrentPage === totalPages ? 'disabled' : ''} title="Página siguiente"
          data-tooltip="Página siguiente" data-tooltip-pos="top">
          <span class="hidden sm:inline text-[10px] tracking-wider">SIG</span>
          <span class="material-symbols-outlined text-[15px] leading-none">chevron_right</span>
        </button>

        <!-- Last Page -->
        <button type="button" class="wants-page-btn px-2 h-8 border border-hairline-dark bg-pure-white hover:bg-surface-low text-pitch-black text-xs font-mono font-bold uppercase transition-colors hover:border-pitch-black disabled:opacity-25 disabled:pointer-events-none cursor-pointer flex items-center justify-center" data-page="${totalPages}" ${wantsCurrentPage === totalPages ? 'disabled' : ''} title="Última página (${totalPages})"
          data-tooltip="Ir a la última página (${totalPages})" data-tooltip-pos="top">
          <span class="material-symbols-outlined text-[16px] leading-none">last_page</span>
        </button>
      </div>

      <!-- Right: Page Size Selector -->
      <div class="flex items-center gap-2 text-xs">
        <span class="text-muted-graphite uppercase text-[10px] tracking-wider font-mono hidden md:inline">VER:</span>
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
    let clean = c;
    const lower = c.toLowerCase();
    
    if (typeof COUNTRY_CONFIG !== 'undefined') {
      for (const countryKey in COUNTRY_CONFIG) {
        if (countryKey === 'Other') continue;
        const cfg = COUNTRY_CONFIG[countryKey];
        if (lower.includes(countryKey.toLowerCase())) {
          clean = countryKey;
          break;
        }
        if (Array.isArray(cfg.aliases)) {
          const matched = cfg.aliases.some(a => {
            if (a.length === 2) {
              return new RegExp(`(^|[^a-z])${a}([^a-z]|$)`, 'i').test(lower);
            }
            return lower.includes(a);
          });
          if (matched) {
            clean = countryKey;
            break;
          }
        }
      }
    }
    
    const key = clean.toLowerCase();
    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, clean);
    }
  });

  // Sort alphabetically
  const sortedCountries = Array.from(uniqueMap.values()).sort((a, b) => a.localeCompare(b));

  // Build options HTML
  let optionsHtml = `<option value="all">Cualquier país</option>`;
  optionsHtml += `<option value="Europe">Europa (Región)</option>`;

  sortedCountries.forEach(countryName => {
    optionsHtml += `<option value="${escapeHTML(countryName)}">${escapeHTML(countryName)}</option>`;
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
  if (!query || !text) return escapeHTML(text || '');
  const cleanQ = query.trim();
  if (!cleanQ) return escapeHTML(text || '');
  const escaped = escapeHTML(text);
  const regex = new RegExp(`(${cleanQ.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
  return escaped.replace(regex, '<mark class="highlight-matched-text">$1</mark>');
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
      const rA = typeof getConditionRank === 'function' ? getConditionRank(a.mediaCondition) : 0;
      const rB = typeof getConditionRank === 'function' ? getConditionRank(b.mediaCondition) : 0;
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
  activeListings.forEach((list, rowIdx) => {
    const pageNumber = Math.floor(rowIdx / 10) + 1;
    const isHiddenStyle = pageNumber > 1 ? 'display: none;' : '';
    const wantInfo = (state.wants || []).find(w => String(w.id) === String(list.releaseId)) || { title: 'Unknown Title', artist: 'Unknown Artist' };
    const isPriority = priorityIds.some(pid => String(pid) === String(list.releaseId));
    const starHtml = isPriority ? `<span class="text-prada-red mr-1" title="Disco prioritario">★</span>` : '';
    const coverRaw = wantInfo.image || wantInfo.cover || wantInfo.thumb || wantInfo.coverImage || wantInfo.cover_image || list.image || '';
    const coverThumb = typeof upgradeDiscogsImageUrl === 'function' ? upgradeDiscogsImageUrl(coverRaw) : coverRaw;
    const imgHtml = coverThumb
      ? `<img alt="${escapeHTML(wantInfo.title || 'Vinyl')}" referrerpolicy="no-referrer" class="w-full h-full object-cover select-none group-hover/img:scale-110 transition-transform duration-300" src="${escapeHTML(coverThumb)}" loading="lazy"/>
         <div class="w-full h-full hidden items-center justify-center bg-stone-100 text-stone-400"><span class="material-symbols-outlined text-sm">album</span></div>`
      : `<div class="w-full h-full flex items-center justify-center bg-stone-100 text-stone-400"><span class="material-symbols-outlined text-sm">album</span></div>`;

    const artistLabel = wantInfo.artist || list.releaseArtist || list.artist || 'Unknown Artist';
    const titleLabel = wantInfo.title || list.releaseTitle || list.title || 'Unknown Title';
    const labelText = [wantInfo.label || list.label || '', wantInfo.catno || list.catno || '', wantInfo.year || list.year || ''].filter(Boolean).join(' • ');

    const combinedText = `${artistLabel} — ${titleLabel}`.toLowerCase();
    const isSearchHit = Boolean(searchQuery && (
      combinedText.includes(searchQuery) ||
      (wantInfo.title && wantInfo.title.toLowerCase().includes(searchQuery)) ||
      (wantInfo.artist && wantInfo.artist.toLowerCase().includes(searchQuery)) ||
      (list.title && list.title.toLowerCase().includes(searchQuery)) ||
      (wantInfo.label && wantInfo.label.toLowerCase().includes(searchQuery)) ||
      (wantInfo.catno && wantInfo.catno.toLowerCase().includes(searchQuery))
    ));

    const rowHighlightClass = isSearchHit ? 'is-search-hit' : '';
    const titleHighlightClass = isSearchHit ? 'highlight-marker-title' : '';
    const priceHighlightHtml = isSearchHit
      ? `<span class="highlight-marker-price text-sm tracking-tight">${formatPrice(list.priceVal, list.currency)}</span>`
      : `<span class="font-bold text-sm text-pitch-black tracking-tight">${formatPrice(list.priceVal, list.currency)}</span>`;

    const formattedTitle = isSearchHit
      ? highlightQueryText(`${artistLabel} — ${titleLabel}`, searchQuery)
      : escapeHTML(`${artistLabel} — ${titleLabel}`);

    listingsHtml += `
      <div class="seller-listing-row ${rowHighlightClass} grid grid-cols-12 gap-4 items-center px-4 py-3.5 border border-hairline-light hover:border-prada-blue bg-ivory-warm/40 transition-colors cursor-pointer" data-seller="${escapeHTML(seller.name)}" data-page="${pageNumber}" style="${isHiddenStyle}">
        <div class="col-span-4 flex items-center gap-3">
          <input checked="" class="h-4 w-4 border-hairline-dark text-prada-red shrink-0 focus:ring-0 cursor-pointer" type="checkbox"
            data-tooltip="Incluir o excluir este disco del cálculo de subtotal y envío" data-tooltip-pos="top"/>
          <div class="w-12 h-12 bg-bone border border-hairline-light shrink-0 overflow-hidden relative group/img cursor-pointer"
            data-action="inspect" data-seller="${escapeHTML(seller.name)}" data-release-id="${list.releaseId}" data-listing-id="${list.listingId || ''}"
            data-tooltip="Click para ver estado, comentarios y escuchar audio" data-tooltip-pos="top">
            ${imgHtml}
          </div>
          <div class="flex flex-col min-w-0 font-mono">
            <span class="font-sans font-bold text-xs sm:text-sm tracking-tight text-pitch-black uppercase truncate hover:text-prada-red transition-colors cursor-pointer ${titleHighlightClass}"
              data-action="inspect" data-seller="${escapeHTML(seller.name)}" data-release-id="${list.releaseId}" data-listing-id="${list.listingId || ''}"
              data-tooltip="Click para ver estado, comentarios y escuchar audio" data-tooltip-pos="top">
              ${starHtml}${formattedTitle}
            </span>
            <span class="text-[10px] text-muted-graphite uppercase truncate mt-0.5">${escapeHTML(labelText || 'DISCOGS MARKETPLACE ITEM')}</span>
          </div>
        </div>
        <div class="col-span-2 flex justify-center items-center gap-1.5 font-mono text-[10px]">
          ${renderGoldmineTag(list.mediaCondition, false)}
          ${renderGoldmineTag(list.sleeveCondition || 'Generic', true)}
        </div>
        <div class="col-span-2 text-right font-mono">
          ${priceHighlightHtml}
        </div>
        <div class="col-span-2 text-right font-mono text-[11px]">
          ${knownListingShipping(list) !== null
            ? `<span class="text-muted-graphite line-through text-[10px] block" data-tooltip="Envío que informa Discogs si comprás solo este disco" data-tooltip-pos="top">${formatPrice(knownListingShipping(list), list.currency)}</span>`
            : `<span class="text-muted-graphite line-through text-[10px] block" data-tooltip="Discogs no informa el envío de este disco: es una estimación de la app si lo comprás solo" data-tooltip-pos="top">≈ ${formatPrice(calculateSellerShipping(seller, [list]), seller.currency)}</span>`}
          <span class="font-bold text-prada-emerald block" data-tooltip="Costo prorrateado de envío por disco comprando este lote agrupado" data-tooltip-pos="top">LOTE: ${formatPrice(bundleItemShipping, seller.currency)}</span>
        </div>
        <div class="col-span-2 flex justify-center gap-1">
          <button type="button" class="preview-btn" data-preview-release="${escapeHTML(String(list.releaseId))}" data-preview-title="${escapeHTML(titleLabel)}" data-preview-artist="${escapeHTML(artistLabel)}" data-preview-cover="${escapeHTML(coverThumb || '')}"
            aria-label="Escuchar ${escapeHTML(titleLabel)}" data-tooltip="Escuchar los temas de este disco" data-tooltip-pos="left">
            <span class="material-symbols-outlined">play_arrow</span>
          </button>
          ${renderRescanReleaseButton(list.releaseId)}
          <a href="${list.listingUrl || (list.listingId ? 'https://www.discogs.com/sell/item/' + list.listingId : 'https://www.discogs.com/release/' + list.releaseId)}" target="_blank" class="w-7 h-7 border border-hairline-light hover:border-prada-blue hover:text-prada-blue flex items-center justify-center text-pitch-black transition-colors" title="Ver Oferta"
            data-tooltip="Abrir esta oferta específica del vendedor en Discogs" data-tooltip-pos="left">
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
  
  const seller = (state.groupedSellers || []).find(s => s.name === sellerName);
  if (!seller) return;
  
  const rawListings = [...(seller.displayListings || seller.listings || [])];
  const sortedListings = sortSellerListings(rawListings, col, newDir);
  seller.displayListings = sortedListings;
  
  const rowsContainer = document.getElementById(`rows-${sellerName}`);
  if (rowsContainer) {
    const priorityIds = (state.wants || []).filter(w => w.isPriority).map(w => w.id);
    const searchQuery = filterSearchRelease ? filterSearchRelease.value.trim().toLowerCase() : '';
    const activeShipping = calculateSellerShipping(seller, sortedListings);
    const bundleItemShipping = activeShipping / Math.max(sortedListings.length, 1);
    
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
  if (currentActiveTab === 'stats') {
    calculateAndRenderStats();
  }
}

// Indicadores superiores (ticker) y animación de entrada de la grilla.
function updateResultsTickers(filtered) {
  const tickerWants = document.getElementById('ticker-wants-count');
  if (tickerWants) tickerWants.textContent = `${state.wants.length} DISCOS`;
  const tickerSellers = document.getElementById('ticker-sellers-count');
  if (tickerSellers) tickerSellers.textContent = `${filtered.length}`;
  const tickerMatches = document.getElementById('ticker-matches-count');
  const totalOffersCount = filtered.reduce((s, sel) => s + (sel.listings?.length || 0), 0);
  if (tickerMatches) tickerMatches.textContent = `${totalOffersCount.toLocaleString()}`;
  const selectionSummary = document.getElementById('selection-sellers-summary');
  if (selectionSummary) selectionSummary.textContent = `// ${filtered.length} TIENDAS EVALUADAS CON ALGORITMO LOGÍSTICO`;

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
function bindResultsGridEvents() {
  // Attach expand / collapse event listeners to cards with Prada styling
  document.querySelectorAll('.btn-collapse').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const sName = e.currentTarget.getAttribute('data-seller');
      const detailsDiv = document.getElementById(`details-${sName}`);
      const isExpanded = detailsDiv && detailsDiv.style.display !== 'none';
      if (isExpanded) {
        collapseSellerCard(sName);
      } else {
        expandSellerCard(sName);
      }
    });
  });

  // Attach pagination event listeners inside seller cards
  document.querySelectorAll('.seller-pagination').forEach(paginationEl => {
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

  // Restore pagination pages for any re-rendered seller cards that were on page > 1
  if (state.sellerCurrentPages) {
    state.sellerCurrentPages.forEach((page, sName) => {
      if (page > 1) {
        goToSellerPage(sName, page);
      }
    });
  }

  // Attach in-card column sort event listeners
  document.querySelectorAll('.btn-sort-col').forEach(btn => {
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
  document.querySelectorAll('.seller-listing-row').forEach(row => {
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
  const resultsBuyerCountry = (buyerCountry ? buyerCountry.value : (state && state.buyerCountry ? state.buyerCountry : 'Uruguay')) || 'Uruguay';
  let filtered = FilterEngine.applyFilters(state.groupedSellers, {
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
    aspCacheResolver: getCachedAspBanner
  });
  filtered = FilterEngine.sortSellers(filtered, sortCriteria, CURRENCY_MAP);
  state.visibleSellers = filtered;
  
  // UI Display
  if (filtered.length === 0) {
    showNoResultsView();

    // Only verify ASP if free shipping filter is active
    if (typeof verifyDisplayedSellersAsp === 'function' && state && state.groupedSellers && filterFreeShipping && filterFreeShipping.checked) {
      verifyDisplayedSellersAsp(state.groupedSellers);
    }
    return;
  }
  
  // Render Smart Purchase recommendation card
  renderSmartPurchase(filtered);

  animateHeaderMetrics();
  
  showResultsView();

  rememberExpandedSellers(resultsGrid);

  resultsGrid.innerHTML = '';
  
  // Render cards with isolated Error Boundary per seller
  filtered.forEach((seller, idx) => {
    try {
      if (!seller || !seller.name) return;
      resultsGrid.appendChild(createSellerCard(seller, idx, { searchQuery, priorityIds }));
    } catch (cardErr) {
      console.error('Error rendering seller card for:', seller?.name, cardErr);
    }
  });

  updateResultsTickers(filtered);

  bindResultsGridEvents();

  // Trigger background ASP banner verification for visible sellers that don't have it yet
  if (typeof verifyDisplayedSellersAsp === 'function') {
    const isFreeShipFilterActive = filterFreeShipping && filterFreeShipping.checked;
    const targetSellers = isFreeShipFilterActive ? (state.groupedSellers || filtered) : filtered;
    verifyDisplayedSellersAsp(targetSellers);
  }

  // Asynchronously resolve official Discogs shipping policies for rendered sellers
  if (typeof loadSellerShippingPolicies === 'function') {
    const currentBuyerCountry = (buyerCountry ? buyerCountry.value : (typeof state !== 'undefined' && state?.buyerCountry ? state.buyerCountry : 'Uruguay')) || 'Uruguay';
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
function goToSellerPage(sellerName, newPage) {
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
  if (typeof state !== 'undefined' && state) {
    if (!state.expandedSellers) state.expandedSellers = new Set();
    state.expandedSellers.add(sName);
  }
  const detailsDiv = document.getElementById(`details-${sName}`);
  const parentCard = document.getElementById(`seller-card-${sName}`);
  const stripIndicator = document.getElementById(`strip-indicator-${sName}`);
  const headerStrip = document.getElementById(`header-strip-${sName}`);
  const collapseBtn = document.querySelector(`.btn-collapse[data-seller="${CSS.escape(sName)}"]`);

  if (detailsDiv) {
    detailsDiv.style.display = 'flex';
  }
  if (parentCard) {
    parentCard.classList.add('is-expanded');
    parentCard.style.borderColor = '#E02B20';
    parentCard.style.boxShadow = '0 6px 20px rgba(224, 43, 32, 0.2)';
    setTimeout(() => {
      if (parentCard.classList.contains('is-expanded')) {
        parentCard.style.boxShadow = '0 4px 14px rgba(224, 43, 32, 0.1)';
      }
    }, 2000);
  }
  if (stripIndicator) stripIndicator.classList.remove('hidden');
  if (headerStrip) headerStrip.style.backgroundColor = '#FDF2F1';
  if (collapseBtn) {
    collapseBtn.innerHTML = '<span class="material-symbols-outlined text-[16px] pointer-events-none">expand_less</span>';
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
  const headerStrip = document.getElementById(`header-strip-${sName}`);
  const collapseBtn = document.querySelector(`.btn-collapse[data-seller="${CSS.escape(sName)}"]`);

  if (detailsDiv) {
    detailsDiv.style.display = 'none';
  }
  if (parentCard) {
    parentCard.classList.remove('is-expanded');
    parentCard.style.borderColor = '#E5E3DC';
    parentCard.style.boxShadow = '';
  }
  if (stripIndicator) stripIndicator.classList.add('hidden');
  if (headerStrip) headerStrip.style.backgroundColor = '#FFFFFF';
  if (collapseBtn) {
    collapseBtn.innerHTML = '<span class="material-symbols-outlined text-[16px] pointer-events-none">expand_more</span>';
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



function showToast(message, type = 'info', duration = 3500) {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const icons = {
    info: 'ℹ️',
    success: '✨',
    warning: '⚠️',
    error: '❌'
  };

  const toast = document.createElement('div');
  toast.className = `toast-item ${type}`;
  toast.innerHTML = `
    <span class="toast-icon">${icons[type] || 'ℹ️'}</span>
    <span>${escapeHTML(message)}</span>
  `;

  container.appendChild(toast);

  // Trigger smooth enter animation
  requestAnimationFrame(() => {
    toast.classList.add('show');
  });

  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, 300);
  }, duration);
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

// Collection view UI moved to js/ui/collection-renderer.js


if (typeof module !== 'undefined' && module.exports) {
  module.exports = require('./ui/stats-renderer.js');
}
