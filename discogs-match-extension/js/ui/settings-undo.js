/**
 * Vinyl Stock Manager • Deshacer "Restablecer ajustes" (js/ui/settings-undo.js)
 * snapshotSettings() guarda los ajustes que cambia resetDefaultSettingsAction (js/modals.js) y devuelve la función que
 * los pone como estaban. offerSettingsUndo(restore) pone "Deshacer" en el lugar del botón por unos segundos.
 */
const SETTINGS_UNDO_MS = 10000;
const SETTINGS_KEYS = /^(use_scan_cache|remember_scan_cache_choice|filter_min_(matches|condition|rating)|wants_grid_density|display_currency|custom_uyu_rate|(custom_)?rate_[A-Z]{3})$/;
const SETTINGS_FIELDS = ['filter-min-matches', 'filter-min-condition', 'filter-rating', 'display-currency'];
let settingsUndoButton = null;

const settingsStored = () => Object.fromEntries(Object.keys(localStorage).filter(k => SETTINGS_KEYS.test(k)).map(k => [k, localStorage.getItem(k)]));

function snapshotSettings() {
  const stored = settingsStored();
  const fields = SETTINGS_FIELDS.map(id => [id, document.getElementById(id).value]);
  const cacheOn = document.getElementById('settings-cache-turbo').checked;
  const remember = document.getElementById('settings-remember-cache').checked;
  const currency = state.displayCurrency;
  const maps = [CURRENCY_MAP, window.currencyService.currencyMap].map(map => [map, Object.entries(map).map(([code, c]) => [code, c.rate])]);
  return () => {
    maps.forEach(([map, rates]) => rates.forEach(([code, rate]) => { map[code].rate = rate; }));
    fields.forEach(([id, value]) => { document.getElementById(id).value = value; });
    syncCacheState(cacheOn);
    document.getElementById('settings-remember-cache').checked = remember;
    state.displayCurrency = currency;
    window.appStore.setState({ displayCurrency: currency });
    setGridDensity(stored.wants_grid_density || 'compact');
    // Al final: las funciones de arriba también guardan.
    Object.keys(settingsStored()).forEach(k => localStorage.removeItem(k));
    Object.entries(stored).forEach(([k, v]) => localStorage.setItem(k, v));
    updateSettingsExchangeRateUI(document.getElementById('display-currency').value);
    repaintAfterSettings();
    showToast(t('settings.undone'), 'success');
  };
}

function offerSettingsUndo(restore) {
  const reset = document.getElementById('btn-reset-default-settings');
  if (settingsUndoButton) settingsUndoButton.cancelUndo();
  settingsUndoButton = Fuse.undoButton(SETTINGS_UNDO_MS, restore, () => {
    settingsUndoButton = null;
    reset.hidden = false;
  });
  settingsUndoButton.classList.add('is-wide');
  reset.hidden = true;
  reset.after(settingsUndoButton);
  settingsUndoButton.focus({ preventScroll: true });
}
