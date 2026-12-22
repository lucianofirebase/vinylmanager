/**
 * Vinyl Stock Manager • Modals & Personalization Module (js/modals.js)
 * Tabular export dialogs (CSV/TSV), user personalization settings, dropdown positioning
 */

// ==========================================
// UNIFIED SCREEN & NAVIGATION MANAGER
// ==========================================

function closeAllModals() {
  const modals = [
    document.getElementById('export-sheets-modal'),
    document.getElementById('local-sheet-modal'),
    document.getElementById('private-wantlist-modal'),
    document.getElementById('resume-modal'),
    document.getElementById('scan-cache-modal'),
    document.getElementById('settings-modal'),
    document.getElementById('quick-inspector-modal')
  ];
  let closedAny = false;
  modals.forEach(m => {
    if (m && (m.style.display === 'flex' || m.style.display === 'block')) {
      m.style.display = 'none';
      closedAny = true;
    }
  });

  // Stop YouTube iframe audio playback immediately on modal close
  const ytIframe = document.getElementById('inspector-youtube-iframe');
  if (ytIframe) ytIframe.src = '';

  return closedAny;
}

// ==========================================
// EXPORT FOR GOOGLE SHEETS / EXCEL FUNCTIONS
// ==========================================

function openExportSheetsModal() {
  const exportSheetsModal = document.getElementById('export-sheets-modal');
  if (!exportSheetsModal) return;
  
  const exportCountAll = document.getElementById('export-count-all');
  const exportCountPriority = document.getElementById('export-count-priority');
  const exportCountOffers = document.getElementById('export-count-offers');
  const radioExportOffers = document.getElementById('radio-export-offers');
  const exportScopeOffersLabel = document.getElementById('export-scope-offers-label');
  
  const allWantsCount = state.wants ? state.wants.length : 0;
  const priorityCount = state.wants ? state.wants.filter(w => w.isPriority).length : 0;
  const offersCount = state.allListings ? state.allListings.length : 0;
  
  if (exportCountAll) exportCountAll.textContent = allWantsCount;
  if (exportCountPriority) exportCountPriority.textContent = priorityCount;
  if (exportCountOffers) exportCountOffers.textContent = offersCount;
  
  if (radioExportOffers && exportScopeOffersLabel) {
    if (offersCount > 0) {
      radioExportOffers.disabled = false;
      exportScopeOffersLabel.style.opacity = '1';
    } else {
      radioExportOffers.disabled = true;
      exportScopeOffersLabel.style.opacity = '0.5';
    }
  }
  
  const toastMsg = document.getElementById('export-toast-msg');
  if (toastMsg) toastMsg.style.display = 'none';
  
  exportSheetsModal.style.display = 'flex';
  exportSheetsModal.classList.add('open');
}

function closeExportSheetsModal() {
  const exportSheetsModal = document.getElementById('export-sheets-modal');
  if (exportSheetsModal) {
    exportSheetsModal.classList.remove('open');
    exportSheetsModal.style.display = 'none';
  }
}

// ==========================================
// PERSONALIZATION & SETTINGS MODAL FUNCTIONS
// ==========================================

function openSettingsModal() {
  const modal = document.getElementById('settings-modal');
  if (!modal) return;
  resetSettingsConfirm();

  // Populate fields from current state or localStorage
  const useCacheSaved = localStorage.getItem('use_scan_cache') !== 'false';
  const turboRadio = document.getElementById('settings-cache-turbo');
  const liveRadio = document.getElementById('settings-cache-live');
  if (turboRadio && liveRadio) {
    turboRadio.checked = useCacheSaved;
    liveRadio.checked = !useCacheSaved;
  }

  const rememberSaved = localStorage.getItem('remember_scan_cache_choice') === 'true';
  const rememberCheckbox = document.getElementById('settings-remember-cache');
  if (rememberCheckbox) rememberCheckbox.checked = rememberSaved;

  const minMatchesSelect = document.getElementById('settings-min-matches');
  const filterMinMatchesEl = document.getElementById('filter-min-matches');
  if (minMatchesSelect) {
    minMatchesSelect.value = localStorage.getItem('filter_min_matches') || (filterMinMatchesEl ? filterMinMatchesEl.value : '2');
  }

  const minCondSelect = document.getElementById('settings-min-condition');
  const filterMinCondEl = document.getElementById('filter-min-condition');
  if (minCondSelect) {
    minCondSelect.value = localStorage.getItem('filter_min_condition') || (filterMinCondEl ? filterMinCondEl.value : 'VG+');
  }

  const minRatingSelect = document.getElementById('settings-min-rating');
  const filterRatingEl = document.getElementById('filter-rating');
  if (minRatingSelect) {
    minRatingSelect.value = localStorage.getItem('filter_min_rating') || (filterRatingEl ? filterRatingEl.value : '99');
  }

  const countrySelect = document.getElementById('settings-country');
  const buyerCountryEl = document.getElementById('buyer-country');
  const savedCountry = resolveBuyerCountry();
  if (countrySelect) {
    countrySelect.value = savedCountry;
  }

  const currSelect = document.getElementById('settings-currency');
  const displayCurrEl = document.getElementById('display-currency');
  const savedCurrency = localStorage.getItem('display_currency') || (displayCurrEl ? displayCurrEl.value : (typeof getCurrencyForCountry === 'function' ? getCurrencyForCountry(savedCountry) : 'USD'));
  if (currSelect) {
    currSelect.value = savedCurrency;
  }

  // Update dynamic exchange rate UI for the current currency
  updateSettingsExchangeRateUI(currSelect ? currSelect.value : savedCurrency);

  // Setup change listeners inside settings modal if not already initialized
  if (countrySelect && !countrySelect.dataset.listenerAttached) {
    countrySelect.dataset.listenerAttached = 'true';
    countrySelect.addEventListener('change', () => {
      const newCountry = countrySelect.value;
      if (typeof getCurrencyForCountry === 'function') {
        const matchingCurr = getCurrencyForCountry(newCountry);
        if (currSelect && currSelect.value !== 'original') {
          currSelect.value = matchingCurr;
        }
        updateSettingsExchangeRateUI(currSelect ? currSelect.value : matchingCurr);
      }
    });
  }

  if (currSelect && !currSelect.dataset.listenerAttached) {
    currSelect.dataset.listenerAttached = 'true';
    currSelect.addEventListener('change', () => {
      const activeCurr = currSelect.value === 'original' && countrySelect && typeof getCurrencyForCountry === 'function'
        ? getCurrencyForCountry(countrySelect.value)
        : currSelect.value;
      updateSettingsExchangeRateUI(activeCurr);
    });
  }

  const currentDensity = localStorage.getItem('wants_grid_density') || 'standard';
  updateSettingsDensityUI(currentDensity);

  modal.style.display = 'flex';
  modal.classList.add('open');

}

// Nombre de una moneda en el idioma activo (currency.<CÓDIGO>); si no hay traducción, el de CURRENCY_MAP.
function currencyDisplayName(info) {
  const key = 'currency.' + info.code;
  const name = t(key);
  return name === key ? (info.name || info.code) : name;
}

function updateSettingsExchangeRateUI(currencyCode) {
  const rateContainer = document.getElementById('settings-rate-container');
  const rateTitle = document.getElementById('settings-rate-title');
  const rateSubtitle = document.getElementById('settings-rate-subtitle');
  const rateSymbol = document.getElementById('settings-rate-symbol');
  const rateInput = document.getElementById('settings-rate-uyu');
  if (!rateInput) return;

  const curr = (currencyCode === 'original') ? 'USD' : (currencyCode || 'USD');
  const currInfo = CURRENCY_MAP[curr] || { symbol: '$', code: curr, name: curr };

  if (curr === 'USD') {
    if (rateContainer) rateContainer.style.display = 'flex';
    if (rateTitle) rateTitle.textContent = t('rate.title', { code: 'USD' });
    if (rateSubtitle) rateSubtitle.textContent = t('rate.base');
    if (rateSymbol) rateSymbol.textContent = '$';
    rateInput.value = '1.0';
    rateInput.disabled = true;
    renderRateSource(null);
  } else {
    if (rateContainer) rateContainer.style.display = 'flex';
    if (rateTitle) rateTitle.textContent = t('rate.title', { code: currInfo.code });
    if (rateSubtitle) rateSubtitle.textContent = t('rate.usedFor', { currency: currencyDisplayName(currInfo) });
    if (rateSymbol) rateSymbol.textContent = currInfo.symbol || '$';
    rateInput.disabled = false;
    
    // Load persisted rate or default
    const units = typeof getCurrencyUnitsPerUSD === 'function'
      ? getCurrencyUnitsPerUSD(currInfo.code)
      : 1.0;
    rateInput.value = units;
    rateInput.dataset.shown = String(units);
    renderRateSource(currInfo.code);
  }
}

// De dónde sale la cotización de la moneda (js/infrastructure/exchange-rates.js): del día, puesta a mano o aproximada.
function renderRateSource(code) {
  const el = document.getElementById('settings-rate-auto');
  if (!el) return;
  if (!code) { el.hidden = true; el.innerHTML = ''; return; }
  const auto = ExchangeRates.info(code);
  const fmt = (n) => I18n.formatNumber(n, { maximumFractionDigits: n < 10 ? 4 : 2 });
  let html;
  if (ExchangeRates.isManual(code)) {
    html = escapeHTML(t('rate.src.manual')) + ' <button type="button" class="settings-rate-auto__btn" data-rate-auto="' + escapeHTML(code) + '">'
      + escapeHTML(auto ? t('rate.src.useAuto', { value: fmt(auto.unitsPerUSD) }) : t('rate.src.useFactory')) + '</button>';
  } else if (auto) {
    const today = new Date().toDateString() === new Date(auto.at).toDateString();
    html = escapeHTML(today ? t('rate.src.autoToday') : t('rate.src.autoOn', { date: new Date(auto.at).toLocaleDateString(I18n.locale()) }));
  } else {
    html = escapeHTML(t('rate.src.approx'));
  }
  el.innerHTML = html;
  el.hidden = false;
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-rate-auto]');
  if (!btn) return;
  ExchangeRates.clearManual(btn.dataset.rateAuto);
  const select = document.getElementById('settings-currency');
  updateSettingsExchangeRateUI(select ? select.value : btn.dataset.rateAuto);
});

// Llegaron las cotizaciones del día: precios y Ajustes (si está abierto) se vuelven a dibujar.
window.addEventListener('vsm:rates-updated', () => {
  const modal = document.getElementById('settings-modal');
  if (modal && modal.classList.contains('open')) {
    const select = document.getElementById('settings-currency');
    const input = document.getElementById('settings-rate-uyu');
    // Si estás escribiendo una cotización, no se la cambia.
    if (select && document.activeElement !== input) updateSettingsExchangeRateUI(select.value);
  }
  if (typeof state !== 'undefined' && state.groupedSellers && state.groupedSellers.length > 0) {
    if (typeof renderResults === 'function') renderResults();
    if (typeof calculateAndRenderStats === 'function') calculateAndRenderStats();
  }
});

// El mismo botón "Aplicar" confirma ("Guardado", en verde) un momento y recién ahí se cierra la ventana.
const SETTINGS_CONFIRM_MS = 650;
let settingsConfirmTimer = null;
function confirmSettingsSaved() {
  const btn = document.getElementById('btn-save-settings');
  const label = btn && btn.querySelector('[data-i18n]');
  if (!label) { closeSettingsModal(); return; }
  btn.classList.add('is-saved');
  label.textContent = t('settings.savedShort');
  label.setAttribute('role', 'status');
  clearTimeout(settingsConfirmTimer);
  settingsConfirmTimer = setTimeout(closeSettingsModal, SETTINGS_CONFIRM_MS);
}

function resetSettingsConfirm() {
  clearTimeout(settingsConfirmTimer);
  const btn = document.getElementById('btn-save-settings');
  if (!btn || !btn.classList.contains('is-saved')) return;
  btn.classList.remove('is-saved');
  const label = btn.querySelector('[data-i18n]');
  label.textContent = t(label.dataset.i18n);
}

function closeSettingsModal() {
  clearTimeout(settingsConfirmTimer);
  const modal = document.getElementById('settings-modal');
  if (modal) {
    modal.classList.remove('open');
    modal.style.display = 'none';
  }
}

function updateSettingsDensityUI(density) {
  const stdBtn = document.getElementById('settings-density-standard');
  const compBtn = document.getElementById('settings-density-compact');
  if (!stdBtn || !compBtn) return;

  if (density === 'compact') {
    stdBtn.className = 'px-3 py-1 font-bold text-[10px] uppercase cursor-pointer bg-pure-white text-muted-graphite hover:text-pitch-black';
    compBtn.className = 'px-3 py-1 font-bold text-[10px] uppercase cursor-pointer bg-pitch-black text-pure-white';
  } else {
    stdBtn.className = 'px-3 py-1 font-bold text-[10px] uppercase cursor-pointer bg-pitch-black text-pure-white';
    compBtn.className = 'px-3 py-1 font-bold text-[10px] uppercase cursor-pointer bg-pure-white text-muted-graphite hover:text-pitch-black';
  }
}

function applySettingsFromModal() {
  // Cache mode
  const turboRadio = document.getElementById('settings-cache-turbo');
  const isTurbo = turboRadio ? turboRadio.checked : true;
  localStorage.setItem('use_scan_cache', isTurbo ? 'true' : 'false');
  syncCacheState(isTurbo);

  const rememberCheckbox = document.getElementById('settings-remember-cache');
  if (rememberCheckbox) {
    localStorage.setItem('remember_scan_cache_choice', rememberCheckbox.checked ? 'true' : 'false');
  }

  // Min matches
  const minMatchesSelect = document.getElementById('settings-min-matches');
  const filterMinMatchesEl = document.getElementById('filter-min-matches');
  if (minMatchesSelect) {
    localStorage.setItem('filter_min_matches', minMatchesSelect.value);
    if (filterMinMatchesEl) filterMinMatchesEl.value = minMatchesSelect.value;
  }

  // Min condition
  const minCondSelect = document.getElementById('settings-min-condition');
  const filterMinCondEl = document.getElementById('filter-min-condition');
  if (minCondSelect) {
    localStorage.setItem('filter_min_condition', minCondSelect.value);
    if (filterMinCondEl) filterMinCondEl.value = minCondSelect.value;
  }

  // Min rating
  const minRatingSelect = document.getElementById('settings-min-rating');
  const filterRatingEl = document.getElementById('filter-rating');
  if (minRatingSelect) {
    localStorage.setItem('filter_min_rating', minRatingSelect.value);
    if (filterRatingEl) filterRatingEl.value = minRatingSelect.value;
  }

  // Currency
  const currSelect = document.getElementById('settings-currency');
  const displayCurrEl = document.getElementById('display-currency');
  let selectedCurr = 'USD';
  if (currSelect) {
    selectedCurr = currSelect.value;
    localStorage.setItem('display_currency', selectedCurr);
    if (displayCurrEl) displayCurrEl.value = selectedCurr;
    if (typeof state !== 'undefined' && state) {
      state.displayCurrency = selectedCurr;
    }
    if (typeof window !== 'undefined' && window.appStore && typeof window.appStore.setState === 'function') {
      window.appStore.setState({ displayCurrency: selectedCurr });
    }
  }

  // Country
  const countrySelect = document.getElementById('settings-country');
  const buyerCountryEl = document.getElementById('buyer-country');
  const wizardBuyerCountryEl = document.getElementById('wizard-buyer-country');
  let selectedCountry = resolveBuyerCountry();
  let countryChanged = false;
  if (countrySelect) {
    selectedCountry = countrySelect.value;
    const currentCountry = (typeof state !== 'undefined' && state && state.buyerCountry) || resolveBuyerCountry();
    if (currentCountry !== selectedCountry) {
      countryChanged = true;
    }
    localStorage.setItem('buyer_country', selectedCountry);
    if (buyerCountryEl) buyerCountryEl.value = selectedCountry;
    if (wizardBuyerCountryEl) wizardBuyerCountryEl.value = selectedCountry;
    if (typeof state !== 'undefined' && state) {
      state.buyerCountry = selectedCountry;
    }
  }

  // Custom Exchange Rate for the active currency
  const rateInput = document.getElementById('settings-rate-uyu');
  if (rateInput && !rateInput.disabled) {
    const val = parseFloat(rateInput.value);
    const activeCode = selectedCurr === 'original' && typeof getCurrencyForCountry === 'function'
      ? getCurrencyForCountry(selectedCountry)
      : selectedCurr;
      
    // Solo cuenta como cotización a mano si se cambió el valor que se mostraba (antes se guardaba siempre,
    // y así una cotización automática nunca se habría usado).
    const shown = parseFloat(rateInput.dataset.shown);
    const edited = !(shown > 0) || Math.abs(val - shown) > 1e-9 * shown;
    if (!isNaN(val) && val > 0 && edited) {
      if (typeof setCustomCurrencyRate === 'function') {
        setCustomCurrencyRate(activeCode, val);
      }
      if (typeof window !== 'undefined' && window.currencyService && typeof window.currencyService.setCustomCurrencyRate === 'function') {
        window.currencyService.setCustomCurrencyRate(activeCode, val);
      }
    }
  }

  // Density
  const compBtn = document.getElementById('settings-density-compact');
  const isCompact = compBtn && compBtn.classList.contains('bg-pitch-black');
  setGridDensity(isCompact ? 'compact' : 'standard');

  // If country changed and listings are loaded, recalculate domestic/international shipping & regroup
  if (countryChanged && typeof state !== 'undefined' && state.allListings && state.allListings.length > 0) {
    if (typeof groupListingsBySeller === 'function') {
      groupListingsBySeller();
    }
    if (typeof saveCompletedScanResults === 'function') {
      saveCompletedScanResults();
    }
  }

  // Re-render results if any
  if (typeof state !== 'undefined' && state.groupedSellers && state.groupedSellers.length > 0) {
    if (typeof renderResults === 'function') renderResults();
    if (typeof calculateAndRenderStats === 'function') calculateAndRenderStats();
  }

  // Re-render the wantlist if it is on screen (#wantlist-manager; it used to look for a #wants-manager-modal that no longer exists)
  const wantsManager = document.getElementById('wantlist-manager');
  if (wantsManager && wantsManager.style.display !== 'none') {
    if (typeof renderWantsListInManager === 'function') {
      renderWantsListInManager();
    }
  }

  if (countryChanged) warnIfScanCountryDiffers(selectedCountry);
  confirmSettingsSaved();
}

function clearScanCacheAction() {
  if (typeof clearScanCache === 'function') {
    clearScanCache();
  } else if (typeof window !== 'undefined' && typeof window.clearScanCache === 'function') {
    window.clearScanCache();
  } else {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (key.startsWith('marketplace_cache_') || key.startsWith('discogs_cache_') || key.startsWith('scan_session_') || key.startsWith('discogs_asp_banner_') || key.startsWith('discogs_completed_scan_'))) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
    localStorage.removeItem('remember_scan_cache_choice');
    showToast(t('settings.cacheFreed', { n: keysToRemove.length }), 'info');
  }

}

function resetDefaultSettingsAction() {
  localStorage.removeItem('use_scan_cache');
  localStorage.removeItem('remember_scan_cache_choice');
  localStorage.removeItem('filter_min_matches');
  localStorage.removeItem('filter_min_condition');
  localStorage.removeItem('filter_min_rating');
  localStorage.removeItem('custom_uyu_rate');
  // Cotizaciones puestas a mano, de cualquier moneda (antes solo se borraba la de pesos uruguayos).
  Object.keys(localStorage).filter(k => /^(custom_)?rate_[A-Z]{3}$/.test(k)).forEach(k => localStorage.removeItem(k));
  localStorage.removeItem('wants_grid_density');
  localStorage.removeItem('display_currency');

  if (typeof CURRENCY_MAP !== 'undefined' && CURRENCY_MAP.UYU) CURRENCY_MAP.UYU.rate = 0.025;
  if (typeof window !== 'undefined' && window.currencyService && window.currencyService.currencyMap && window.currencyService.currencyMap.UYU) {
    window.currencyService.currencyMap.UYU.rate = 0.025;
  }
  ExchangeRates.apply(); // sin cotización a mano vuelve la del día

  const turboRadio = document.getElementById('settings-cache-turbo');
  if (turboRadio) turboRadio.checked = true;
  const rememberCheckbox = document.getElementById('settings-remember-cache');
  if (rememberCheckbox) rememberCheckbox.checked = false;
  if (typeof syncCacheState === 'function') syncCacheState(true);

  const minMatches = document.getElementById('settings-min-matches');
  if (minMatches) minMatches.value = '2';
  const filterMinMatchesEl = document.getElementById('filter-min-matches');
  if (filterMinMatchesEl) filterMinMatchesEl.value = '2';

  const minCond = document.getElementById('settings-min-condition');
  if (minCond) minCond.value = 'VG+';
  const filterMinCondEl = document.getElementById('filter-min-condition');
  if (filterMinCondEl) filterMinCondEl.value = 'VG+';

  const minRating = document.getElementById('settings-min-rating');
  if (minRating) minRating.value = '99';
  const filterRatingEl = document.getElementById('filter-rating');
  if (filterRatingEl) filterRatingEl.value = '99';

  // El país no es una preferencia de filtro: restablecer los ajustes no lo cambia (antes lo pasaba a Uruguay).

  const currSelect = document.getElementById('settings-currency');
  if (currSelect) currSelect.value = 'USD';
  const displayCurrEl = document.getElementById('display-currency');
  if (displayCurrEl) displayCurrEl.value = 'USD';
  if (typeof state !== 'undefined' && state) {
    state.displayCurrency = 'USD';
  }
  if (typeof window !== 'undefined' && window.appStore && typeof window.appStore.setState === 'function') {
    window.appStore.setState({ displayCurrency: 'USD' });
  }

  const rateInput = document.getElementById('settings-rate-uyu');
  if (rateInput) rateInput.value = '40';
  if (typeof updateSettingsExchangeRateUI === 'function') {
    updateSettingsExchangeRateUI('USD');
  }

  updateSettingsDensityUI('standard');
  setGridDensity('standard');

  if (typeof state !== 'undefined' && state.allListings && state.allListings.length > 0) {
    if (typeof groupListingsBySeller === 'function') groupListingsBySeller();
    if (typeof saveCompletedScanResults === 'function') saveCompletedScanResults();
  }
  if (typeof state !== 'undefined' && state.groupedSellers && state.groupedSellers.length > 0) {
    if (typeof renderResults === 'function') renderResults();
    if (typeof calculateAndRenderStats === 'function') calculateAndRenderStats();
  }

  showToast(t('settings.reset'), 'info');
}

// Texto que una planilla tomaría como fórmula (=, +, -, @, tab, CR al principio): un título o vendedor de Discogs
// como "=HYPERLINK(...)" se ejecutaría al abrir el CSV en Excel o al pegarlo en Sheets. Se antepone un apóstrofo.
// Los números (precios) quedan como están.
function neutralizeSpreadsheetFormula(val) {
  if (typeof val === 'number') return String(val);
  const str = String(val);
  return /^[=+\-@\t\r]/.test(str) ? "'" + str : str;
}

// Celda para pegar en Sheets (TSV): sin tabs ni saltos de línea que desarmen las filas, y sin fórmulas.
function tsvCell(val) {
  if (val === null || val === undefined) return '';
  return neutralizeSpreadsheetFormula(val).replace(/[\t\r\n]+/g, ' ');
}

function escapeCSVCell(val) {
  if (val === null || val === undefined) return '';
  let str = neutralizeSpreadsheetFormula(val).replace(/"/g, '""');
  if (str.includes(',') || str.includes('\n') || str.includes('"') || str.includes(';')) {
    str = `"${str}"`;
  }
  return str;
}

function generateWantsTSV(items = (state.wants || [])) {
  const headers = ['csv.artist', 'csv.title', 'csv.year', 'csv.priority', 'csv.discogsId', 'csv.cover', 'csv.discogsUrl'].map(k => t(k));
  const rows = items.map(item => [
    item.artist || '',
    item.title || '',
    item.year || '',
    item.isPriority ? t('csv.yesStar') : t('csv.no'),
    item.id || '',
    item.image || '',
    `https://www.discogs.com/release/${item.id}`
  ]);
  
  return [headers.join('\t'), ...rows.map(r => r.map(tsvCell).join('\t'))].join('\n');
}

function generateWantsCSV(items = (state.wants || [])) {
  const headers = ['csv.artist', 'csv.title', 'csv.year', 'csv.priority', 'csv.discogsId', 'csv.discogsUrl'].map(k => t(k));
  const rows = items.map(item => [
    escapeCSVCell(item.artist || ''),
    escapeCSVCell(item.title || ''),
    escapeCSVCell(item.year || ''),
    escapeCSVCell(item.isPriority ? t('csv.yes') : t('csv.no')),
    escapeCSVCell(item.id || ''),
    escapeCSVCell(`https://www.discogs.com/release/${item.id}`)
  ]);
  
  const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  return '\uFEFF' + csvContent;
}

// Ofertas para exportar: encabezados y una fila por oferta, con los datos que guarda el escaneo (parseReleaseHTML)
// y el disco de la lista. Precio y envío en la moneda de la tienda; el envío es el que publica la oferta (vacío si
// no lo publica): el carrito de Discogs puede cobrar otro.
function offerExportRows(listings = (state.allListings || [])) {
  const headers = ['csv.seller', 'csv.sellerCountry', 'csv.sellerRating', 'csv.artist', 'csv.title', 'csv.media', 'csv.sleeve', 'csv.price', 'csv.offerShipping', 'csv.currency', 'csv.link'].map(k => t(k));
  const wantsById = new Map((state.wants || []).map(w => [String(w.id), w]));
  const money = (v) => (Number.isFinite(Number(v)) ? Number(v).toFixed(2) : '');
  const rows = listings.map(l => {
    const want = wantsById.get(String(l.releaseId)) || {};
    const shipping = l.isShippingEstimated ? '' : money(l.shippingVal);
    return [
      l.sellerName || '', l.shipsFrom || '', Number.isFinite(Number(l.rating)) && l.rating !== '' ? `${l.rating}%` : '',
      want.artist || '', want.title || l.title || '', l.mediaCondition || '', l.sleeveCondition || '',
      money(l.priceVal), shipping, l.currency || '', discogsOfferUrl(l)
    ];
  });
  return { headers, rows };
}

function generateOffersCSV(listings = (state.allListings || [])) {
  const { headers, rows } = offerExportRows(listings);
  return '\uFEFF' + [headers.join(','), ...rows.map(r => r.map(escapeCSVCell).join(','))].join('\n');
}

async function handleCopySheetsAction() {
  const scopeRadio = document.querySelector('input[name="export-scope"]:checked');
  const scope = scopeRadio ? scopeRadio.value : 'all';
  
  let textToCopy = '';
  if (scope === 'offers' && state.allListings && state.allListings.length > 0) {
    const { headers, rows } = offerExportRows(state.allListings);
    textToCopy = [headers.join('\t'), ...rows.map(r => r.map(tsvCell).join('\t'))].join('\n');
  } else {
    let targetWants = state.wants || [];
    if (scope === 'priority') {
      targetWants = targetWants.filter(w => w.isPriority);
    }
    if (targetWants.length === 0) {
      alert(t('export.empty'));
      return;
    }
    textToCopy = generateWantsTSV(targetWants);
  }
  
  const success = await copyTextToClipboard(textToCopy);
  if (success) {
    const toastMsg = document.getElementById('export-toast-msg');
    if (toastMsg) {
      toastMsg.style.display = 'block';
      setTimeout(() => { toastMsg.style.display = 'none'; }, 5000);
    }
  } else {
    alert(t('export.copyFailed'));
  }
}

function handleDownloadCsvAction() {
  const scopeRadio = document.querySelector('input[name="export-scope"]:checked');
  const scope = scopeRadio ? scopeRadio.value : 'all';
  
  const usernameStr = state.username ? state.username : 'discogs';
  const dateStr = new Date().toISOString().slice(0, 10);
  
  if (scope === 'offers' && state.allListings && state.allListings.length > 0) {
    const csvData = generateOffersCSV(state.allListings);
    downloadFile(csvData, `Discogs_Marketplace_Ofertas_${usernameStr}_${dateStr}.csv`);
  } else {
    let targetWants = state.wants || [];
    if (scope === 'priority') {
      targetWants = targetWants.filter(w => w.isPriority);
    }
    if (targetWants.length === 0) {
      alert(t('export.empty'));
      return;
    }
    const csvData = generateWantsCSV(targetWants);
    const scopeName = scope === 'priority' ? 'Prioritarios' : 'Wantlist';
    downloadFile(csvData, `Discogs_${scopeName}_${usernameStr}_${dateStr}.csv`);
  }
}

function positionUserDropdown() {
  if (!userCard || !inputFallback) return;

  const rect = userCard.getBoundingClientRect();
  const dropdownWidth = 320;
  const margin = 8; // gap between card bottom and dropdown top
  const edgePadding = 14; // min distance from viewport edges

  const top = rect.bottom + margin;

  // Prefer right-aligned (right edge of dropdown = right edge of card),
  // but clamp so dropdown never overflows the left viewport edge.
  let right = window.innerWidth - rect.right;
  const leftIfRightAligned = window.innerWidth - right - dropdownWidth;
  if (leftIfRightAligned < edgePadding) {
    // Shift right value so left edge stays within viewport
    right = window.innerWidth - dropdownWidth - edgePadding;
  }
  // Clamp right so dropdown doesn't overflow right edge either
  right = Math.max(edgePadding, right);

  inputFallback.style.top = top + 'px';
  inputFallback.style.right = right + 'px';
  inputFallback.style.left = 'auto';

  // Re-trigger the open animation
  inputFallback.style.animation = 'none';
  // Force reflow
  void inputFallback.offsetHeight;
  inputFallback.style.animation = '';
}

// Re-position on window resize if dropdown is open
window.addEventListener('resize', () => {
  if (inputFallback && inputFallback.style.display === 'block') {
    positionUserDropdown();
  }
});

function openScanCacheModal(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  const scanCacheModal = document.getElementById('scan-cache-modal');
  if (!state.wants || state.wants.length === 0) {
    if (typeof showToast === 'function') {
      showToast(t('scan.noWants'), 'warning', 4500);
    } else {
      alert(t('scan.noWants'));
    }
    return;
  }

  // Sin país no se puede analizar: el diálogo lo pide primero (antes avisaba recién después de elegir el modo,
  // y en la lista de deseos no había ningún selector de país a la vista).
  const needsCountry = prepareScanCountryStep();
  const rememberPref = localStorage.getItem('remember_scan_cache_choice') === 'true';
  if (rememberPref && !needsCountry) {
    const savedUseCache = localStorage.getItem('use_scan_cache') !== 'false';
    syncCacheState(savedUseCache);
    startMarketplaceScan();
    return;
  }

  if (scanCacheModal) {
    scanCacheModal.style.display = 'flex';
    scanCacheModal.classList.add('open');
  } else {
    startMarketplaceScan();
  }
}
window.openScanCacheModal = openScanCacheModal;

// País elegido para el análisis (el mismo que exige checkScanPrerequisites en scanner.js).
function currentScanCountry() {
  return (typeof buyerCountry !== 'undefined' && buyerCountry && buyerCountry.value) || localStorage.getItem('buyer_country') ||
    DiscogsAccountCountry.remembered() || '';
}

// Muestra el paso "¿A qué país te lo mandan?" si falta el país y deshabilita los modos hasta elegirlo.
// Devuelve true si falta el país.
function prepareScanCountryStep() {
  const step = document.getElementById('scan-country-step');
  const select = document.getElementById('scan-country-select');
  const needsCountry = !currentScanCountry();
  const modeButtons = ['btn-scan-with-cache', 'btn-scan-live-direct'].map(id => document.getElementById(id)).filter(Boolean);
  if (!step || !select) return needsCountry;
  if (select.options.length === 0 && buyerCountry) {
    select.innerHTML = buyerCountry.innerHTML;
    if (select.options[0] && !select.options[0].value) select.options[0].textContent = t('scan.chooseCountry');
  }
  step.style.display = needsCountry ? '' : 'none';
  const setEnabled = (enabled) => modeButtons.forEach(b => {
    b.disabled = !enabled;
    b.classList.toggle('is-waiting-country', !enabled);
  });
  setEnabled(!needsCountry);
  if (needsCountry) {
    select.value = '';
    select.onchange = () => {
      if (!select.value) return;
      buyerCountry.value = select.value;
      buyerCountry.dispatchEvent(new Event('change', { bubbles: true }));
      setEnabled(true);
    };
    setTimeout(() => select.focus(), 50);
  }
  return needsCountry;
}

function closeScanCacheModal() {
  const scanCacheModal = document.getElementById('scan-cache-modal');
  if (scanCacheModal) {
    scanCacheModal.classList.remove('open');
    scanCacheModal.style.display = 'none';
  }
}
window.closeScanCacheModal = closeScanCacheModal;
window.openExportSheetsModal = openExportSheetsModal;
window.closeExportSheetsModal = closeExportSheetsModal;
window.openSettingsModal = openSettingsModal;
window.closeSettingsModal = closeSettingsModal;
window.updateSettingsExchangeRateUI = updateSettingsExchangeRateUI;
window.closeAllModals = closeAllModals;

// ==========================================
// QUICK INSPECTOR & YOUTUBE AUDIO PREVIEW
// ==========================================

// Clave de traducción de cada estado Goldmine (textos en js/locales: grade.*).
const GOLDMINE_DESCRIPTIONS = {
  'M': 'grade.M', 'NM': 'grade.NM', 'VG+': 'grade.VGp', 'VG': 'grade.VG', 'G+': 'grade.Gp', 'G': 'grade.G',
  'F': 'grade.F', 'P': 'grade.P', 'GENERIC': 'grade.generic', 'NO_COVER': 'grade.noCover', 'NOT_GRADED': 'grade.notGraded'
};

// Descripción de un estado de Discogs ("Near Mint (NM or M-)", "Generic", ...). El grado sale de
// DiscogsParser.gradeFromText (el mismo que usa el escaneo): antes se buscaban letras sueltas en el texto y
// "Near Mint" caía en Mint (por la M) y una funda "Generic" en Good (por la G).
function goldmineDescription(cond) {
  const text = String(cond || '');
  if (/Generic/i.test(text)) return t(GOLDMINE_DESCRIPTIONS.GENERIC);
  if (/No Cover/i.test(text)) return t(GOLDMINE_DESCRIPTIONS.NO_COVER);
  if (/Not Graded/i.test(text)) return t(GOLDMINE_DESCRIPTIONS.NOT_GRADED);
  const grade = DiscogsParser.gradeFromText(text);
  return (grade && GOLDMINE_DESCRIPTIONS[grade]) ? t(GOLDMINE_DESCRIPTIONS[grade]) : t('grade.reported', { text });
}

const inspectorReleaseCache = new Map();

async function openQuickInspector(sellerName, releaseId, listingId = null) {
  const modal = document.getElementById('quick-inspector-modal');
  if (!modal) return;

  // 1. Look up seller and listing
  const seller = (state.groupedSellers || []).find(s => s.name === sellerName);
  // La copia exacta que se tocó; sin número de publicación (o si ya no está), la de ese disco en la tienda.
  let listing = (listingId && (state.allListings || []).find(l => l && l.sellerName === sellerName && String(l.listingId) === String(listingId))) || null;
  if (!listing && seller && seller.listings) {
    listing = seller.listings.find(l => (listingId && String(l.listingId) === String(listingId)) || String(l.releaseId) === String(releaseId));
  }
  if (!listing && state.allListings) {
    listing = state.allListings.find(l => (listingId && String(l.listingId) === String(listingId)) || String(l.releaseId) === String(releaseId));
  }

  // 2. Look up wantlist metadata
  const wantInfo = (state.wants || []).find(w => String(w.id) === String(releaseId)) || {};

  // Resolve Title, Artist, Image, Year, Label
  const title = wantInfo.title || listing?.releaseTitle || listing?.title || t('inspector.untitled');
  const artist = wantInfo.artist || listing?.releaseArtist || listing?.artist || t('inspector.unknownArtist');
  const rawCover = wantInfo.image || wantInfo.cover || listing?.image || '';
  const coverUrl = typeof upgradeDiscogsImageUrl === 'function' ? upgradeDiscogsImageUrl(rawCover) : rawCover;
  const year = wantInfo.year || listing?.year || '—';
  const formats = wantInfo.formats || t('smart.vinylFallback');
  const labels = wantInfo.labels || [wantInfo.label, wantInfo.catno].filter(Boolean).join(' • ') || 'Marketplace Item';

  // Populate basic header
  const titleEl = document.getElementById('inspector-release-title');
  const artistEl = document.getElementById('inspector-release-artist');
  const coverEl = document.getElementById('inspector-cover-img');
  const yearEl = document.getElementById('inspector-year-badge');
  const formatEl = document.getElementById('inspector-format-badge');
  const labelEl = document.getElementById('inspector-release-label');

  if (titleEl) titleEl.textContent = title;
  if (artistEl) artistEl.textContent = artist;
  if (coverEl) {
    coverEl.src = coverUrl;
    coverEl.style.display = coverUrl ? 'block' : 'none';
    if (coverEl.nextElementSibling) coverEl.nextElementSibling.style.display = coverUrl ? 'none' : 'flex';
  }
  if (yearEl) yearEl.textContent = year;
  if (formatEl) formatEl.textContent = formats;
  if (labelEl) labelEl.textContent = labels;

  // Goldmine condition
  const mediaCond = (listing?.mediaCondition || 'VG+').toUpperCase();
  const sleeveCond = (listing?.sleeveCondition || 'Generic').toUpperCase();
  const mediaGradeEl = document.getElementById('inspector-media-grade');
  const sleeveGradeEl = document.getElementById('inspector-sleeve-grade');
  const mediaDescEl = document.getElementById('inspector-media-desc');
  const sleeveDescEl = document.getElementById('inspector-sleeve-desc');

  if (mediaGradeEl && typeof renderGoldmineTag === 'function') {
    mediaGradeEl.innerHTML = renderGoldmineTag(mediaCond, false);
  }
  if (sleeveGradeEl && typeof renderGoldmineTag === 'function') {
    sleeveGradeEl.innerHTML = renderGoldmineTag(sleeveCond, true);
  }

  if (mediaDescEl) mediaDescEl.textContent = goldmineDescription(mediaCond);
  if (sleeveDescEl) sleeveDescEl.textContent = goldmineDescription(sleeveCond);

  // Seller comments
  const commentsBox = document.getElementById('inspector-comments-box');
  if (commentsBox) {
    const rawComments = (listing?.comments || '').trim();
    if (rawComments) {
      commentsBox.innerHTML = `“${escapeHTML(rawComments)}”`;
      commentsBox.classList.remove('text-muted-graphite', 'italic');
      commentsBox.classList.add('text-pitch-black');
    } else {
      commentsBox.innerHTML = `<em>${t('inspector.noNotes')}</em>`;
      commentsBox.classList.remove('text-pitch-black');
      commentsBox.classList.add('text-muted-graphite', 'italic');
    }
  }

  // Seller offer & pricing
  const sellerNameEl = document.getElementById('inspector-seller-name');
  const sellerMetaEl = document.getElementById('inspector-seller-meta');
  const itemPriceEl = document.getElementById('inspector-item-price');
  const btnOffer = document.getElementById('inspector-btn-discogs-offer');

  const sName = sellerName || listing?.sellerName || 'Tienda';
  const shipsFrom = seller?.shipsFrom || listing?.shipsFrom || t('inspector.international');
  const rating = seller?.rating !== undefined ? seller.rating : (listing?.rating || 100);
  const ratingCount = seller?.ratingCount || listing?.ratingCount || 0;

  if (sellerNameEl) sellerNameEl.textContent = sName;
  if (sellerMetaEl) sellerMetaEl.textContent = t('inspector.sellerMeta', { from: shipsFrom, rating, votes: I18n.formatNumber(ratingCount) });
  if (itemPriceEl && listing) {
    itemPriceEl.textContent = formatPrice(listing.priceVal, listing.currency);
  }
  if (btnOffer) {
    const targetUrl = discogsOfferUrl(listing || { releaseId });
    btnOffer.href = targetUrl;
  }
  showInspectorSalesHistory(releaseId, listing);

  // YouTube search button fallback
  const ytSearchBtn = document.getElementById('inspector-yt-search-btn');
  if (ytSearchBtn) {
    ytSearchBtn.href = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${artist} ${title} vinyl`)}`;
  }

  // Render initial Genres & Styles from wantInfo if already present
  renderInspectorGenres(wantInfo.genres, wantInfo.styles);

  // Prepare YouTube Player state
  const iframe = document.getElementById('inspector-youtube-iframe');
  const placeholder = document.getElementById('inspector-player-placeholder');
  const nowPlaying = document.getElementById('inspector-now-playing');
  const videoCountEl = document.getElementById('inspector-video-count');
  const videosList = document.getElementById('inspector-videos-list');

  if (iframe) iframe.src = '';
  if (placeholder) {
    placeholder.style.display = 'flex';
    placeholder.innerHTML = `
      <span class="material-symbols-outlined text-4xl text-prada-red animate-pulse">headphones</span>
      <span id="inspector-player-status" class="text-xs uppercase font-mono font-bold tracking-wider">${t('h.cargando_pistas_de_audio')}</span>
    `;
  }
  if (nowPlaying) nowPlaying.textContent = t('inspector.searchingTracks');
  if (videoCountEl) videoCountEl.textContent = '0';
  if (videosList) videosList.innerHTML = `<p class="text-[10px] text-muted-graphite p-2 font-mono">${t('inspector.searchingDiscogs')}</p>`;

  // La lista de temas es la del disco anterior hasta que llegan los detalles de este.
  const tracklistBox = document.getElementById('inspector-tracklist');
  if (tracklistBox) { tracklistBox.hidden = true; tracklistBox.dataset.releaseId = ''; }
  stopInspectorAudio();

  // Open modal smoothly
  modal.style.display = 'flex';

  // Fetch full release details asynchronously (cached)
  loadReleaseAudioAndGenres(releaseId, artist, title);
}

function extractYouTubeId(uri) {
  if (!uri) return '';
  const match = uri.match(/(?:v=|\/embed\/|youtu\.be\/|\/v\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : '';
}

// Puente publicado en GitHub Pages (yt-relay.html): YouTube rechaza con el error 153 los videos
// embebidos directo en una página chrome-extension://, así que la extensión los carga a través de él.
const YT_RELAY_URL = 'https://lucianofirebase.github.io/vinylmanager/discogs-match-extension/yt-relay.html';

// URL del reproductor de un video de YouTube (inspector y pre-escucha).
// En la extensión pasa por el puente; en la web (https) se embebe directo con la API de mensajes activada.
function buildYouTubeEmbedUrl(videoId, protocol = location.protocol) {
  const id = encodeURIComponent(videoId);
  if (protocol === 'chrome-extension:') return `${YT_RELAY_URL}?v=${id}`;
  return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&enablejsapi=1&playsinline=1&rel=0&origin=${encodeURIComponent(location.origin)}`;
}

function playInspectorVideo(videoId, title) {
  const iframe = document.getElementById('inspector-youtube-iframe');
  const placeholder = document.getElementById('inspector-player-placeholder');
  const nowPlaying = document.getElementById('inspector-now-playing');

  if (nowPlaying) nowPlaying.textContent = title;
  if (placeholder) placeholder.style.display = 'none';
  stopInspectorAudio();

  if (iframe && videoId) {
    iframe.src = buildYouTubeEmbedUrl(videoId);
  }
  markInspectorTrack(row => !!videoId && row.dataset.videoId === videoId);
}

function markInspectorTrack(isCurrent) {
  document.querySelectorAll('#inspector-tracklist .tracklist-box__row').forEach(row => {
    row.classList.toggle('is-playing', isCurrent(row));
  });
}

// Adelanto de Apple Music (30 s) de un tema sin video: suena con un <audio>; el reproductor de YouTube se
// vacía y su recuadro avisa qué se está escuchando.
let inspectorAudio = null;
function playInspectorAudio(url, title) {
  const iframe = document.getElementById('inspector-youtube-iframe');
  const placeholder = document.getElementById('inspector-player-placeholder');
  const nowPlaying = document.getElementById('inspector-now-playing');
  if (iframe) iframe.src = '';
  if (placeholder) {
    placeholder.style.display = 'flex';
    placeholder.innerHTML = `
      <span class="material-symbols-outlined text-4xl text-prada-red">graphic_eq</span>
      <span class="text-xs uppercase font-mono font-bold tracking-wider">${escapeHTML(title)}</span>
      <span class="text-[10px] text-muted-graphite font-sans">${escapeHTML(t('player.applePreview'))}</span>`;
  }
  if (nowPlaying) nowPlaying.textContent = title + ' · ' + t('player.applePreview');
  if (window.PreviewPlayer) window.PreviewPlayer.pause();
  if (!inspectorAudio) inspectorAudio = new Audio();
  inspectorAudio.src = url;
  const p = inspectorAudio.play();
  if (p && p.catch) p.catch(() => {});
  markInspectorTrack(row => row.dataset.audio === url);
}
function stopInspectorAudio() {
  if (inspectorAudio) { inspectorAudio.pause(); inspectorAudio.removeAttribute('src'); }
}

// Lista de temas del disco: qué trae de verdad, aunque no todos tengan video para escuchar.
// Los que tienen video se pueden tocar para escucharlos en el inspector.
function renderInspectorTracklist(releaseData, apple = []) {
  const box = document.getElementById('inspector-tracklist');
  if (!box) return;
  const rows = releaseData ? ReleaseTracks.fullTracklist(releaseData, extractYouTubeId, apple) : [];
  const tracks = rows.filter(r => !r.heading && !r.sub);
  if (!tracks.length) { box.hidden = true; return; }
  box.querySelector('.tracklist-box__count').textContent = '(' + I18n.formatNumber(tracks.length) + ')';
  box.querySelector('.tracklist-box__list').innerHTML = rows.map(r => {
    if (r.heading) return `<li class="tracklist-box__heading">${escapeHTML(r.heading)}</li>`;
    const label = [r.position, r.title].filter(Boolean).join(' ');
    const inner = `<span class="tracklist-box__pos">${escapeHTML(r.position)}</span>
        <span class="tracklist-box__name">${escapeHTML(r.title)}</span>
        <span class="tracklist-box__dur">${escapeHTML(r.duration)}</span>`;
    const cls = 'tracklist-box__row' + (r.sub ? ' is-sub' : '');
    if (r.apple) {
      return `<li><button type="button" class="${cls}" data-audio="${escapeHTML(r.apple)}" data-video-title="${escapeHTML(label)}" aria-label="${escapeHTML(t('tracklist.playApple', { track: label }))}" data-tooltip="${escapeHTML(t('tracklist.appleTip'))}" data-tooltip-pos="top">
        <span class="material-symbols-outlined tracklist-box__icon" aria-hidden="true">play_arrow</span>${inner}<span class="tracklist-box__apple">${escapeHTML(t('player.appleTag'))}</span></button></li>`;
    }
    if (!r.videoId) {
      return `<li><div class="${cls}" data-tooltip="${escapeHTML(t('tracklist.noVideo'))}" data-tooltip-pos="top">
        <span class="material-symbols-outlined tracklist-box__icon is-off" aria-hidden="true">music_off</span>${inner}</div></li>`;
    }
    return `<li><button type="button" class="${cls}" data-video-id="${escapeHTML(r.videoId)}" data-video-title="${escapeHTML(label)}" aria-label="${escapeHTML(t('tracklist.play', { track: label }))}">
        <span class="material-symbols-outlined tracklist-box__icon" aria-hidden="true">play_arrow</span>${inner}</button></li>`;
  }).join('');
  box.hidden = false;
}

document.addEventListener('click', (e) => {
  const row = e.target.closest('#inspector-tracklist button.tracklist-box__row');
  if (row && row.dataset.audio) playInspectorAudio(row.dataset.audio, row.dataset.videoTitle);
  else if (row) playInspectorVideo(row.dataset.videoId, row.dataset.videoTitle);
});

function renderInspectorGenres(genres = [], styles = []) {
  const container = document.getElementById('inspector-genres-container');
  if (!container) return;

  const allTags = [
    ...(Array.isArray(genres) ? genres : []),
    ...(Array.isArray(styles) ? styles : [])
  ];

  if (allTags.length === 0) {
    container.innerHTML = `<span class="text-[9px] text-muted-graphite font-mono uppercase px-1">${t('inspector.noGenre')}</span>`;
    return;
  }

  container.innerHTML = allTags.map(tag => `
    <span class="px-2 py-0.5 bg-pure-white border border-hairline-dark text-pitch-black text-[9px] font-mono font-bold uppercase tracking-wider shadow-2xs hover:border-prada-red transition-colors cursor-default">
      ${escapeHTML(tag)}
    </span>
  `).join('');
}

// Detalles de un release desde la API de Discogs (videos, géneros, tracklist), con caché en memoria.
// La usan el inspector de disco y la pre-escucha (js/ui/preview-player.js). Devuelve null si falla.
async function getReleaseDetails(releaseId) {
  if (!releaseId) return null;
  let releaseData = inspectorReleaseCache.get(String(releaseId));
  if (!releaseData) {
    try {
      const url = `https://api.discogs.com/releases/${releaseId}`;
      let rawJson = '';
      if (typeof fetchDirect === 'function') {
        rawJson = await fetchDirect(url);
      } else if (typeof fetchThroughTab === 'function') {
        rawJson = await fetchThroughTab(url);
      } else {
        const resp = await fetch(url);
        rawJson = await resp.text();
      }

      if (rawJson) {
        releaseData = JSON.parse(rawJson);
        inspectorReleaseCache.set(String(releaseId), releaseData);
      }
    } catch (e) {
      console.warn(`[Inspector] No se pudieron cargar detalles de release ${releaseId}:`, e.message);
    }
  }
  return releaseData || null;
}

// Adelantos de Apple Music de los temas sin video (js/infrastructure/apple-previews.js), alineados con el
// tracklist. Solo se buscan si algún tema no tiene video. Los usan la pre-escucha y el inspector.
const applePreviewsCache = new Map();
async function getApplePreviews(releaseId, releaseData) {
  const tracklist = (releaseData && releaseData.tracklist) || [];
  if (!tracklist.length || !ReleaseTracks.needsApple(releaseData, extractYouTubeId)) return tracklist.map(() => '');
  const key = String(releaseId);
  if (!applePreviewsCache.has(key)) {
    const artist = releaseData.artists_sort || ((releaseData.artists || [])[0] || {}).name || '';
    applePreviewsCache.set(key, ApplePreviews.find({ releaseId: key, artist, title: releaseData.title, tracklist })
      .catch(() => tracklist.map(() => '')));
  }
  return applePreviewsCache.get(key);
}

async function loadReleaseAudioAndGenres(releaseId, artist, title) {
  if (!releaseId) return;

  const releaseData = await getReleaseDetails(releaseId);

  // Update Genres & Styles from release
  if (releaseData) {
    renderInspectorGenres(releaseData.genres, releaseData.styles);
  }
  renderInspectorTracklist(releaseData);
  // Los temas sin video se buscan en Apple Music; al llegar, la lista se vuelve a dibujar (si sigue este disco).
  if (releaseData) {
    const box = document.getElementById('inspector-tracklist');
    if (box) box.dataset.releaseId = String(releaseId);
    getApplePreviews(releaseId, releaseData).then(apple => {
      if (box && box.dataset.releaseId === String(releaseId) && apple.some(Boolean)) renderInspectorTracklist(releaseData, apple);
    });
  }

  // Process Videos
  const iframe = document.getElementById('inspector-youtube-iframe');
  const placeholder = document.getElementById('inspector-player-placeholder');
  const nowPlaying = document.getElementById('inspector-now-playing');
  const videoCountEl = document.getElementById('inspector-video-count');
  const videosList = document.getElementById('inspector-videos-list');

  const videos = (releaseData && Array.isArray(releaseData.videos)) ? releaseData.videos : [];
  if (videoCountEl) videoCountEl.textContent = String(videos.length);

  if (videos.length > 0) {
    // Populate video list
    if (videosList) {
      videosList.innerHTML = videos.map((v, i) => {
        const vId = extractYouTubeId(v.uri);
        const vTitle = v.title || t('inspector.trackN', { i: i + 1 });
        const durationStr = v.duration ? `${Math.floor(v.duration / 60)}:${String(v.duration % 60).padStart(2, '0')}` : '';
        return `
          <button type="button" class="btn-select-video w-full text-left p-2 border border-hairline-light bg-pure-white hover:border-prada-red hover:bg-red-50/30 flex items-center justify-between gap-2 transition-colors cursor-pointer group" data-video-id="${escapeHTML(vId)}" data-video-title="${escapeHTML(vTitle)}">
            <div class="flex items-center gap-2 min-w-0">
              <span class="material-symbols-outlined text-[15px] text-muted-graphite group-hover:text-prada-red shrink-0">play_circle</span>
              <span class="text-[11px] font-sans text-pitch-black truncate group-hover:text-prada-red font-semibold">${escapeHTML(vTitle)}</span>
            </div>
            ${durationStr ? `<span class="text-[9px] font-mono text-muted-graphite shrink-0">${durationStr}</span>` : ''}
          </button>
        `;
      }).join('');

      // Add click listeners to video items
      videosList.querySelectorAll('.btn-select-video').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const vId = btn.getAttribute('data-video-id');
          const vTitle = btn.getAttribute('data-video-title');
          playInspectorVideo(vId, vTitle);
          videosList.querySelectorAll('.btn-select-video').forEach(b => b.classList.remove('border-prada-red', 'bg-red-50/50'));
          btn.classList.add('border-prada-red', 'bg-red-50/50');
        });
      });
    }

    // Play first video automatically
    const firstVid = videos[0];
    const firstVidId = extractYouTubeId(firstVid.uri);
    if (firstVidId) {
      playInspectorVideo(firstVidId, firstVid.title || `${artist} - ${title}`);
      const firstBtn = videosList?.querySelector('.btn-select-video');
      if (firstBtn) firstBtn.classList.add('border-prada-red', 'bg-red-50/50');
    }
  } else {
    // Sin videos, o Discogs no respondió (no es lo mismo: lo segundo se arregla reintentando).
    const failed = !releaseData;
    const message = failed ? t('inspector.discogsFailed') : t('player.noVideos');
    const links = ReleaseTracks.searchLinks({ releaseId, artist, title });
    if (placeholder) {
      placeholder.style.display = 'flex';
      placeholder.innerHTML = `
        <span class="material-symbols-outlined text-3xl text-muted-graphite">${failed ? 'cloud_off' : 'music_off'}</span>
        <span class="text-xs uppercase font-mono font-bold text-pure-white">${message}</span>
        <span class="text-[10px] text-muted-graphite font-sans text-center max-w-[280px]">${failed ? t('inspector.checkConnection') : t('inspector.noVideosEdition')}</span>
        <a href="${escapeHTML(links.youtube)}" target="_blank" rel="noopener noreferrer" class="mt-2 px-3 py-1.5 bg-prada-red hover:bg-prada-red-dark text-pure-white text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1.5 shadow-2xs">
          <span>${t('inspector.searchYoutube')}</span>
          <span class="material-symbols-outlined text-[13px]">open_in_new</span>
        </a>
      `;
    }
    if (nowPlaying) nowPlaying.textContent = message;
    if (videosList) videosList.innerHTML = `<p class="text-[10px] text-muted-graphite p-3 font-mono text-center">${failed ? t('inspector.videosFailed') : t('inspector.noVideosLinked')}</p>`;
  }
}

function closeQuickInspector() {
  const modal = document.getElementById('quick-inspector-modal');
  if (modal) {
    modal.style.display = 'none';
  }
  // Stop YouTube audio immediately
  stopInspectorAudio();
  const iframe = document.getElementById('inspector-youtube-iframe');
  if (iframe) {
    iframe.src = '';
  }
}
window.closeQuickInspector = closeQuickInspector;
window.openQuickInspector = openQuickInspector;

// Initialize Inspector Close Handlers
document.addEventListener('DOMContentLoaded', () => {
  const btnCloseInspector = document.getElementById('btn-close-inspector-modal');
  const btnCloseInspectorBottom = document.getElementById('btn-close-inspector-modal-bottom');
  const inspectorModal = document.getElementById('quick-inspector-modal');

  if (btnCloseInspector) btnCloseInspector.addEventListener('click', closeQuickInspector);
  if (btnCloseInspectorBottom) btnCloseInspectorBottom.addEventListener('click', closeQuickInspector);

  if (inspectorModal) {
    inspectorModal.addEventListener('click', (e) => {
      if (e.target === inspectorModal) {
        closeQuickInspector();
      }
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const inspectorModal = document.getElementById('quick-inspector-modal');
      if (inspectorModal && inspectorModal.style.display !== 'none') {
        closeQuickInspector();
      }
    }
  });
});

// Global capture listener for broken image covers (replaces inline onerror without CSP violation)
window.addEventListener('error', (e) => {
  if (e.target && e.target.tagName === 'IMG' && e.target.nextElementSibling) {
    e.target.style.display = 'none';
    e.target.nextElementSibling.style.display = 'flex';
  }
}, true);

