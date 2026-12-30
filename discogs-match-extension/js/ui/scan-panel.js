/**
 * Vinyl Stock Manager • Panel del análisis (js/ui/scan-panel.js)
 * Va abajo a la izquierda, igual que el de "Al carrito" (cart-panel.css), y se achica a una pastilla. Atrás van
 * apareciendo las tiendas (scan-live.js). Al terminar dice "Análisis completo", se queda un momento y se va solo.
 *
 * openScanPanel(hintKey)              lo abre en cero; hintKey: texto de una aclaración, si hace falta
 * showScanStep(index, total, eta)     por qué disco va
 * showScanTally(shops, offers)        cuántas tiendas y ofertas aparecieron
 * setScanPanelPhase(phase, hintKey)   'verifying' (casi listo) o 'done' (terminado)
 * closeScanPanel({ hold })            lo cierra; hold: deja leer el final
 */
const SCAN_PANEL_HOLD_MS = 2200;
const SCAN_PANEL_CLOSE_MS = 320;
let scanPanelTimer = null;
const scanPanelTexts = {}; // id → cómo se arma ese texto, para rehacerlo si cambia el idioma

function sayInScanPanel(id, make) {
  scanPanelTexts[id] = make;
  document.getElementById(id).textContent = make();
}
document.addEventListener('vsm:language-change', () => Object.entries(scanPanelTexts).forEach(([id, make]) => sayInScanPanel(id, make)));

function setScanProgress(percent) {
  progressPercent.textContent = progressBar.style.width = document.getElementById('scan-pill-bar').style.width = `${percent}%`;
}

function openScanPanel(hintKey = '') {
  clearTimeout(scanPanelTimer);
  cancelScanBtn.textContent = t('h.cancelar'); // quedaba "Cancelando..."
  statusCard.className = 'scan-panel';
  statusCard.style.display = 'block';
  document.body.classList.add('has-scan-panel');
  ScanCrate.reset();
  ['status-title', 'scan-pill-text'].forEach(id => sayInScanPanel(id, () => t('scan.preparing')));
  sayInScanPanel('progress-text', () => (hintKey ? t(hintKey) : ''));
  showScanTally(0, 0);
  [scanningTitle, scanningArtist, scanningEtaBadge].forEach(el => { el.textContent = ''; });
  setScanProgress(0);
  requestAnimationFrame(() => statusCard.classList.add('is-in'));
}

function showScanStep(index, total, eta = '') {
  sayInScanPanel('status-title', () => t('scan.status', { n: index + 1, total }));
  sayInScanPanel('scan-pill-text', () => t('scan.pill', { n: index + 1, total }));
  scanningEtaBadge.textContent = eta.replace(/^[\s•]+/, '').trim();
  setScanProgress(Math.round(((index + 1) / total) * 100));
}

function showScanTally(shops, offers) {
  sayInScanPanel('scan-tally', () => (shops ? t('scan.found', { shops: t('common.shops', { n: shops }), offers: t('common.listings', { n: offers }) }) : ''));
}

function setScanPanelPhase(phase, hintKey = '') {
  statusCard.classList.add('is-finishing');
  statusCard.classList.toggle('is-done', phase === 'done');
  ['status-title', 'scan-pill-text'].forEach(id => sayInScanPanel(id, () => t(phase === 'done' ? 'scan.finish.done' : 'scan.finish.almost')));
  sayInScanPanel('progress-text', () => (hintKey ? t(hintKey) : ''));
  scanningEtaBadge.textContent = '';
  setScanProgress(100);
  if (phase === 'done') ScanCrate.finish();
}

function closeScanPanel({ hold = false } = {}) {
  clearTimeout(scanPanelTimer);
  const gone = () => { statusCard.style.display = 'none'; statusCard.className = 'scan-panel'; ScanCrate.reset(); document.body.classList.remove('has-scan-panel'); };
  scanPanelTimer = setTimeout(() => {
    statusCard.classList.remove('is-in');
    statusCard.classList.add('is-out');
    scanPanelTimer = setTimeout(gone, DiscCrate.reduced() ? 0 : SCAN_PANEL_CLOSE_MS);
  }, hold ? SCAN_PANEL_HOLD_MS : 0);
}

statusCard.addEventListener('click', (e) => {
  const action = e.target.closest('[data-scan-panel]');
  if (action) statusCard.classList.toggle('is-min', action.dataset.scanPanel === 'min');
});
