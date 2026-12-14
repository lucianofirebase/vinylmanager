/**
 * Vinyl Stock Manager • ui/bindings-tools.js
 * Bindings de herramientas y modales: colección, registro, exportar, importar, configuración.
 * Extraído del DOMContentLoaded de app.js en la etapa 3.4, sin cambios de comportamiento
 * (inventario de listeners en test/characterization/__snapshots__/appBindings.json).
 * app.js llama a estas funciones al cargar, en el orden original.
 */

// Modal para agregar un disco a la colección.
function bindAddCollectionModal() {
  // Add Collection Modal Handlers
  const addColModal = document.getElementById('add-collection-modal');
  const btnCloseColModal = document.getElementById('btn-close-collection-modal');
  const btnCancelColModal = document.getElementById('btn-cancel-collection-modal');
  const formAddCol = document.getElementById('form-add-collection');

  const closeAddColModal = () => {
    if (addColModal) addColModal.style.display = 'none';
    if (formAddCol) formAddCol.reset();
  };

  if (btnCloseColModal) btnCloseColModal.addEventListener('click', closeAddColModal);
  if (btnCancelColModal) btnCancelColModal.addEventListener('click', closeAddColModal);

  if (formAddCol) {
    formAddCol.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = document.getElementById('input-col-title')?.value.trim();
      const artist = document.getElementById('input-col-artist')?.value.trim();
      const year = document.getElementById('input-col-year')?.value.trim();
      const format = document.getElementById('select-col-format')?.value;
      const label = document.getElementById('input-col-label')?.value.trim();
      const price = document.getElementById('input-col-price')?.value.trim();
      const image = document.getElementById('input-col-image')?.value.trim();
      const notes = document.getElementById('input-col-notes')?.value.trim();

      if (!title || !artist) {
        if (typeof showToast === 'function') {
          showToast('Por favor completa el título y artista del disco.', 'warning');
        }
        return;
      }

      if (typeof markAsPurchased === 'function') {
        markAsPurchased({
          title,
          artist,
          year,
          format,
          label,
          pricePaid: price,
          image,
          notes
        });
      }

      if (typeof showToast === 'function') {
        showToast(`✓ ¡Disco '${title}' agregado a tu colección!`, 'success');
      }
      closeAddColModal();
      if (typeof renderCollectionView === 'function') {
        renderCollectionView(true);
      }
      if (typeof renderWantsListInManager === 'function' && document.getElementById('wantlist-manager')?.style.display !== 'none') {
        renderWantsListInManager();
      }
    });
  }
}

// Panel de registro de eventos: desplegar, copiar y limpiar.
function bindLoggerPanel() {
  // Expandable Logger Accordion listeners
  if (logAccordionToggle && statusLogsWrapper) {
    logAccordionToggle.addEventListener('click', () => {
      const isHidden = statusLogsWrapper.classList.contains('hidden');
      if (isHidden) {
        statusLogsWrapper.classList.remove('hidden');
        if (logChevron) logChevron.style.transform = 'rotate(180deg)';
        if (statusLogs) statusLogs.scrollTop = statusLogs.scrollHeight;
      } else {
        statusLogsWrapper.classList.add('hidden');
        if (logChevron) logChevron.style.transform = '';
      }
    });
  }

  if (copyLogsBtn) {
    copyLogsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (statusLogs) {
        navigator.clipboard.writeText(statusLogs.innerText).then(() => {
          const orig = copyLogsBtn.innerHTML;
          copyLogsBtn.innerHTML = '<span class="material-symbols-outlined text-[13px] text-emerald-400">check</span> Copiado';
          setTimeout(() => { copyLogsBtn.innerHTML = orig; }, 1500);
        });
      }
    });
  }

  if (clearLogsBtn) {
    clearLogsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (statusLogs) statusLogs.innerHTML = '';
      logEventCount = 0;
      if (logCountBadge) logCountBadge.textContent = '0 eventos';
      if (logLatestTicker) logLatestTicker.textContent = 'Registro limpiado.';
    });
  }
}

// Modal de exportación a planilla.
function bindExportModal() {
  // Export to Sheets listeners
  if (exportSheetsSidebarBtn) exportSheetsSidebarBtn.addEventListener('click', openExportSheetsModal);
  if (exportWantsManagerBtn) exportWantsManagerBtn.addEventListener('click', openExportSheetsModal);
  if (btnExportResultsCsv) btnExportResultsCsv.addEventListener('click', openExportSheetsModal);
  if (btnCloseExportModal) btnCloseExportModal.addEventListener('click', closeExportSheetsModal);
  if (btnCloseExportModalTop) btnCloseExportModalTop.addEventListener('click', closeExportSheetsModal);
  if (btnCopySheetsAction) btnCopySheetsAction.addEventListener('click', handleCopySheetsAction);
  if (btnDownloadCsvAction) btnDownloadCsvAction.addEventListener('click', handleDownloadCsvAction);
}

// Modal de importación de planilla local.
function bindLocalSheetModal() {
  // Local Sheet Import listeners
  if (importLocalSheetSidebarBtn) importLocalSheetSidebarBtn.addEventListener('click', openLocalSheetModal);
  if (importLocalSheetManagerBtn) importLocalSheetManagerBtn.addEventListener('click', openLocalSheetModal);
  if (btnCloseLocalModal) btnCloseLocalModal.addEventListener('click', closeLocalSheetModal);
  if (btnCloseLocalModalTop) btnCloseLocalModalTop.addEventListener('click', closeLocalSheetModal);
  if (btnAnalyzeLocalPaste) btnAnalyzeLocalPaste.addEventListener('click', handleAnalyzeLocalSheet);
  if (btnRunLocalMatch) btnRunLocalMatch.addEventListener('click', handleRunLocalMatch);
}

// Modal de configuración (y volver al paso 1 de la importación local).
function bindSettingsModal() {
  // Settings & Personalization modal listeners
  const btnOpenSettings = document.getElementById('btn-open-settings');
  const mobileBtnOpenSettings = document.getElementById('mobile-btn-open-settings');
  const btnCloseSettingsModal = document.getElementById('btn-close-settings-modal');
  const btnCloseSettingsModalBottom = document.getElementById('btn-close-settings-modal-bottom');
  const btnSaveSettings = document.getElementById('btn-save-settings');
  const btnClearScanCache = document.getElementById('btn-clear-scan-cache');
  const btnResetDefaultSettings = document.getElementById('btn-reset-default-settings');
  const settingsDensityStandard = document.getElementById('settings-density-standard');
  const settingsDensityCompact = document.getElementById('settings-density-compact');

  if (btnOpenSettings) btnOpenSettings.addEventListener('click', openSettingsModal);
  if (mobileBtnOpenSettings) mobileBtnOpenSettings.addEventListener('click', openSettingsModal);
  if (btnCloseSettingsModal) btnCloseSettingsModal.addEventListener('click', closeSettingsModal);
  if (btnCloseSettingsModalBottom) btnCloseSettingsModalBottom.addEventListener('click', closeSettingsModal);
  if (btnSaveSettings) btnSaveSettings.addEventListener('click', applySettingsFromModal);
  if (btnClearScanCache) btnClearScanCache.addEventListener('click', clearScanCacheAction);
  if (btnResetDefaultSettings) btnResetDefaultSettings.addEventListener('click', resetDefaultSettingsAction);

  if (settingsDensityStandard) {
    settingsDensityStandard.addEventListener('click', () => updateSettingsDensityUI('standard'));
  }
  if (settingsDensityCompact) {
    settingsDensityCompact.addEventListener('click', () => updateSettingsDensityUI('compact'));
  }
  if (btnBackLocalStep1) {
    btnBackLocalStep1.addEventListener('click', () => {
      const step1 = document.getElementById('local-step-1');
      const step2 = document.getElementById('local-step-2');
      if (step1) step1.style.display = 'block';
      if (step2) step2.style.display = 'none';
    });
  }
}

// Modal de ayuda para wantlist privada.
function bindPrivateWantlistModal() {
  // Private Wantlist Help Modal controls
  const btnClosePrivateModal = document.getElementById('btn-close-private-modal');
  const btnSyncAgain = document.getElementById('btn-sync-again');
  const privateWantlistModal = document.getElementById('private-wantlist-modal');

  if (btnClosePrivateModal && privateWantlistModal) {
    btnClosePrivateModal.addEventListener('click', () => {
      privateWantlistModal.style.display = 'none';
    });
  }

  if (btnSyncAgain && privateWantlistModal) {
    btnSyncAgain.addEventListener('click', () => {
      privateWantlistModal.style.display = 'none';
      loadWantlist();
    });
  }
}
