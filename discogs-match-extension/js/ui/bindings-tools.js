/**
 * Vinyl Stock Manager • ui/bindings-tools.js
 * Bindings de herramientas y modales: registro, exportar, importar, configuración.
 * Extraído del DOMContentLoaded de app.js en la etapa 3.4, sin cambios de comportamiento
 * (inventario de listeners en test/characterization/__snapshots__/appBindings.json).
 * app.js llama a estas funciones al cargar, en el orden original.
 */

// Modal de exportación a planilla.
function bindExportModal() {
  // Export to Sheets listeners
  if (exportSheetsSidebarBtn) exportSheetsSidebarBtn.addEventListener('click', openExportSheetsModal);
  if (exportWantsManagerBtn) exportWantsManagerBtn.addEventListener('click', openExportSheetsModal);
  if (btnExportResultsCsv) btnExportResultsCsv.addEventListener('click', () => openExportSheetsModal('offers'));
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
  const btnResetDefaultSettings = document.getElementById('btn-reset-default-settings');

  if (btnOpenSettings) btnOpenSettings.addEventListener('click', openSettingsModal);
  if (mobileBtnOpenSettings) mobileBtnOpenSettings.addEventListener('click', openSettingsModal);
  if (btnCloseSettingsModal) btnCloseSettingsModal.addEventListener('click', closeSettingsModal);
  if (btnCloseSettingsModalBottom) btnCloseSettingsModalBottom.addEventListener('click', closeSettingsModal);
  if (btnSaveSettings) btnSaveSettings.addEventListener('click', applySettingsFromModal);
  if (btnResetDefaultSettings) btnResetDefaultSettings.addEventListener('click', resetDefaultSettingsAction);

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
