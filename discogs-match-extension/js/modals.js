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
    document.getElementById('settings-modal')
  ];
  let closedAny = false;
  modals.forEach(m => {
    if (m && (m.style.display === 'flex' || m.style.display === 'block')) {
      m.style.display = 'none';
      closedAny = true;
    }
  });

  const help = document.querySelector('dialog[open]'); // js/ui/recos-help.js
  if (help) { help.close(); closedAny = true; }

  if (document.getElementById('quick-inspector-modal').style.display === 'flex') closedAny = true;
  closeQuickInspector();

  return closedAny;
}

// ==========================================
// EXPORT FOR GOOGLE SHEETS / EXCEL FUNCTIONS
// ==========================================

// scope 'offers': desde el listado de tiendas, viene marcado exportar las ofertas.
function openExportSheetsModal(scope) {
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
  
  const wanted = scope === 'offers' && offersCount > 0 ? 'offers' : 'all';
  document.querySelectorAll('input[name="export-scope"]').forEach(r => { r.checked = r.value === wanted; });
  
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

  updateSettingsExchangeRateUI(settingsRateCurrency());
  document.getElementById('settings-tour').hidden = !FirstTour.available();

  modal.style.display = 'flex';
  modal.classList.add('open');

}

// Moneda de la cotización que se edita en Ajustes: la elegida en el menú ⚙, o la del país si se ven precios originales.
function settingsRateCurrency() {
  const shown = document.getElementById('display-currency').value;
  return shown === 'original' ? getCurrencyForCountry(resolveBuyerCountry()) : shown;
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
  updateSettingsExchangeRateUI(settingsRateCurrency());
});

// Llegaron las cotizaciones del día: precios y Ajustes (si está abierto) se vuelven a dibujar.
window.addEventListener('vsm:rates-updated', () => {
  const modal = document.getElementById('settings-modal');
  if (modal && modal.classList.contains('open')) {
    const input = document.getElementById('settings-rate-uyu');
    // Si estás escribiendo una cotización, no se la cambia.
    if (document.activeElement !== input) updateSettingsExchangeRateUI(settingsRateCurrency());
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

  // Custom Exchange Rate for the active currency
  const rateInput = document.getElementById('settings-rate-uyu');
  if (rateInput && !rateInput.disabled) {
    const val = parseFloat(rateInput.value);
    const activeCode = settingsRateCurrency();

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

  // Re-render results if any
  if (typeof state !== 'undefined' && state.groupedSellers && state.groupedSellers.length > 0) {
    if (typeof renderResults === 'function') renderResults();
    if (typeof calculateAndRenderStats === 'function') calculateAndRenderStats();
  }

  confirmSettingsSaved();
}

// "Borrar datos guardados" (menú): borra también el último análisis guardado, así que pregunta antes.
async function clearScanCacheAction() {
  if (await appConfirm(t('cache.confirm'), { confirmLabel: t('cache.confirmYes'), danger: true })) clearScanCache();
}

// Rehace los resultados con los ajustes de ahora (al restablecerlos o deshacerlo).
function repaintAfterSettings() {
  if (state.allListings && state.allListings.length > 0) {
    groupListingsBySeller();
    saveCompletedScanResults();
  }
  if (state.groupedSellers && state.groupedSellers.length > 0) {
    renderResults();
    calculateAndRenderStats();
  }
}

function resetDefaultSettingsAction() {
  const restore = snapshotSettings(); // js/ui/settings-undo.js
  localStorage.removeItem('use_scan_cache');
  localStorage.removeItem('remember_scan_cache_choice');
  localStorage.removeItem('filter_min_matches');
  localStorage.removeItem('filter_min_condition');
  localStorage.removeItem('filter_min_rating');
  localStorage.removeItem('custom_uyu_rate');
  // Cotizaciones puestas a mano, de cualquier moneda (antes solo se borraba la de pesos uruguayos).
  Object.keys(localStorage).filter(k => /^(custom_)?rate_[A-Z]{3}$/.test(k)).forEach(k => localStorage.removeItem(k));
  localStorage.removeItem('wants_grid_density');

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

  const filterMinMatchesEl = document.getElementById('filter-min-matches');
  if (filterMinMatchesEl) filterMinMatchesEl.value = '2';

  const filterMinCondEl = document.getElementById('filter-min-condition');
  if (filterMinCondEl) filterMinCondEl.value = 'VG+';

  const filterRatingEl = document.getElementById('filter-rating');
  if (filterRatingEl) filterRatingEl.value = '99';

  // Moneda del país del comprador, guardada: antes ponía dólares y al recargar aparecía otra.
  const currency = getCurrencyForCountry(resolveBuyerCountry()) || 'USD';
  localStorage.setItem('display_currency', currency);

  // El país no es una preferencia de filtro: restablecer los ajustes no lo cambia (antes lo pasaba a Uruguay).

  const displayCurrEl = document.getElementById('display-currency');
  if (displayCurrEl) displayCurrEl.value = currency;
  if (typeof state !== 'undefined' && state) {
    state.displayCurrency = currency;
  }
  if (typeof window !== 'undefined' && window.appStore && typeof window.appStore.setState === 'function') {
    window.appStore.setState({ displayCurrency: currency });
  }

  if (typeof updateSettingsExchangeRateUI === 'function') {
    updateSettingsExchangeRateUI(currency);
  }

  setGridDensity('compact');

  repaintAfterSettings();
  offerSettingsUndo(restore);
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
    const { rating, ratingCount } = FilterEngine.shopRating(l);
    return [
      l.sellerName || '', l.shipsFrom || '', rating !== null ? `${rating}%` : ratingCount === 0 ? t('shop.noRatings') : '',
      want.artist || '', want.title || l.title || '', l.mediaCondition || '', l.sleeveCondition || '',
      ListingPrice.isUsable(l) ? money(l.priceVal) : '', shipping, l.currency || '', discogsOfferUrl(l)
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
  const dateStr = new Date().toLocaleDateString('sv-SE'); // AAAA-MM-DD con la fecha de acá, no la de Greenwich
  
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

// Clave de traducción de cada estado Goldmine (textos en js/locales: grade.* para el disco, grade.sleeve.* para la funda;
// resumen de la guía de Discogs: support.discogs.com, "How To Grade Items").
const GOLDMINE_DESCRIPTIONS = { 'M': 'M', 'NM': 'NM', 'VG+': 'VGp', 'VG': 'VG', 'G+': 'Gp', 'G': 'G', 'F': 'F', 'P': 'P' };

// Descripción de un estado de Discogs ("Near Mint (NM or M-)", "Generic", ...). El grado sale de
// DiscogsParser.gradeFromText (el mismo que usa el escaneo): antes se buscaban letras sueltas en el texto y
// "Near Mint" caía en Mint (por la M) y una funda "Generic" en Good (por la G).
function goldmineDescription(cond, isSleeve = false) {
  const text = String(cond || '');
  if (/Generic/i.test(text)) return t('grade.generic');
  if (/No Cover/i.test(text)) return t('grade.noCover');
  if (/Not Graded/i.test(text)) return t('grade.notGraded');
  const grade = GOLDMINE_DESCRIPTIONS[DiscogsParser.gradeFromText(text)];
  return grade ? t((isSleeve ? 'grade.sleeve.' : 'grade.') + grade) : t('grade.reported', { text });
}

const inspectorReleaseCache = new Map();


async function openQuickInspector(sellerName, releaseId, listingId = null) {
  const modal = document.getElementById('quick-inspector-modal');
  if (!modal) return;
  if (modal.style.display !== 'flex') rememberRecordOrigin(document.activeElement); // js/ui/record-origin.js

  // 1. La copia que se muestra (js/ui/inspector-copy.js); null si nadie lo vende
  const copy = inspectorCopy(sellerName, releaseId, listingId);
  const listing = copy && copy.listing;

  // 2. Look up wantlist metadata
  const wantInfo = (state.wants || []).find(w => String(w.id) === String(releaseId)) || recommendedRecord(releaseId) || {};

  // Resolve Title, Artist, Image, Year, Label
  const title = wantInfo.title || listing?.releaseTitle || listing?.title || t('inspector.untitled');
  const artist = wantInfo.artist || listing?.releaseArtist || listing?.artist || t('inspector.unknownArtist');
  const rawCover = wantInfo.image || wantInfo.cover || listing?.image || '';
  const coverUrl = typeof upgradeDiscogsImageUrl === 'function' ? upgradeDiscogsImageUrl(rawCover) : rawCover;
  const year = wantInfo.year || listing?.year || '';
  const formats = wantInfo.formats || '';
  const labels = (wantInfo.labels || [wantInfo.label, wantInfo.catno].filter(Boolean).join(' ')).replace(/ • /g, ', ');

  // Populate basic header
  const coverEl = document.getElementById('inspector-cover-img');
  document.getElementById('inspector-release-title').textContent = title;
  document.getElementById('inspector-release-artist').textContent = artist;
  document.getElementById('inspector-release-meta').textContent = [year, formats, labels].filter(Boolean).join(', ');
  coverEl.src = coverUrl;
  coverEl.style.display = coverUrl ? 'block' : 'none';
  document.getElementById('inspector-cover-placeholder').style.display = coverUrl ? 'none' : 'flex';

  showInspectorCopy(releaseId, copy);
  showInspectorSalesHistory(releaseId, listing);
  showInspectorSellers(releaseId, listing);
  showInspectorReco(releaseId);

  // Render initial Genres & Styles from wantInfo if already present
  renderInspectorGenres(wantInfo.genres, wantInfo.styles);
  showInspectorPlayerNote('headphones', t('inspector.searchingTracks'));
  document.getElementById('inspector-videos').hidden = true;
  document.getElementById('inspector-videos').open = false;
  document.getElementById('inspector-yt-search-btn').href = ReleaseTracks.searchLinks({ releaseId, artist, title }).youtube;

  // La lista de temas es la del disco anterior hasta que llegan los detalles de este.
  const tracklistBox = document.getElementById('inspector-tracklist');
  document.getElementById('inspector-artists').textContent = '';
  if (tracklistBox) { tracklistBox.hidden = true; tracklistBox.dataset.releaseId = ''; }
  InspectorPlayer.open(releaseId);

  // Se abre desde arriba y con el foco adentro
  modal.style.display = 'flex';
  modal.querySelector('.record__body').scrollTop = 0;
  modal.querySelector('.record').focus({ preventScroll: true });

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
    const label = [r.position, [r.artist, r.title].filter(Boolean).join(' - ')].filter(Boolean).join(' ');
    const inner = `<span class="tracklist-box__pos">${escapeHTML(r.position)}</span>
        <span class="tracklist-box__name">${escapeHTML(r.title)}${r.artist ? `<span class="tracklist-box__by">${escapeHTML(r.artist)}</span>` : ''}</span>
        <span class="tracklist-box__dur">${escapeHTML(r.duration)}</span>`;
    const cls = 'tracklist-box__row' + (r.sub ? ' is-sub' : '');
    const li = r.sub ? '<li class="is-part">' : '<li>';
    const copy = trackCopyButtonHTML(r);
    if (r.apple) {
      return `${li}<button type="button" class="${cls}" data-audio="${escapeHTML(r.apple)}" data-video-title="${escapeHTML(label)}" aria-label="${escapeHTML(t('tracklist.playApple', { track: label }))}" data-tooltip="${escapeHTML(t('tracklist.appleTip'))}" data-tooltip-pos="top">
        <span class="material-symbols-outlined tracklist-box__icon" aria-hidden="true">play_arrow</span>${inner}<span class="tracklist-box__apple">${escapeHTML(t('player.appleTag'))}</span></button>${copy}</li>`;
    }
    if (!r.videoId) {
      return `${li}<div class="${cls}" data-tooltip="${escapeHTML(t('tracklist.noVideo'))}" data-tooltip-pos="top">
        <span class="material-symbols-outlined tracklist-box__icon is-off" aria-hidden="true">music_off</span>${inner}</div>${copy}</li>`;
    }
    return `${li}<button type="button" class="${cls}" data-video-id="${escapeHTML(r.videoId)}" data-video-title="${escapeHTML(label)}" aria-label="${escapeHTML(t('tracklist.play', { track: label }))}">
        <span class="material-symbols-outlined tracklist-box__icon" aria-hidden="true">play_arrow</span>${inner}</button>${copy}</li>`;
  }).join('');
  box.hidden = false;
  InspectorPlayer.markTrack();
}

document.addEventListener('click', (e) => {
  const row = e.target.closest('#inspector-tracklist button.tracklist-box__row, #inspector-videos-list button');
  if (row && row.dataset.audio) InspectorPlayer.playAudio(row.dataset.audio, row.dataset.videoTitle);
  else if (row) InspectorPlayer.playVideo(row.dataset.videoId, row.dataset.videoTitle);
});

function renderInspectorGenres(genres = [], styles = []) {
  document.getElementById('inspector-genres-container').textContent = [genres, styles].filter(Array.isArray).flat().join(', ');
}

// Lo que dice el recuadro del video cuando no hay video sonando. Los textos vienen de t() o ya escapados.
function showInspectorPlayerNote(icon, message, more = '') {
  const placeholder = document.getElementById('inspector-player-placeholder');
  placeholder.style.display = 'flex';
  placeholder.innerHTML = `<span class="material-symbols-outlined" aria-hidden="true">${icon}</span><b>${message}</b>${more}`;
}

function inspectorVideoRowHTML(v, i) {
  const title = escapeHTML(v.title || t('inspector.trackN', { i: i + 1 }));
  const duration = v.duration ? `<span>${Math.floor(v.duration / 60)}:${String(v.duration % 60).padStart(2, '0')}</span>` : '';
  return `<li><button type="button" class="btn-select-video" data-video-id="${escapeHTML(extractYouTubeId(v.uri))}" data-video-title="${title}"><span>${title}</span>${duration}</button></li>`;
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
  if (!InspectorPlayer.isOpen(releaseId)) return; // se cerró, o se abrió otro disco, mientras llegaban los datos

  // Update Genres & Styles from release
  if (releaseData) {
    renderInspectorGenres(releaseData.genres, releaseData.styles);
    document.getElementById('inspector-artists').textContent = trackArtistsText(releaseData); // js/ui/track-copy.js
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

  const videos = (releaseData && Array.isArray(releaseData.videos)) ? releaseData.videos : [];
  document.getElementById('inspector-videos').hidden = videos.length === 0;
  if (videos.length > 0) {
    // Plegada si los temas ya se escuchan desde su lista; si ninguno tiene video y hay para elegir, abierta.
    const box = document.getElementById('inspector-videos');
    box.open = videos.length > 1 && !document.querySelector('#inspector-tracklist [data-video-id]');
    box.querySelector('summary span').textContent = t('inspector.videos', { n: videos.length });
    document.getElementById('inspector-videos-list').innerHTML = videos.map(inspectorVideoRowHTML).join('');
  } else {
    // Sin videos, o Discogs no respondió (no es lo mismo: lo segundo se arregla reintentando).
    const failed = !releaseData;
    showInspectorPlayerNote(failed ? 'cloud_off' : 'music_off', t(failed ? 'inspector.discogsFailed' : 'player.noVideos'),
      `<span>${t(failed ? 'inspector.checkConnection' : 'inspector.noVideosEdition')}</span>`);
  }
  InspectorPlayer.autoplay(videos, `${artist} - ${title}`);
}

// point: false si al cerrarlo te vas a otro lado.
function closeQuickInspector({ point = true } = {}) {
  const modal = document.getElementById('quick-inspector-modal');
  if (modal) {
    modal.style.display = 'none';
  }
  returnToRecordOrigin(point);
  InspectorPlayer.close();
}
window.closeQuickInspector = closeQuickInspector;
window.openQuickInspector = openQuickInspector;

// Initialize Inspector Close Handlers
document.addEventListener('DOMContentLoaded', () => {
  const btnCloseInspector = document.getElementById('btn-close-inspector-modal');
  const inspectorModal = document.getElementById('quick-inspector-modal');

  if (btnCloseInspector) btnCloseInspector.addEventListener('click', closeQuickInspector);

  if (inspectorModal) {
    inspectorModal.addEventListener('click', (e) => {
      if (e.target === inspectorModal) {
        closeQuickInspector();
      }
    });
  }

  // Escape lo cierra closeAllModals (bindings-navigation.js). Tab da la vuelta adentro del detalle.
  inspectorModal.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const stops = [...inspectorModal.querySelectorAll('button:not(:disabled), a[href], input, summary')].filter(el => el.checkVisibility());
    const first = stops[0], last = stops[stops.length - 1];
    const atEdge = e.shiftKey ? e.target === first || e.target.matches('.record') : e.target === last;
    if (!atEdge) return;
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  });
});

// Global capture listener for broken image covers (replaces inline onerror without CSP violation)
window.addEventListener('error', (e) => {
  if (e.target && e.target.tagName === 'IMG' && e.target.nextElementSibling) {
    e.target.style.display = 'none';
    e.target.nextElementSibling.style.display = 'flex';
  }
}, true);

