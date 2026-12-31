/**
 * Cambio de idioma (Ajustes → "Idioma / Language", js/core/i18n.js): vuelve a dibujar las vistas que arman
 * texto por código, sin perder el análisis (state queda igual). El HTML estático lo traduce I18n.apply.
 * Se carga después de app.js: usa funciones globales de renderers.js, app.js, local.js y stats-renderer.js.
 */
document.addEventListener('vsm:language-change', () => {
  // Estado de la cuenta en el header (lo escriben setLoggedInUser / setDisconnectedUser de app.js).
  if (connectionStatus) connectionStatus.textContent = t(state.username ? 'account.active' : 'account.disconnected');
  if (usernameDisplay && !state.username) usernameDisplay.textContent = t('account.none');
  updateUserDropdownInfo();
  updateMobileBar();
  updateWantsTicker();
  updatePriorityFilterUI();
  if ((state.wants || []).length) renderWantsListInManager(false);
  if ((state.groupedSellers || []).length) { populateCountryFilter(); renderResults(); }
  if ((state.localMatches || []).length) renderLocalMatches();
  if (state.currentTab === 'stats') calculateAndRenderStats();
});
