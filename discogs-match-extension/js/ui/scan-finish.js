/**
 * Cierre del panel de escaneo: en vez de desaparecer de golpe y mostrar los resultados de un salto,
 * el panel pasa por "verificando envíos" y "análisis completo", se desvanece hacia arriba y recién
 * entonces los resultados entran con el mismo fundido que el análisis restaurado
 * (revealRestoredResults, js/ui/restore-screen.js).
 * Mientras tanto body.is-finishing-scan oculta los resultados ya dibujados debajo del panel.
 */
const SCAN_FINISH_HOLD_MS = 900;
const SCAN_FINISH_CLOSE_MS = 420;

function scanFinishReducedMotion() {
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// phase: 'verifying' (todavía trabajando) o 'done' (terminado, a punto de cerrar).
function setScanPanelPhase(phase, detail) {
  const card = document.getElementById('status-card');
  if (!card || card.style.display === 'none') return;
  card.classList.add('is-finishing');
  card.classList.toggle('is-done', phase === 'done');
  const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  set('status-title', phase === 'done' ? t('scan.finish.done') : t('scan.finish.almost'));
  set('progress-text', detail || '');
  set('progress-percent', '100%');
  const bar = document.getElementById('progress-bar');
  if (bar) bar.style.width = '100%';
}

// Oculta los resultados recién dibujados hasta que el panel termine de cerrarse.
function holdResultsBehindScanPanel() {
  document.body.classList.add('is-finishing-scan');
  // Red de seguridad: pase lo que pase, a los 6 s los resultados se ven.
  clearTimeout(holdResultsBehindScanPanel.safety);
  holdResultsBehindScanPanel.safety = setTimeout(() => document.body.classList.remove('is-finishing-scan'), 6000);
}

// Cierra el panel con fundido; después muestra los resultados (si reveal) con su animación de entrada.
function closeScanPanelSmoothly({ hold = false, reveal = false } = {}) {
  const card = document.getElementById('status-card');
  const finish = () => {
    // Si mientras tanto arrancó otro escaneo, el panel es de ese escaneo: no se oculta.
    if (card && state.isScanning) {
      card.classList.remove('is-finishing', 'is-done', 'is-closing');
    } else if (card) {
      card.style.display = 'none';
      card.classList.remove('is-finishing', 'is-done', 'is-closing');
    }
    clearTimeout(holdResultsBehindScanPanel.safety);
    const wasHeld = document.body.classList.contains('is-finishing-scan');
    document.body.classList.remove('is-finishing-scan');
    if (reveal && wasHeld && typeof revealRestoredResults === 'function') revealRestoredResults();
  };
  if (!card || card.style.display === 'none' || scanFinishReducedMotion()) return finish();
  setTimeout(() => {
    card.classList.add('is-closing');
    setTimeout(finish, SCAN_FINISH_CLOSE_MS);
  }, hold ? SCAN_FINISH_HOLD_MS : 0);
}
