/**
 * Vinyl Stock Manager • Application Controller (js/app.js)
 * Session authentication, view navigation, mobile bar synchronization, event listeners & initialization
 */

function updateForwardAndBackButtons() {
  const hasWants = state.wants && state.wants.length > 0;
  const hasResults = state.groupedSellers && state.groupedSellers.length > 0;
  
  // Forward to results button in wantlist manager
  const btnForwardToResults = document.getElementById('btn-forward-to-results');
  const bottomBtnForwardToResults = document.getElementById('bottom-btn-forward-to-results');
  if (btnForwardToResults) btnForwardToResults.style.display = hasResults ? 'inline-flex' : 'none';
  if (bottomBtnForwardToResults) bottomBtnForwardToResults.style.display = hasResults ? 'inline-flex' : 'none';

  // Resume buttons in wizard
  const resume1 = document.getElementById('wizard-resume-wants-btn-1');
  const resume3 = document.getElementById('wizard-resume-wants-btn-3');
  const text1 = document.getElementById('wizard-resume-wants-text-1');
  const text3 = document.getElementById('wizard-resume-wants-text-3');
  if (resume1) {
    resume1.style.display = hasWants ? 'inline-flex' : 'none';
    if (text1) text1.textContent = t('wizard.resumeList', { n: state.wants.length });
  }
  if (resume3) {
    resume3.style.display = hasWants ? 'inline-flex' : 'none';
    if (text3) text3.textContent = t('wizard.goToList', { n: state.wants.length });
  }

  // Flecha <- del header: sube un nivel (ver getParentView). En la base no aparece.
  const navBackBtn = document.getElementById('nav-back-btn');
  if (navBackBtn) {
    const parent = getParentView(currentAppView, hasWants);
    navBackBtn.style.display = parent ? 'inline-flex' : 'none';
    if (parent) {
      const label = t(VIEW_BACK_LABELS[parent.startsWith('wizard-') ? 'wizard' : parent]);
      navBackBtn.setAttribute('aria-label', label);
      navBackBtn.setAttribute('data-tooltip', label);
    }
  }
}

/*
 * Modelo de navegación (una sola regla para la flecha <-, Escape y el atrás sin historial):
 *   Lista de deseos = la base cuando hay lista (sin flecha).
 *   Resultados      = un nivel arriba de la lista: otra pestaña -> Vendedores -> Lista de deseos.
 *   Bienvenida      = "¿Dónde está tu wishlist?": la base si todavía no hay lista; con lista es un
 *                     desvío para cambiar de dónde sale ("Cambiar origen") y la flecha vuelve a la lista.
 * El atrás/adelante del navegador recorre el historial real (cada pantalla nueva es una entrada).
 */
const VIEW_BACK_LABELS = {
  'results-sellers': 'nav.backToSellers',
  wantlist: 'nav.backToWantlist',
  wizard: 'nav.backToWizard'
};

function getParentView(view, hasWants) {
  if (view.startsWith('results-')) {
    return view === 'results-sellers' || view === 'results-no-results' ? 'wantlist' : 'results-sellers';
  }
  if (view.startsWith('wizard-')) {
    const step = parseInt(view.split('-')[1] || '1', 10);
    if (step > 1) return `wizard-${step - 1}`;
    return hasWants ? 'wantlist' : null;
  }
  return null; // wantlist: la base
}

function navigateToView(viewName, pushHistory = true) {
  closeAllModals();

  const emptyState = document.getElementById('empty-state');
  const wantlistManager = document.getElementById('wantlist-manager');
  const resultsGrid = document.getElementById('results-grid');
  const resultsViewWrapper = document.getElementById('results-view-wrapper');
  const noResultsState = document.getElementById('no-results-state');
  const smartPurchaseCard = document.getElementById('smart-purchase-card');
  const tabNavigation = document.getElementById('tab-navigation');
  const headerNavRow = document.getElementById('header-nav-row');
  const statsView = document.getElementById('stats-view');
  const localView = document.getElementById('local-view');
  const filterToolbar = document.getElementById('filter-toolbar');

  if (viewName.startsWith('wizard')) {
    const stepNum = parseInt(viewName.split('-')[1] || '1', 10);
    if (wantlistManager) wantlistManager.style.display = 'none';
    if (resultsGrid) resultsGrid.style.display = 'none';
    if (resultsViewWrapper) resultsViewWrapper.style.display = 'none';
    if (noResultsState) noResultsState.style.display = 'none';
    if (smartPurchaseCard) smartPurchaseCard.style.display = 'none';
    if (tabNavigation) tabNavigation.style.display = 'none';
    if (headerNavRow) headerNavRow.style.display = 'none';
    if (statsView) statsView.style.display = 'none';
    if (localView) localView.style.display = 'none';
    if (filterToolbar) filterToolbar.style.display = 'none';
    
    if (emptyState) {
      emptyState.style.display = 'flex';
      const choice = document.getElementById('onboard-step-choice');
      const pDiscogs = document.getElementById('onboard-pane-discogs');
      const pSheet = document.getElementById('onboard-pane-sheet');
      if (stepNum === 1) {
        if (choice) choice.style.display = 'flex';
        if (pDiscogs) pDiscogs.style.display = 'none';
        if (pSheet) pSheet.style.display = 'none';
      } else {
        if (choice) choice.style.display = 'none';
        if (pDiscogs) pDiscogs.style.display = 'block';
        if (pSheet) pSheet.style.display = 'none';
      }
      goToWizardStep(stepNum);
    }
    currentAppView = `wizard-${stepNum}`;
  } else if (viewName === 'wantlist') {
    if (emptyState) emptyState.style.display = 'none';
    if (resultsGrid) resultsGrid.style.display = 'none';
    if (resultsViewWrapper) resultsViewWrapper.style.display = 'none';
    if (noResultsState) noResultsState.style.display = 'none';
    if (smartPurchaseCard) smartPurchaseCard.style.display = 'none';
    if (tabNavigation) tabNavigation.style.display = 'none';
    if (headerNavRow) headerNavRow.style.display = 'none';
    if (statsView) statsView.style.display = 'none';
    if (localView) localView.style.display = 'none';
    if (filterToolbar) filterToolbar.style.display = 'none';

    if (wantlistManager) {
      wantlistManager.style.display = 'block';
      renderWantsListInManager();
    }
    currentAppView = 'wantlist';
  } else if (viewName.startsWith('results')) {
    const subTab = viewName.includes('-') ? viewName.split('-')[1] : 'sellers';
    if (emptyState) emptyState.style.display = 'none';
    if (wantlistManager) wantlistManager.style.display = 'none';
    if (tabNavigation) tabNavigation.style.display = 'flex';
    if (headerNavRow) headerNavRow.style.display = 'flex';
    if (filterToolbar) filterToolbar.style.display = 'block';

    switchTab(subTab);
    currentAppView = `results-${subTab}`;
  }

  updateForwardAndBackButtons();

  recordViewInHistory(pushHistory);
}

// Cada pantalla nueva es una entrada del historial; sin push, la entrada actual pasa a ser esta vista
// (así el atrás del navegador siempre sabe a qué vista volver, también la primera).
function recordViewInHistory(push) {
  try {
    const entry = { view: currentAppView };
    if (push) window.history.pushState(entry, '', '');
    else window.history.replaceState(entry, '', '');
  } catch (e) {
    // Ignore in sandboxed environment
  }
}

function handleHierarchicalBack(pushHistory = true) {
  if (closeAllModals()) return;

  const parent = getParentView(currentAppView, Boolean(state.wants && state.wants.length > 0));
  if (!parent) return;
  if (currentAppView.startsWith('results-') && parent.startsWith('results-')) {
    switchTab(parent.split('-')[1], pushHistory);
    return;
  }
  navigateToView(parent, pushHistory);
}

// Note: log(message, type) and logEventCount are declared in elements.js for global availability across all modules.

function updateUserDropdownInfo() {
  const statusBadge = document.getElementById('user-dropdown-status-badge');
  const avatarEl = document.getElementById('user-dropdown-avatar');
  const userText = document.getElementById('user-dropdown-username');
  const subtextEl = document.getElementById('user-dropdown-subtext') || document.getElementById('user-dropdown-method');
  const btnDisconnect = document.getElementById('btn-disconnect-session');
  const btnConnect = document.getElementById('btn-connect-session');
  
  if (state.username) {
    if (statusBadge) {
      statusBadge.textContent = t('account.active');
      statusBadge.className = 'text-[9px] px-1.5 py-0.5 font-bold uppercase tracking-wider bg-emerald-50 text-emerald-800 border border-emerald-300';
    }
    if (avatarEl) {
      avatarEl.textContent = state.username.substring(0, 2).toUpperCase();
      avatarEl.className = 'w-8 h-8 bg-pitch-black text-pure-white flex items-center justify-center font-bold text-xs shrink-0 shadow-xs';
    }
    if (userText) {
      userText.textContent = state.username;
    }
    if (subtextEl) {
      subtextEl.textContent = t('account.connectedSub');
    }
    if (btnDisconnect) {
      btnDisconnect.style.display = 'flex';
    }
    if (btnConnect) {
      btnConnect.style.display = 'none';
    }
  } else {
    if (statusBadge) {
      statusBadge.textContent = t('account.notConnected');
      statusBadge.className = 'text-[9px] px-1.5 py-0.5 font-bold uppercase tracking-wider bg-stone-100 text-stone-700 border border-stone-300';
    }
    if (avatarEl) {
      avatarEl.textContent = '?';
      avatarEl.className = 'w-8 h-8 bg-stone-300 text-stone-700 flex items-center justify-center font-bold text-xs shrink-0 shadow-xs';
    }
    if (userText) {
      userText.textContent = t('account.none');
    }
    if (subtextEl) {
      subtextEl.textContent = t('account.connectToStart');
    }
    if (btnDisconnect) {
      btnDisconnect.style.display = 'none';
    }
    if (btnConnect) {
      btnConnect.style.display = 'flex';
    }
  }
}

// Set user layout as disconnected for testing purposes
function setDisconnectedUser() {
  state.username = '';
  
  if (connectionStatus) {
    connectionStatus.textContent = t('account.disconnected');
    connectionStatus.style.color = '#71717A';
    connectionStatus.className = 'text-[9px] text-muted-graphite bg-stone-100 px-1 font-medium';
  }
  const dot = document.getElementById('connection-status-dot');
  if (dot) {
    dot.className = 'w-1.5 h-1.5 bg-stone-400';
  }
  if (usernameDisplay) {
    usernameDisplay.textContent = t('account.none');
  }
  if (userAvatar) {
    userAvatar.textContent = '?';
    userAvatar.style.background = '#71717A';
  }
  
  updateUserDropdownInfo();
  updateMobileBar();
  
  // Sin cuenta conectada no se puede cargar la lista: el asistente muestra "Conectar con Discogs".
  if (wizardSyncBtn) wizardSyncBtn.disabled = true;
}

// Desconecta la cuenta de Discogs y vuelve al asistente inicial. La sesión se borra acá en el acto;
// el aviso al Worker para que la borre allá sigue en segundo plano (js/infrastructure/discogs-oauth.js).
function disconnectUserSession(showNotification = true) {
  if (DiscogsOAuth.isConnected()) DiscogsOAuth.disconnect();
  state.username = '';
  localStorage.removeItem('discogs_username');
  
  // Clear lists
  state.wants = [];
  state.allListings = [];
  state.groupedSellers = [];
  
  const repo = typeof cacheRepository !== 'undefined' ? cacheRepository : (window.cacheRepository || null);
  if (repo && typeof repo.clearCompletedScan === 'function') {
    repo.clearCompletedScan(state.username || 'default');
  }

  setDisconnectedUser();
  
  // Reset navigation and views to initial choice
  if (emptyState) emptyState.style.display = 'flex';
  if (resultsGrid) resultsGrid.style.display = 'none';
  const resultsViewWrapper = document.getElementById('results-view-wrapper');
  if (resultsViewWrapper) resultsViewWrapper.style.display = 'none';
  const smartCard = document.getElementById('smart-purchase-card');
  if (smartCard) smartCard.style.display = 'none';
  const tabNavigation = document.getElementById('tab-navigation');
  if (tabNavigation) tabNavigation.style.display = 'none';
  const filterToolbar = document.getElementById('filter-toolbar');
  if (filterToolbar) filterToolbar.style.display = 'none';
  const headerNavRow = document.getElementById('header-nav-row');
  if (headerNavRow) headerNavRow.style.display = 'none';
  
  // Reset counters
  animateCounter('metric-wants-count', 0, 0);
  animateCounter('metric-sellers-count', 0, 0);
  animateCounter('metric-matches-count', 0, 0);
  const tickerWants = document.getElementById('ticker-wants-count');
  if (tickerWants) tickerWants.textContent = t('ticker.records', { n: 0 });
  const tickerSellers = document.getElementById('ticker-sellers-count');
  if (tickerSellers) tickerSellers.textContent = '0';
  const tickerMatches = document.getElementById('ticker-matches-count');
  if (tickerMatches) tickerMatches.textContent = '0';
  
  if (typeof window.goToOnboardChoiceStep === 'function') {
    window.goToOnboardChoiceStep();
  }
  
  if (showNotification) {
    showToast(t('account.disconnectedToast'), 'info');
    log(t('account.disconnectedLog'), 'info');
  }
}

// Sync the mobile action bar user badge with current session state
function updateMobileBar() {
  const mobileUsername = document.getElementById('mobile-username');
  const mobileDot = document.getElementById('mobile-status-dot');
  if (mobileUsername) mobileUsername.textContent = state.username || t('account.none');
  if (mobileDot) {
    mobileDot.className = state.username
      ? 'w-1.5 h-1.5 bg-prada-red'
      : 'w-1.5 h-1.5 bg-stone-400';
  }
}

// Set user layout as logged in
function setLoggedInUser(username) {
  state.username = username;
  localStorage.setItem('discogs_username', username);
  
  if (connectionStatus) {
    connectionStatus.textContent = t('account.active');
    connectionStatus.style.color = '#047857';
    connectionStatus.className = 'text-[9px] text-emerald-700 bg-emerald-50 px-1 font-medium';
  }
  const dot = document.getElementById('connection-status-dot');
  if (dot) {
    dot.className = 'w-1.5 h-1.5 bg-prada-red';
  }
  if (usernameDisplay) {
    usernameDisplay.textContent = username;
  }
  if (userAvatar) {
    userAvatar.textContent = username.substring(0, 2).toUpperCase();
    userAvatar.style.background = 'linear-gradient(135deg, var(--color-purple) 0%, var(--color-purple-dark) 100%)';
  }
  loadWantsBtn.disabled = false;
  updateUserDropdownInfo();
  updateMobileBar();
  
  if (wizardNext1Btn) wizardNext1Btn.disabled = false;
  if (wizardSyncBtn) wizardSyncBtn.disabled = false;
}

function goToWizardStep(stepNum) {
  const panes = document.querySelectorAll('.wizard-step-pane');
  if (!panes || panes.length === 0) return;

  // Find current visible pane
  let currentStep = 1;
  for (let i = 1; i <= 3; i++) {
    const pane = document.getElementById(`step-pane-${i}`);
    if (pane && pane.style.display !== 'none' && pane.offsetParent !== null) {
      currentStep = i;
      break;
    }
  }

  // Use Motion system for animated transition
  if (window.Motion && currentStep !== stepNum) {
    window.Motion.goToStep(currentStep, stepNum);
  } else {
    // Fallback: hide all, show target
    panes.forEach(pane => {
      pane.classList.remove('active');
      pane.style.display = 'none';
    });
    const targetPane = document.getElementById(`step-pane-${stepNum}`);
    if (targetPane) {
      targetPane.classList.add('active');
      targetPane.style.display = 'flex';
    }
  }

  // Update indicator dots with animated transitions
  for (let i = 1; i <= 3; i++) {
    const dot = document.getElementById(`dot-${i}`);
    if (dot) {
      if (i < stepNum) {
        dot.classList.add('completed', 'active');
      } else if (i === stepNum) {
        dot.classList.add('active');
        dot.classList.remove('completed');
      } else {
        dot.classList.remove('active', 'completed');
      }
    }
  }
}

// Las ofertas, los envíos de cada oferta y los umbrales de envío gratis se leyeron de Discogs con el país del
// análisis: al cambiar de país solo se recalculan los estimados. Avisa que hay que volver a analizar.
// Agrega el país a un selector de país si no está (Discogs tiene más países que la lista corta de la app).
function ensureCountryOption(select, country) {
  if (!select || !country || [...select.options].some(o => o.value === country)) return;
  const opt = document.createElement('option');
  opt.value = country;
  opt.textContent = shippingCountryLabel(country);
  const other = [...select.options].find(o => o.value === 'Other');
  select.insertBefore(opt, other || null);
}

// Toma el país de envío de la cuenta de Discogs y lo pone como país de la app. Devuelve el país o ''.
async function adoptDiscogsAccountCountry() {
  const first = (state.wants || []).find(w => w && w.id != null);
  const country = await DiscogsAccountCountry.detect({ releaseId: first ? first.id : null });
  if (!country) return '';
  const selects = [buyerCountry, typeof wizardBuyerCountry !== 'undefined' ? wizardBuyerCountry : null, document.getElementById('settings-country')];
  selects.forEach(s => ensureCountryOption(s, country));
  if (buyerCountry && buyerCountry.value !== country) {
    const before = buyerCountry.value;
    buyerCountry.value = country;
    buyerCountry.dispatchEvent(new Event('change', { bubbles: true }));
    if (before) showToast(t('country.fromAccount', { country: shippingCountryLabel(country) }), 'info', 7000);
  }
  return country;
}
window.adoptDiscogsAccountCountry = adoptDiscogsAccountCountry;

function warnIfScanCountryDiffers(newCountry) {
  const account = DiscogsAccountCountry.remembered();
  if (account && newCountry && account.trim().toLowerCase() !== newCountry.trim().toLowerCase()) {
    showToast(t('country.accountDecides', { country: shippingCountryLabel(newCountry), account: shippingCountryLabel(account) }), 'warning', 10000);
    return;
  }
  const scanned = state.scanCountry;
  if (!scanned || !newCountry || !state.allListings || state.allListings.length === 0) return;
  if (scanned.trim().toLowerCase() === newCountry.trim().toLowerCase()) return;
  showToast(t('country.rescanWarning', { country: shippingCountryLabel(newCountry), scanned: shippingCountryLabel(scanned) }), 'warning', 8000);
}
window.warnIfScanCountryDiffers = warnIfScanCountryDiffers;

// Shipping Location destination country update listener
function onLocationChange() {
  const selectedCountry = (buyerCountry ? buyerCountry.value : null) ||
    (typeof wizardBuyerCountry !== 'undefined' && wizardBuyerCountry ? wizardBuyerCountry.value : null) ||
    (typeof state !== 'undefined' && state?.buyerCountry ? state.buyerCountry : null) ||
    localStorage.getItem('buyer_country') ||
    '';
  if (!selectedCountry) return;
  log(t('country.changedLog', { country: selectedCountry }), 'info');

  if (typeof state !== 'undefined' && state) {
    state.buyerCountry = selectedCountry;
  }

  // Synchronize all country selectors
  if (buyerCountry && buyerCountry.value !== selectedCountry) {
    buyerCountry.value = selectedCountry;
  }
  if (wizardBuyerCountry && wizardBuyerCountry.value !== selectedCountry) {
    wizardBuyerCountry.value = selectedCountry;
  }
  const settingsCountry = document.getElementById('settings-country');
  if (settingsCountry && settingsCountry.value !== selectedCountry) {
    settingsCountry.value = selectedCountry;
  }
  localStorage.setItem('buyer_country', selectedCountry);

  // Automatically adapt the currency to the buyer's country
  if (typeof getCurrencyForCountry === 'function') {
    const matchingCurrency = getCurrencyForCountry(selectedCountry);
    const displayCurrencySelect = document.getElementById('display-currency');
    if (displayCurrencySelect && displayCurrencySelect.value !== 'original') {
      displayCurrencySelect.value = matchingCurrency;
      localStorage.setItem('display_currency', matchingCurrency);
      if (typeof state !== 'undefined' && state) {
        state.displayCurrency = matchingCurrency;
      }
      if (typeof window !== 'undefined' && window.appStore && typeof window.appStore.setState === 'function') {
        window.appStore.setState({ displayCurrency: matchingCurrency });
      }
    }
    const settingsCurrency = document.getElementById('settings-currency');
    if (settingsCurrency && settingsCurrency.value !== 'original') {
      settingsCurrency.value = matchingCurrency;
    }
    if (typeof updateSettingsExchangeRateUI === 'function') {
      updateSettingsExchangeRateUI(matchingCurrency);
    }
  }

  if (state.allListings && state.allListings.length > 0) {
    groupListingsBySeller();
    if (typeof saveCompletedScanResults === 'function') {
      saveCompletedScanResults();
    }
    renderResults();
    warnIfScanCountryDiffers(selectedCountry);
  }
  if (typeof calculateAndRenderStats === 'function') {
    calculateAndRenderStats();
  }
}

function checkHardwareAcceleration() {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) {
      showGPUWarningBanner();
      return;
    }

    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugInfo) {
      const renderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '';
      if (/swiftshader|software|llvmpipe|basic render|microsoft basic/i.test(renderer)) {
        showGPUWarningBanner();
      }
    }
  } catch (e) {
    console.warn('GPU Hardware acceleration check skipped:', e);
  }
}

function showGPUWarningBanner() {
  if (localStorage.getItem('dismissed_gpu_warning') === 'true') return;

  const banner = document.createElement('div');
  banner.className = 'gpu-warning-banner';
  banner.innerHTML = `
    <span class="gpu-banner-icon">⚡</span>
    <div class="gpu-banner-text">
      <strong>${t('gpu.title')}</strong>
      <p>${t('gpu.body')}</p>
    </div>
    <button class="gpu-banner-close" title="${t('gpu.close')}">✕</button>
  `;

  document.body.appendChild(banner);
  requestAnimationFrame(() => banner.classList.add('show'));

  const closeBtn = banner.querySelector('.gpu-banner-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      banner.classList.remove('show');
      localStorage.setItem('dismissed_gpu_warning', 'true');
      setTimeout(() => banner.remove(), 400);
    });
  }
}

// ===============================================
// TAB SWITCHING FUNCTION
// ===============================================

function switchTab(tabName, pushHistory = false) {
  state.currentTab = tabName;
  currentAppView = `results-${tabName}`;
  updateForwardAndBackButtons();
  const tabBtnSellers = document.getElementById('tab-btn-sellers');
  const tabBtnLocal = document.getElementById('tab-btn-local');
  const tabBtnStats = document.getElementById('tab-btn-stats');
  const btnBackToWants = document.getElementById('btn-back-to-wants');
  const resultsGrid = document.getElementById('results-grid');
  const statsView = document.getElementById('stats-view');
  const localView = document.getElementById('local-view');
  const smartPurchaseCard = document.getElementById('smart-purchase-card');

  // Update button active styling
  const buttons = [
    { name: 'sellers', el: tabBtnSellers },
    { name: 'local', el: tabBtnLocal },
    { name: 'stats', el: tabBtnStats }
  ];

  let activeBtnEl = null;

  buttons.forEach(({ name, el }) => {
    if (!el) return;
    const isActive = tabName === name;
    el.classList.toggle('active', isActive);
    if (isActive) {
      activeBtnEl = el;
      el.className = 'bg-prada-blue-night text-pure-white px-4 py-1.5 font-semibold border-b-2 border-prada-red tracking-wider cursor-pointer';
    } else {
      el.className = 'px-4 py-1.5 text-muted-graphite hover:text-pitch-black hover:border-hairline-dark border border-transparent transition-all font-medium cursor-pointer';
    }
  });

  if (btnBackToWants) {
    btnBackToWants.className = 'px-4 py-2 text-muted-graphite hover:text-pitch-black hover:border-hairline-dark border border-transparent transition-all font-semibold cursor-pointer';
    btnBackToWants.classList.remove('active');
  }

  // Update animated motion indicator position immediately
  if (activeBtnEl) {
    requestAnimationFrame(() => {
      if (typeof motionMoveTabIndicator === 'function') {
        motionMoveTabIndicator(activeBtnEl);
      } else if (window.Motion && typeof window.Motion.moveTabIndicator === 'function') {
        window.Motion.moveTabIndicator(activeBtnEl);
      }
    });
  }

  if (resultsGrid) {
    resultsGrid.style.display = tabName === 'sellers' ? 'flex' : 'none';
    if (tabName === 'sellers') {
      resultsGrid.classList.remove('scroll-reveal');
      resultsGrid.classList.add('visible');
      resultsGrid.style.opacity = '1';
    }
  }
  const resultsViewWrapper = document.getElementById('results-view-wrapper');
  if (resultsViewWrapper) {
    resultsViewWrapper.style.display = tabName === 'sellers' ? 'flex' : 'none';
  }
  if (smartPurchaseCard) smartPurchaseCard.style.display = tabName === 'sellers' ? 'block' : 'none';
  if (statsView) {
    statsView.style.display = tabName === 'stats' ? 'flex' : 'none';
    if (tabName === 'stats') {
      statsView.classList.remove('scroll-reveal');
      statsView.classList.add('visible');
      statsView.style.opacity = '1';
    }
  }
  if (localView) {
    localView.style.display = tabName === 'local' ? 'block' : 'none';
    if (tabName === 'local') {
      localView.classList.remove('scroll-reveal');
      localView.classList.add('visible');
      localView.style.opacity = '1';
    }
  }

  if (tabName === 'stats' && typeof calculateAndRenderStats === 'function') {
    calculateAndRenderStats();
  }
  if (tabName === 'local' && typeof renderLocalMatches === 'function') {
    renderLocalMatches();
  }

  if (pushHistory) {
    try {
      window.history.pushState({ view: `results-${tabName}` }, '', '');
    } catch (e) {}
  }
}

function checkUrlHashAction() {
  const hash = (window.location.hash || '').toLowerCase();
  if (hash === '#local') {
    switchTab('local');
  } else if (hash === '#stats') {
    switchTab('stats');
  }
}
window.addEventListener('hashchange', checkUrlHashAction);
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', checkUrlHashAction);
} else {
  setTimeout(checkUrlHashAction, 200);
}

// Position the account dropdown using fixed coordinates computed from the user card's
// bounding rect. This ensures the panel is never clipped by any parent overflow

// Análisis completo guardado para ese usuario, si existe y tiene menos de 48 h (si no, null).
async function getSavedCompletedScan(savedUser) {
  try {
    const repo = typeof cacheRepository !== 'undefined' ? cacheRepository : (window.cacheRepository || null);
    let data = null;
    if (repo && typeof repo.getCompletedScan === 'function') {
      data = await repo.getCompletedScan(savedUser);
    } else if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      const storageKey = `discogs_completed_scan_${encodeURIComponent((savedUser || 'default').toLowerCase())}`;
      data = await new Promise(r => chrome.storage.local.get([storageKey, 'discogs_completed_scan_last'], res => r(res ? (res[storageKey] || res['discogs_completed_scan_last']) : null)));
    }

    if (!data || !Array.isArray(data.groupedSellers) || data.groupedSellers.length === 0) {
      return false;
    }

    // Verify age (valid for 48 hours)
    const ageHours = (Date.now() - (data.timestamp || 0)) / (1000 * 60 * 60);
    if (ageHours > 48) {
      console.log(`[ScanPersistence] Análisis previo expirado (${ageHours.toFixed(1)} horas)`);
      return null;
    }
    return data;
  } catch (err) {
    console.warn('Error reading completed scan:', err);
    return null;
  }
}

// Antigüedad legible del análisis guardado: "35 min" y "14 dic, 18:20 hs".
function describeSavedScanAge(timestamp) {
  const diffMin = Math.round((Date.now() - (timestamp || Date.now())) / 60000);
  const ageStr = diffMin < 1 ? t('age.underMinute') : (diffMin < 60 ? t('age.minutes', { n: diffMin }) : (diffMin < 120 ? t('age.hour') : t('age.hours', { n: Math.round(diffMin / 60) })));
  const scanDate = new Date(timestamp || Date.now());
  const dateFormatted = scanDate.toLocaleDateString(I18n.locale(), { day: 'numeric', month: 'short' }).replace('.', '');
  const timeFormatted = scanDate.toLocaleTimeString(I18n.locale(), { hour: '2-digit', minute: '2-digit', hour12: false });
  return { ageStr, fullTimeStr: t('age.dateTime', { date: dateFormatted, time: timeFormatted }) };
}

// Restaura el análisis guardado (el que se pasa, o el que haya guardado). Devuelve si lo restauró.
async function restoreCompletedScanIfAvailable(savedUser, savedData = null) {
  try {
    const data = savedData || await getSavedCompletedScan(savedUser);
    if (!data) return false;

    const { ageStr, fullTimeStr } = describeSavedScanAge(data.timestamp);

    console.log(`[ScanPersistence] Restaurando análisis previo para ${savedUser}: ${data.groupedSellers.length} vendedores (guardado hace ${ageStr}).`);

    // 1. Pantalla de restauración sola (sin resultados ni filtros asomando), con pasos que se van tildando.
    const loadingScreen = document.getElementById('cache-restoration-loading-screen');
    ['empty-state', 'wantlist-manager', 'results-view-wrapper'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.style.display = 'none';
    });
    hideRestoredScanStrip(true);
    document.body.classList.add('is-restoring');

    if (loadingScreen) {
      const ageSubtitle = document.getElementById('cache-restore-age-subtitle');
      const sellersMetric = document.getElementById('cache-restore-sellers-metric');
      const matchesMetric = document.getElementById('cache-restore-matches-metric');
      const timeMetric = document.getElementById('cache-restore-time-metric');
      if (ageSubtitle) ageSubtitle.textContent = t('restore.savedAgo', { age: ageStr, date: fullTimeStr });
      if (sellersMetric) sellersMetric.textContent = I18n.formatNumber(data.groupedSellers.length);
      if (matchesMetric) matchesMetric.textContent = t('common.listings', { n: (data.allListings || []).length });
      if (timeMetric) timeMetric.textContent = t('age.ago', { age: ageStr });
      setRestoreStep(0);
      loadingScreen.style.display = 'flex';
      loadingScreen.style.opacity = '1';
    }

    // Paso 1: cargar los datos guardados en el estado.
    await advanceRestoreStep(0, () => {
      state.allListings = data.allListings || [];
      state.scanCountry = data.scanCountry || null;
      if (data.buyerCountry) {
        state.buyerCountry = data.buyerCountry;
        if (buyerCountry) buyerCountry.value = data.buyerCountry;
        if (wizardBuyerCountry) wizardBuyerCountry.value = data.buyerCountry;
      }
      if (Array.isArray(data.wants) && data.wants.length > 0) {
        state.wants = cacheRepository.restorePriorityFlags(state.username || data.username, data.wants);
      }
    });

    // Paso 2: reagrupar vendedores para el país del comprador y habilitar filtros.
    await advanceRestoreStep(1, () => {
      if (typeof groupListingsBySeller === 'function' && state.allListings.length > 0) {
        groupListingsBySeller();
      } else {
        state.groupedSellers = data.groupedSellers || [];
      }
      if (typeof populateCountryFilter === 'function') {
        populateCountryFilter();
      }
      if (metricWantsCount) metricWantsCount.textContent = state.wants ? state.wants.length : (data.wantsCount || 0);
      if (metricSellersCount) metricSellersCount.textContent = state.groupedSellers.length;
      if (metricMatchesCount) metricMatchesCount.textContent = state.allListings.length;
      toggleFiltersState(true);
    });

    // Paso 3: envíos, compra inteligente y ranking.
    await advanceRestoreStep(2, () => renderResults());

    finishRestoreSteps();
    await restoreMotionDelay(150);

    if (loadingScreen) {
      loadingScreen.style.opacity = '0';
      await restoreMotionDelay(200);
      loadingScreen.style.display = 'none';
    }
    document.body.classList.remove('is-restoring');

    navigateToView('results-sellers', false);
    revealRestoredResults();
    showRestoredScanStrip({
      dateText: fullTimeStr,
      ageText: ageStr,
      sellers: state.groupedSellers.length,
      offers: state.allListings.length
    });
    log(t('restore.doneLog', { shops: data.groupedSellers.length, age: ageStr, date: fullTimeStr }), 'success');

    return true;
  } catch (err) {
    console.warn('Error restoring completed scan:', err);
    const loadingScreen = document.getElementById('cache-restoration-loading-screen');
    if (loadingScreen) loadingScreen.style.display = 'none';
    document.body.classList.remove('is-restoring');
    return false;
  }
}
window.restoreCompletedScanIfAvailable = restoreCompletedScanIfAvailable;
window.getSavedCompletedScan = getSavedCompletedScan;

// Initialize Application and detect user session
async function initApp() {
  log('Iniciando Discogs Wishlist Matcher...');
  
  // Check GPU Hardware Acceleration
  checkHardwareAcceleration();
  
  // Lock filters initially until results exist
  toggleFiltersState(false);
  updatePriorityFilterUI();
  
  // Ensure onboarding wizard / empty state is visible on init
  if (emptyState) emptyState.style.display = 'flex';
  if (typeof goToWizardStep === 'function') goToWizardStep(1);
  
  // Load saved shipping destination country (force selection if none saved)
  const savedCountry = localStorage.getItem('buyer_country') || '';
  if (buyerCountry) buyerCountry.value = savedCountry;
  if (wizardBuyerCountry) {
    wizardBuyerCountry.value = savedCountry;
    if (!savedCountry) {
      wizardBuyerCountry.closest('.border')?.classList.add('border-prada-red', 'ring-2', 'ring-prada-red/30');
    }
  }
  if (typeof state !== 'undefined' && state) {
    state.buyerCountry = savedCountry || null;
  }
  
  // Check for interrupted scan session
  checkScanSession();
  
  try {
    // La cuenta es la conectada con "Conectar con Discogs" (js/infrastructure/discogs-oauth.js).
    if (DiscogsOAuth.isConnected()) {
      setLoggedInUser(DiscogsOAuth.getUsername());
    } else {
      setDisconnectedUser();
    }
    // Load saved wants cache if available for this user
    const savedUser = state.username || localStorage.getItem('discogs_username');
    if (savedUser && (!state.wants || state.wants.length === 0)) {
      try {
        const cached = localStorage.getItem(`discogs_wants_cache_${savedUser.toLowerCase()}`);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            state.wants = cacheRepository.restorePriorityFlags(savedUser, parsed);
            if (metricWantsCount) metricWantsCount.textContent = state.wants.length;
            updateWantsTicker();
            log(t('restore.wantsLog', { n: state.wants.length, user: savedUser }), 'info');
          }
        }
      } catch (e) {
        console.warn('Error reading saved wants cache:', e);
      }
    }

    updateForwardAndBackButtons();
    if (!window.history.state) recordViewInHistory(false);

    // Si hay un análisis completo guardado, se ofrece restaurarlo (no se restaura solo: lo elige el usuario).
    // Mientras se ofrece, se muestra solo la oferta: la lista de deseos (para marcar favoritos) aparece si
    // elige "Ahora no". Sin análisis guardado, la lista aparece directamente.
    const hasWants = Boolean(state.wants && state.wants.length > 0);
    const emptyState = document.getElementById('empty-state');
    if (hasWants && emptyState) emptyState.style.display = 'none'; // ni el inicio mientras se busca el guardado
    const showStartView = () => {
      if (hasWants) showWantlistManager(false);
      else if (emptyState) emptyState.style.display = 'flex';
    };
    const savedScan = await getSavedCompletedScan(savedUser);
    if (savedScan) {
      const { ageStr, fullTimeStr } = describeSavedScanAge(savedScan.timestamp);
      showRestoreOffer({
        dateText: fullTimeStr,
        ageText: ageStr,
        sellers: savedScan.groupedSellers.length,
        offers: (savedScan.allListings || []).length,
        alone: hasWants
      }, async () => {
        // Si no se pudo restaurar, no queda la pantalla vacía: vuelve al inicio.
        if (!await restoreCompletedScanIfAvailable(savedUser, savedScan)) showStartView();
      }, showStartView);
    } else if (hasWants) {
      showWantlistManager(false);
    }
  } catch (error) {
    console.error('Session detection error:', error);
    setDisconnectedUser();
  }
}

// Write message to dashboard log section & live ticker

document.addEventListener('DOMContentLoaded', () => {
  initApp();
  
  // Bindings por área (etapa 3.4): ui/bindings-navigation.js, ui/bindings-tools.js, ui/bindings-scan.js.
  // El orden es el original y importa (p. ej. bindFilters restaura valores guardados antes de conectar eventos).
  bindMobileMenuAndTabs();
  bindMainControls();
  bindLoggerPanel();
  bindUserMenu();
  bindExportModal();
  bindLocalSheetModal();
  bindSettingsModal();
  bindWizard();
  bindOnboardingChoice();
  bindBackNavigation();
  bindModalDismiss();
  bindCountrySelectors();
  bindWantlistManagerAndScan();
  bindFilters();
  bindPrivateWantlistModal();
});

// Intercept all target="_blank" links and open them via chrome.tabs.create (necessary for Chrome extension panels/popups)
document.addEventListener('click', (e) => {
  const link = e.target.closest('a');
  if (link && link.getAttribute('target') === '_blank') {
    const url = link.getAttribute('href');
    if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
      e.preventDefault();
      if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.create) {
        chrome.tabs.create({ url: url });
      } else {
        window.open(url, '_blank');
      }
    }
    return;
  }

  // Handle "Volver a Vendedores" button in wantlist stats & local views
  const backToSellersBtn = e.target.closest('.btn-back-to-sellers');
  if (backToSellersBtn) {
    e.preventDefault();
    switchTab('sellers');
    return;
  }

  // Handle Not-for-sale filtering tabs in Wantlist Stats view
  const notForSaleTab = e.target.closest('.not-for-sale-tab-btn');
  if (notForSaleTab) {
    e.preventDefault();
    const filter = notForSaleTab.getAttribute('data-filter');
    const container = notForSaleTab.closest('.stats-card-rich') || notForSaleTab.closest('#stats-not-for-sale-card');
    if (container) {
      container.querySelectorAll('.not-for-sale-tab-btn').forEach(btn => btn.classList.remove('active'));
      notForSaleTab.classList.add('active');
      const rows = container.querySelectorAll('.not-for-sale-row');
      let visibleCount = 0;
      rows.forEach(row => {
        const cat = row.getAttribute('data-category');
        if (filter === 'all' || filter === cat) {
          row.style.setProperty('display', 'flex', 'important');
          row.classList.remove('is-hidden');
          visibleCount++;
        } else {
          row.style.setProperty('display', 'none', 'important');
          row.classList.add('is-hidden');
        }
      });
      const emptyTabEl = container.querySelector('#not-for-sale-empty-tab');
      if (emptyTabEl) {
        if (visibleCount === 0) {
          emptyTabEl.style.display = 'block';
          emptyTabEl.innerHTML = filter === 'blocked'
            ? t('nfs.emptyBlockedGeneric')
            : t('nfs.emptyCategory');
        } else {
          emptyTabEl.style.display = 'none';
        }
      }
    }
    return;
  }

  // Handle Accordion clicks for Consolidated Smart Purchase candidates
  const header = e.target.closest('.smart-candidate-header');
  if (header) {
    const card = header.closest('.smart-candidate-card');
    if (card) {
      const container = card.closest('.smart-candidates-stack');
      // Collapse all other candidates in this stack
      container.querySelectorAll('.smart-candidate-card').forEach(sibling => {
        if (sibling !== card) {
          sibling.classList.remove('active');
        }
      });
      // Toggle the clicked one
      card.classList.toggle('active');
    }
  }
});

window.navigateToView = navigateToView;
window.switchTab = switchTab;
window.updateForwardAndBackButtons = updateForwardAndBackButtons;
window.updateUserDropdownInfo = updateUserDropdownInfo;
window.disconnectUserSession = disconnectUserSession;
