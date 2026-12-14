/**
 * Vinyl Stock Manager • ui/bindings-navigation.js
 * Bindings de navegación: menú, pestañas, wizard, onboarding, volver, modales y país.
 * Extraído del DOMContentLoaded de app.js en la etapa 3.4, sin cambios de comportamiento
 * (inventario de listeners en test/characterization/__snapshots__/appBindings.json).
 * app.js llama a estas funciones al cargar, en el orden original.
 */

// Menú móvil y pestañas de resultados.
function bindMobileMenuAndTabs() {
  // Mobile Menu Toggle
  const mobileMenuToggleBtn = document.getElementById('mobile-menu-toggle-btn');
  const sidebarEl = document.getElementById('sidebar');
  if (mobileMenuToggleBtn && sidebarEl) {
    mobileMenuToggleBtn.addEventListener('click', () => {
      sidebarEl.classList.toggle('hidden');
      sidebarEl.classList.toggle('flex');
    });
  }

  // Tab Navigation switching
  const tabBtnSellers = document.getElementById('tab-btn-sellers');
  const tabBtnLocal = document.getElementById('tab-btn-local');
  const tabBtnStats = document.getElementById('tab-btn-stats');
  const tabBtnCollection = document.getElementById('tab-btn-collection');
  if (tabBtnSellers) tabBtnSellers.addEventListener('click', () => switchTab('sellers', true));
  if (tabBtnLocal) tabBtnLocal.addEventListener('click', () => switchTab('local', true));
  if (tabBtnStats) tabBtnStats.addEventListener('click', () => switchTab('stats', true));
  if (tabBtnCollection) tabBtnCollection.addEventListener('click', () => switchTab('collection', true));
}

// Menú de la cuenta de usuario.
function bindUserMenu() {
  // Toggle user account / testing dropdown when clicking user card
  if (userCard && inputFallback) {
    userCard.addEventListener('click', (e) => {
      e.stopPropagation();
      const isClosed = inputFallback.style.display === 'none' || !inputFallback.style.display;
      if (isClosed) {
        positionUserDropdown();
        inputFallback.style.display = 'block';
        updateUserDropdownInfo();
        if (manualUsername) manualUsername.focus();
      } else {
        inputFallback.style.display = 'none';
      }
    });

    const btnCloseUserDropdown = document.getElementById('btn-close-user-dropdown');
    if (btnCloseUserDropdown) {
      btnCloseUserDropdown.addEventListener('click', (e) => {
        e.stopPropagation();
        inputFallback.style.display = 'none';
      });
    }

    const btnDisconnectSession = document.getElementById('btn-disconnect-session');
    if (btnDisconnectSession) {
      btnDisconnectSession.addEventListener('click', (e) => {
        e.stopPropagation();
        disconnectUserSession(true);
        inputFallback.style.display = 'none';
      });
    }

    const btnReconnectSession = document.getElementById('btn-reconnect-session');
    if (btnReconnectSession) {
      btnReconnectSession.addEventListener('click', async (e) => {
        e.stopPropagation();
        await reconnectUserSession();
      });
    }

    // Close dropdown on outside click
    document.addEventListener('click', (e) => {
      if (inputFallback.style.display === 'block') {
        if (!inputFallback.contains(e.target) && !userCard.contains(e.target)) {
          inputFallback.style.display = 'none';
        }
      }
    });
  }
}

// Wizard de inicio: pasos, sincronizar, usuario, planilla y país.
function bindWizard() {
  // Onboarding Portal & Wizard Navigation
  if (wizardNext1Btn) {
    wizardNext1Btn.addEventListener('click', () => {
      const manualVal = wizardManualUsername ? wizardManualUsername.value.trim() : '';
      if (manualVal && !state.username) {
        localStorage.setItem('discogs_username', manualVal);
        setLoggedInUser(manualVal);
        log(`Usuario '${manualVal}' guardado automáticamente al continuar.`, 'success');
      }
      navigateToView('wizard-2');
    });
  }
  if (wizardNext2Btn) wizardNext2Btn.addEventListener('click', () => navigateToView('wizard-3'));
  if (wizardBack2Btn) wizardBack2Btn.addEventListener('click', () => navigateToView('wizard-1'));
  if (wizardBack3Btn) wizardBack3Btn.addEventListener('click', () => navigateToView('wizard-2'));
  
  if (wizardSyncBtn) {
    wizardSyncBtn.addEventListener('click', () => {
      const manualVal = wizardManualUsername ? wizardManualUsername.value.trim() : '';
      if (manualVal && !state.username) {
        localStorage.setItem('discogs_username', manualVal);
        setLoggedInUser(manualVal);
      }
      loadWantlist();
    });
  }

  if (wizardSaveUsernameBtn) wizardSaveUsernameBtn.addEventListener('click', saveWizardManualUsername);

  if (btnChangeUsernameToggle) {
    btnChangeUsernameToggle.addEventListener('click', () => {
      if (wizardInputFallback) {
        const isHidden = wizardInputFallback.style.display === 'none';
        wizardInputFallback.style.display = isHidden ? 'flex' : 'none';
        if (isHidden && wizardManualUsername) wizardManualUsername.focus();
      }
    });
  }

  // Onboarding Sheet Paste & Upload
  if (onboardSheetFileInput) {
    onboardSheetFileInput.addEventListener('change', () => {
      if (onboardSheetFileInput.files && onboardSheetFileInput.files[0]) {
        if (onboardFileName) onboardFileName.textContent = onboardSheetFileInput.files[0].name;
      }
    });
  }

  if (onboardSheetAnalyzeBtn) {
    onboardSheetAnalyzeBtn.addEventListener('click', () => {
      handleAnalyzeOnboardSheet();
    });
  }

  if (wizardBuyerCountry) {
    wizardBuyerCountry.addEventListener('change', () => {
      if (buyerCountry) buyerCountry.value = wizardBuyerCountry.value;
      localStorage.setItem('buyer_country', wizardBuyerCountry.value);
    });
  }
}

// Elección de origen en el onboarding: Discogs o planilla.
function bindOnboardingChoice() {
  // Onboarding Two-Step Choice Navigation
  const choiceBtnDiscogs = document.getElementById('choice-btn-discogs');
  const choiceBtnSheet = document.getElementById('choice-btn-sheet');
  const btnBackToChoiceDiscogs = document.getElementById('btn-back-to-choice-discogs');
  const btnBackToChoiceSheet = document.getElementById('btn-back-to-choice-sheet');
  const onboardStepChoice = document.getElementById('onboard-step-choice');
  const onboardPaneDiscogs = document.getElementById('onboard-pane-discogs');
  const onboardPaneSheet = document.getElementById('onboard-pane-sheet');

  const showChoiceStep = () => {
    if (onboardStepChoice) onboardStepChoice.style.display = 'flex';
    if (onboardPaneDiscogs) onboardPaneDiscogs.style.display = 'none';
    if (onboardPaneSheet) onboardPaneSheet.style.display = 'none';
    try {
      if (window.Telemetry?.track) {
        window.Telemetry.track('ONBOARDING_VIEW_CHOICE', 'Usuario volvió al menú de bienvenida');
      }
    } catch (e) {}
  };

  const showDiscogsPane = () => {
    if (onboardStepChoice) onboardStepChoice.style.display = 'none';
    if (onboardPaneDiscogs) onboardPaneDiscogs.style.display = 'block';
    if (onboardPaneSheet) onboardPaneSheet.style.display = 'none';
    try {
      if (window.Telemetry?.track) {
        window.Telemetry.track('CHOICE_DISCOGS', 'Usuario seleccionó conectar cuenta de Discogs');
      }
    } catch (e) {}
  };

  const showSheetPane = () => {
    if (onboardStepChoice) onboardStepChoice.style.display = 'none';
    if (onboardPaneDiscogs) onboardPaneDiscogs.style.display = 'none';
    if (onboardPaneSheet) onboardPaneSheet.style.display = 'block';
    try {
      if (window.Telemetry?.track) {
        window.Telemetry.track('CHOICE_SHEET', 'Usuario seleccionó importar catálogo local');
      }
    } catch (e) {}
  };

  if (choiceBtnDiscogs) choiceBtnDiscogs.addEventListener('click', showDiscogsPane);
  if (choiceBtnSheet) choiceBtnSheet.addEventListener('click', showSheetPane);
  if (btnBackToChoiceDiscogs) btnBackToChoiceDiscogs.addEventListener('click', showChoiceStep);
  if (btnBackToChoiceSheet) btnBackToChoiceSheet.addEventListener('click', showChoiceStep);
}

// Botones de volver/avanzar entre pantallas.
function bindBackNavigation() {
  // Screen & Back Navigation Event Listeners
  const navBackBtn = document.getElementById('nav-back-btn');
  const btnBackToWants = document.getElementById('btn-back-to-wants');
  const btnBackToWantsFromNoResults = document.getElementById('btn-back-to-wants-from-no-results');
  const btnBackToWizard = document.getElementById('btn-back-to-wizard');
  const bottomBtnBackToWizard = document.getElementById('bottom-btn-back-to-wizard');
  const btnForwardToResults = document.getElementById('btn-forward-to-results');
  const bottomBtnForwardToResults = document.getElementById('bottom-btn-forward-to-results');
  const wizardResumeWantsBtn1 = document.getElementById('wizard-resume-wants-btn-1');
  const wizardResumeWantsBtn3 = document.getElementById('wizard-resume-wants-btn-3');

  if (navBackBtn) navBackBtn.addEventListener('click', () => handleHierarchicalBack());
  if (btnBackToWants) btnBackToWants.addEventListener('click', () => navigateToView('wantlist'));
  if (btnBackToWantsFromNoResults) btnBackToWantsFromNoResults.addEventListener('click', () => navigateToView('wantlist'));
  if (btnBackToWizard) btnBackToWizard.addEventListener('click', () => navigateToView('wizard-1'));
  if (bottomBtnBackToWizard) bottomBtnBackToWizard.addEventListener('click', () => navigateToView('wizard-1'));
  if (btnForwardToResults) btnForwardToResults.addEventListener('click', () => navigateToView('results-sellers'));
  if (bottomBtnForwardToResults) bottomBtnForwardToResults.addEventListener('click', () => navigateToView('results-sellers'));
  if (wizardResumeWantsBtn1) wizardResumeWantsBtn1.addEventListener('click', () => navigateToView('wantlist'));
  if (wizardResumeWantsBtn3) wizardResumeWantsBtn3.addEventListener('click', () => navigateToView('wantlist'));
}

// Cerrar modales con clic en el fondo, Escape o el botón atrás del navegador; usuario manual del wizard.
function bindModalDismiss() {
  // Close modals on overlay backdrop click
  document.querySelectorAll('.modal-overlay').forEach(modal => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        modal.style.display = 'none';
      }
    });
  });

  // Global Escape key handler to close modals or go back
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const closed = closeAllModals();
      if (!closed) {
        handleHierarchicalBack();
      }
    }
  });

  // Browser / Mouse Back Button (popstate)
  window.addEventListener('popstate', (e) => {
    const closed = closeAllModals();
    if (closed) return;

    if (e.state && e.state.view) {
      navigateToView(e.state.view, false);
    } else {
      handleHierarchicalBack(false);
    }
  });
  
  if (wizardManualUsername) {
    wizardManualUsername.addEventListener('input', () => {
      const username = wizardManualUsername.value.trim();
      if (username || state.username) {
        wizardNext1Btn.disabled = false;
      } else {
        wizardNext1Btn.disabled = true;
      }
    });
  }
}

// Sincroniza el país de destino entre la barra y el wizard.
function bindCountrySelectors() {
  // Location selectors synchronization
  buyerCountry.addEventListener('change', () => {
    wizardBuyerCountry.value = buyerCountry.value;
    localStorage.setItem('buyer_country', buyerCountry.value);
    onLocationChange();
  });
  
  wizardBuyerCountry.addEventListener('change', () => {
    buyerCountry.value = wizardBuyerCountry.value;
    localStorage.setItem('buyer_country', wizardBuyerCountry.value);
    onLocationChange();
  });
}
