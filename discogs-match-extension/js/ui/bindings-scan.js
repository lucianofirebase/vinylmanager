/**
 * Vinyl Stock Manager • ui/bindings-scan.js
 * Bindings de escaneo y filtros: controles, gestor de la lista de deseos, caché y filtros.
 * Extraído del DOMContentLoaded de app.js en la etapa 3.4, sin cambios de comportamiento
 * (inventario de listeners en test/characterization/__snapshots__/appBindings.json).
 * app.js llama a estas funciones al cargar, en el orden original.
 */

// Cargar wantlist, cancelar escaneo, usuario manual y limpiar caché.
function bindMainControls() {
  // Controls
  loadWantsBtn.addEventListener('click', loadWantlist);
  const mobileLoadWantsBtn = document.getElementById('mobile-load-wants-btn');
  if (mobileLoadWantsBtn) mobileLoadWantsBtn.addEventListener('click', loadWantlist);
  // Mobile user badge opens the account dropdown
  const mobileUserBadge = document.getElementById('mobile-user-badge');
  if (mobileUserBadge && userCard) {
    mobileUserBadge.addEventListener('click', () => userCard.click());
  }
  if (refreshWantsBtn) {
    refreshWantsBtn.style.display = 'flex';
    refreshWantsBtn.disabled = false;
    refreshWantsBtn.addEventListener('click', refreshWantlistIncremental);
  }
  // startScanBtn and mobileStartScanBtn listeners are wired below to openScanCacheModal
  mirrorDisabledState(loadWantsBtn, mobileLoadWantsBtn);
  mirrorDisabledState(startScanBtn, document.getElementById('mobile-start-scan-btn'));
  cancelScanBtn.addEventListener('click', cancelScan);
  clearCacheBtn.addEventListener('click', clearScanCache);
}

// Orden de la lista de deseos (por fecha en que se agregó cada disco). Se recuerda entre visitas.
function bindWantsSort() {
  const select = document.getElementById('wants-sort');
  if (!select) return;
  const saved = localStorage.getItem('wants_sort');
  if (saved && [...select.options].some(o => o.value === saved)) select.value = saved;
  select.addEventListener('change', () => {
    localStorage.setItem('wants_sort', select.value);
    const byDate = select.value !== 'discogs';
    if (byDate && (state.wants || []).length > 0 && !state.wants.some(w => w.dateAdded)) {
      showToast(t('wants.sortNeedsDates'), 'info', 6000);
    }
    renderWantsListInManager(true);
  });
}

// La barra de acciones del celular repite "Actualizar" y "Analizar" del header: mientras el escaneo los
// deshabilita (scanner.js), los de abajo también (antes se podían tocar en pleno escaneo).
function mirrorDisabledState(source, target) {
  if (!source || !target || typeof MutationObserver === 'undefined') return;
  const sync = () => { target.disabled = source.disabled; };
  sync();
  new MutationObserver(sync).observe(source, { attributes: true, attributeFilter: ['disabled'] });
}

// Gestor de la lista de deseos, modal de caché, botones de escanear y aviso flotante.
function bindWantlistManagerAndScan() {
  // Wantlist Manager controls
  const managerStartScanTopBtn = document.getElementById('manager-start-scan-top-btn');
  const managerUseCacheCheckbox = document.getElementById('manager-use-cache-checkbox');
  const bottomUseCacheCheckbox = document.getElementById('bottom-use-cache-checkbox');
  const btnDensityCompact = document.getElementById('btn-density-compact');
  const btnDensityStandard = document.getElementById('btn-density-standard');
  const wantsGrid = document.getElementById('wants-list-grid');

  // Synchronize all Cache Checkboxes and remember user's choice in localStorage
  const savedCachePref = localStorage.getItem('use_scan_cache');
  const initialCacheVal = savedCachePref === null ? true : savedCachePref === 'true';
  syncCacheState(initialCacheVal);

  if (useCacheCheckbox) useCacheCheckbox.addEventListener('change', () => syncCacheState(useCacheCheckbox.checked));
  if (managerUseCacheCheckbox) managerUseCacheCheckbox.addEventListener('change', () => syncCacheState(managerUseCacheCheckbox.checked));
  if (bottomUseCacheCheckbox) bottomUseCacheCheckbox.addEventListener('change', () => syncCacheState(bottomUseCacheCheckbox.checked));

  // Scan Mode / Cache Choice Dialog Handler
  const scanCacheModal = document.getElementById('scan-cache-modal');
  const btnScanWithCache = document.getElementById('btn-scan-with-cache');
  const btnScanLiveDirect = document.getElementById('btn-scan-live-direct');
  const btnCloseScanCacheModal = document.getElementById('btn-close-scan-cache-modal');
  const btnCancelScanCacheModal = document.getElementById('btn-cancel-scan-cache-modal');
  const scanRememberCacheChoice = document.getElementById('scan-remember-cache-choice');

  // Note: openScanCacheModal and closeScanCacheModal are globally managed in modals.js
  if (btnCloseScanCacheModal) btnCloseScanCacheModal.addEventListener('click', closeScanCacheModal);
  if (btnCancelScanCacheModal) btnCancelScanCacheModal.addEventListener('click', closeScanCacheModal);

  if (btnScanWithCache) {
    btnScanWithCache.addEventListener('click', () => {
      if (scanRememberCacheChoice && scanRememberCacheChoice.checked) {
        localStorage.setItem('remember_scan_cache_choice', 'true');
      }
      syncCacheState(true);
      closeScanCacheModal();
      startMarketplaceScan();
    });
  }

  if (btnScanLiveDirect) {
    btnScanLiveDirect.addEventListener('click', () => {
      if (scanRememberCacheChoice && scanRememberCacheChoice.checked) {
        localStorage.setItem('remember_scan_cache_choice', 'true');
      }
      syncCacheState(false);
      closeScanCacheModal();
      startMarketplaceScan();
    });
  }

  // Grid Density Switcher (Compact vs Standard with mutually exclusive high-contrast colors)
  // Note: setGridDensity is globally managed in renderers.js

  // Delegated event listener to guarantee Wantlist Manager buttons always trigger modals and actions
  document.addEventListener('click', (e) => {
    const exportBtn = e.target.closest('#export-wants-manager-btn');
    if (exportBtn) {
      e.preventDefault();
      openExportSheetsModal();
      return;
    }
    const importBtn = e.target.closest('#import-local-sheet-manager-btn');
    if (importBtn) {
      e.preventDefault();
      openLocalSheetModal();
      return;
    }
    const scanTopBtn = e.target.closest('#manager-start-scan-top-btn');
    if (scanTopBtn) {
      e.preventDefault();
      openScanCacheModal(e);
      return;
    }
    const scanBottomBtn = e.target.closest('#manager-start-scan-btn');
    if (scanBottomBtn) {
      e.preventDefault();
      openScanCacheModal(e);
      return;
    }
  });

  if (btnDensityCompact) btnDensityCompact.addEventListener('click', () => setGridDensity('compact'));
  if (btnDensityStandard) btnDensityStandard.addEventListener('click', () => setGridDensity('standard'));
  setGridDensity(localStorage.getItem('wants_grid_density') || 'compact');

  bindWantsSort();

  if (wantsSearchInput) {
    const debouncedFilterWants = typeof debounce === 'function' ? debounce(filterWantsInManager, 180) : filterWantsInManager;
    wantsSearchInput.addEventListener('input', debouncedFilterWants);
    wantsSearchInput.addEventListener('keyup', (e) => {
      if (e.key === 'Escape') {
        wantsSearchInput.value = '';
        filterWantsInManager();
      } else if (e.key === 'Enter') {
        filterWantsInManager();
      }
    });
    wantsSearchInput.addEventListener('search', filterWantsInManager);
  }
  if (managerStartScanBtn) managerStartScanBtn.addEventListener('click', openScanCacheModal);
  if (managerStartScanTopBtn) managerStartScanTopBtn.addEventListener('click', openScanCacheModal);
  if (startScanBtn) startScanBtn.addEventListener('click', openScanCacheModal);
  const mobileStartScanBtn = document.getElementById('mobile-start-scan-btn');
  if (mobileStartScanBtn) mobileStartScanBtn.addEventListener('click', openScanCacheModal);
  // Oculta la línea "Análisis del …" del análisis restaurado (js/ui/restore-screen.js).
  function dismissCachedNotification() {
    hideRestoredScanStrip();
  }
  window.dismissCachedNotification = dismissCachedNotification;

  // Escaneo completo en vivo de toda la lista, sin preguntar (botón "Escanear de nuevo" de esa línea).
  function startFullLiveRescan() {
    dismissCachedNotification();
    showToast(t('rescan.liveToast'), 'action', 3000);
    syncCacheState(false);
    startMarketplaceScan();
  }
  const btnCachedNoticeRescan = document.getElementById('btn-cached-notice-rescan');
  if (btnCachedNoticeRescan) {
    btnCachedNoticeRescan.addEventListener('click', startFullLiveRescan);
  }

  // RE-ANALIZAR button in results ranking: directly starts fresh live scan without asking
  const btnRescanResults = document.getElementById('btn-rescan-results');
  if (btnRescanResults) {
    // RE-ANALIZAR: solo los discos de las tiendas que muestran los filtros actuales (state.visibleSellers).
    btnRescanResults.addEventListener('click', (e) => {
      e.preventDefault();
      const sellers = state.visibleSellers || [];
      runRescanFromButton(btnRescanResults, wantsOfSellers(sellers),
        (n) => t('rescan.resultsDone', { n, shops: sellers.length }),
        [document.getElementById('results-grid'), document.getElementById('smart-purchase-card')]);
    });
  }

  // Close button for top floating cache notification
  const btnCloseCachedNotice = document.getElementById('btn-close-cached-notice');
  if (btnCloseCachedNotice) {
    btnCloseCachedNotice.addEventListener('click', () => {
      dismissCachedNotification();
    });
  }
}

// Moneda, búsqueda y filtros de resultados (restaura los valores guardados antes de conectarlos).
function bindFilters() {
  // Filters
  const displayCurrencySelect = document.getElementById('display-currency');
  if (displayCurrencySelect) {
    const savedDisplayCurr = localStorage.getItem('display_currency') || 'UYU';
    displayCurrencySelect.value = savedDisplayCurr;
    if (typeof state !== 'undefined' && state) {
      state.displayCurrency = savedDisplayCurr;
    }
    if (typeof window !== 'undefined' && window.appStore && typeof window.appStore.setState === 'function') {
      window.appStore.setState({ displayCurrency: savedDisplayCurr });
    }
    displayCurrencySelect.addEventListener('change', () => {
      localStorage.setItem('display_currency', displayCurrencySelect.value);
      if (typeof state !== 'undefined' && state) {
        state.displayCurrency = displayCurrencySelect.value;
      }
      if (typeof window !== 'undefined' && window.appStore && typeof window.appStore.setState === 'function') {
        window.appStore.setState({ displayCurrency: displayCurrencySelect.value });
      }
      if (state.groupedSellers && state.groupedSellers.length > 0) {
        renderResults();
        if (typeof calculateAndRenderStats === 'function') calculateAndRenderStats();
      }
    });
  }

  if (filterSearchRelease) {
    const debouncedRenderResults = typeof debounce === 'function' ? debounce(renderResults, 180) : renderResults;
    filterSearchRelease.addEventListener('input', debouncedRenderResults);
    filterSearchRelease.addEventListener('keyup', (e) => {
      if (e.key === 'Escape') {
        filterSearchRelease.value = '';
        renderResults();
      } else if (e.key === 'Enter') {
        renderResults();
      }
    });
    filterSearchRelease.addEventListener('search', renderResults);
  }

  // Restore filter values from localStorage if set via Settings modal
  const savedMinMatches = localStorage.getItem('filter_min_matches');
  if (savedMinMatches && filterMinMatches) {
    filterMinMatches.value = savedMinMatches;
  }
  const savedMinCond = localStorage.getItem('filter_min_condition');
  if (savedMinCond && filterMinCondition) {
    filterMinCondition.value = savedMinCond;
  }
  const savedMinRating = localStorage.getItem('filter_min_rating');
  if (savedMinRating && filterRating) {
    filterRating.value = savedMinRating;
  }

  filterMinMatches.addEventListener('change', () => {
    localStorage.setItem('filter_min_matches', filterMinMatches.value);
    renderResults();
  });
  if (filterMinCondition) {
    filterMinCondition.addEventListener('change', () => {
      localStorage.setItem('filter_min_condition', filterMinCondition.value);
      renderResults();
    });
  }
  filterCountry.addEventListener('change', renderResults);
  filterRating.addEventListener('change', () => {
    localStorage.setItem('filter_min_rating', filterRating.value);
    renderResults();
  });
  sortBy.addEventListener('change', renderResults);
  filterPriorityOnly.addEventListener('change', () => {
    localStorage.setItem('filter_priority_only', filterPriorityOnly.checked ? 'true' : 'false');
    renderResults();
  });
  if (filterHasShipping) {
    filterHasShipping.addEventListener('change', renderResults);
  }
  if (filterFreeShipping) {
    filterFreeShipping.addEventListener('change', () => {
      console.log('🔍 [DEBUG CLICK] Checkbox "ENVÍO GRATIS / UMBRAL" cambió a:', filterFreeShipping.checked);
      renderResults();
      if (filterFreeShipping.checked && typeof verifyDisplayedSellersAsp === 'function' && state && state.groupedSellers) {
        console.log('🔍 [DEBUG CLICK] Disparando verificación activa para', state.groupedSellers.length, 'vendedores');
        verifyDisplayedSellersAsp(state.groupedSellers);
      }
    });
  }

  // Reset filters button listener
  const btnResetFilters = document.getElementById('btn-reset-filters');
  if (btnResetFilters) {
    btnResetFilters.addEventListener('click', () => {
      filterMinMatches.value = "1";
      if (filterMinCondition) filterMinCondition.value = "any";
      filterCountry.value = "all";
      filterRating.value = "0";
      filterPriorityOnly.checked = false;
      localStorage.setItem('filter_priority_only', 'false');
      if (filterFreeShipping) filterFreeShipping.checked = false;
      if (filterHasShipping) filterHasShipping.checked = false;
      if (filterSearchRelease) filterSearchRelease.value = "";
      if (typeof state !== 'undefined' && state) {
        if (state.expandedSellers) state.expandedSellers.clear();
        if (state.sellerCurrentPages) state.sellerCurrentPages.clear();
      }
      renderResults();
    });
  }
}

// El orden "Envío gratis desbloqueado" solo se ofrece con el filtro Envío gratis activo;
// si se apaga el filtro estando elegido, el orden vuelve al de siempre.
function syncFreeShippingSortOption() {
  const option = sortBy.querySelector('option[value="free-unlocked"]');
  if (!option) return;
  const enabled = Boolean(filterFreeShipping && filterFreeShipping.checked);
  option.hidden = !enabled;
  if (!enabled && sortBy.value === 'free-unlocked') sortBy.value = 'matches-desc';
}
