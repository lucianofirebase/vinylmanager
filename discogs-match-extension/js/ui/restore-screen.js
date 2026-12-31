/**
 * Restauración del análisis previo: pantalla con pasos que se van tildando (con un ritmo mínimo
 * para que se lean) y la línea fija "Análisis del …" que reemplaza al banner flotante y al toast.
 * Sin lógica de negocio: app.js decide qué se hace en cada paso.
 */
// Ritmo mínimo por paso: apenas para que se vea el tilde. Antes era 450 ms y, con las pausas del final,
// la restauración tardaba ~2 s de espera pura aunque el trabajo real fuera de décimas.
const RESTORE_STEP_MS = 120;
let restoredStripShowTimer = null;

function restoreMotionDelay(ms) {
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return new Promise(r => setTimeout(r, reduce ? 0 : ms));
}

// Marca el paso `index` como activo y los anteriores como hechos; index igual al total = todos hechos.
function setRestoreStep(index) {
  const steps = document.querySelectorAll('#cache-restore-steps .restore-step');
  steps.forEach((li, i) => {
    li.classList.toggle('is-done', i < index);
    li.classList.toggle('is-active', i === index);
  });
  const bar = document.getElementById('cache-restore-progress-bar');
  if (bar && steps.length) bar.style.width = `${Math.round((Math.min(index + 0.5, steps.length) / steps.length) * 100)}%`;
  const status = document.getElementById('cache-restore-status-text');
  if (status) status.textContent = index < steps.length ? `${steps[index].textContent.trim()}…` : t('restore.ready');
}

// Muestra el paso, deja que se pinte, corre work() y completa el tiempo mínimo del paso.
// setTimeout y no requestAnimationFrame: en una pestaña en segundo plano rAF no corre y la restauración quedaría colgada.
async function advanceRestoreStep(index, work = null) {
  setRestoreStep(index);
  await new Promise(r => setTimeout(r, 16));
  const started = Date.now();
  if (work) work();
  await restoreMotionDelay(Math.max(RESTORE_STEP_MS - (Date.now() - started), 0));
}

function finishRestoreSteps() {
  const total = document.querySelectorAll('#cache-restore-steps .restore-step').length;
  setRestoreStep(total);
  const bar = document.getElementById('cache-restore-progress-bar');
  if (bar) bar.style.width = '100%';
}

// La barra de pestañas y los filtros entran con un fundido corto. La lista de resultados NO se anima:
// con cientos de tiendas es un bloque enorme, y animarlo obligaba al navegador a repintarlo entero
// mientras se movía (se veían las tarjetas vacías, sin texto ni imágenes, durante más de un segundo).
// Web Animations en vez de la clase .restore-reveal: no hace falta forzar un reflow para reiniciarla.
function revealRestoredResults() {
  if (DiscCrate.reduced()) return;
  document.querySelectorAll('#header-nav-row, #filter-toolbar').forEach(el => {
    if (typeof el.animate !== 'function') return;
    el.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
      { duration: 550, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
  });
  revealScanChanges();
}

// "Qué cambió…" es lo nuevo de este escaneo: se descubre de arriba hacia abajo.
function revealScanChanges() {
  if (DiscCrate.reduced()) return;
  const news = document.getElementById('scan-changes');
  if (news && !news.hidden && typeof news.animate === 'function') {
    news.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0)' }], { duration: 480, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
  }
}

function showRestoredScanStrip({ dateText, ageText, sellers, offers }) {
  const strip = document.getElementById('restored-scan-strip');
  if (!strip) return;
  const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  set('cached-notice-datetime', dateText);
  set('cached-notice-age', ageText);
  set('cached-notice-sellers', I18n.formatNumber(sellers));
  set('cached-notice-matches', I18n.formatNumber(offers));
  strip.style.display = 'flex';
  clearTimeout(restoredStripShowTimer);
  restoredStripShowTimer = setTimeout(() => strip.classList.add('is-visible'), 16);
}

function hideRestoredScanStrip(immediate = false) {
  const strip = document.getElementById('restored-scan-strip');
  if (!strip) return;
  clearTimeout(restoredStripShowTimer);
  strip.classList.remove('is-visible');
  if (immediate) strip.style.display = 'none';
  else setTimeout(() => { if (!strip.classList.contains('is-visible')) strip.style.display = 'none'; }, 250);
}

// Oferta de restaurar: el análisis guardado no se carga solo; se ofrece y el usuario elige.
// onAccept: lo restaura. onDismiss ("Ahora no"): lo que se muestra en su lugar. Se retira sola si empieza un
// escaneo (ya no tendría sentido restaurar encima).
// alone: no hay nada más en pantalla (al abrir la app) → tarjeta centrada en vez de franja.
function showRestoreOffer({ dateText, ageText, sellers, offers, alone = false }, onAccept, onDismiss = null) {
  const strip = document.getElementById('restore-offer-strip');
  if (!strip) return;
  strip.classList.toggle('restore-offer--alone', Boolean(alone));
  const set = (key, text) => { const el = strip.querySelector(`[data-offer="${key}"]`); if (el) el.textContent = text; };
  set('date', dateText);
  set('age', ageText);
  set('sellers', I18n.formatNumber(sellers));
  set('offers', I18n.formatNumber(offers));
  strip.querySelector('#btn-restore-offer-accept').onclick = () => { hideRestoreOffer(); onAccept(); };
  strip.querySelector('#btn-restore-offer-dismiss').onclick = () => { hideRestoreOffer(); if (onDismiss) onDismiss(); };
  strip.style.display = 'flex';
  // Las cifras llegan girando, como un candado de bicicleta: arrancan corridas tres lugares, así giran todas.
  strip.querySelectorAll('.restore-offer__stats dd').forEach(el =>
    MotionPolish.rollNumber(el, el.textContent.replace(/\d/g, d => (Number(d) + 3) % 10)));
  setTimeout(() => strip.classList.add('is-visible'), 16);
}

function hideRestoreOffer() {
  const strip = document.getElementById('restore-offer-strip');
  if (!strip) return;
  strip.classList.remove('is-visible');
  strip.style.display = 'none';
}

if (typeof document !== 'undefined') {
  document.addEventListener('vsm:scanning-change', e => { if (e.detail.scanning) hideRestoreOffer(); });
}

if (typeof window !== 'undefined') {
  Object.assign(window, { showRestoreOffer, hideRestoreOffer, setRestoreStep, advanceRestoreStep, finishRestoreSteps, revealRestoredResults, revealScanChanges, showRestoredScanStrip, hideRestoredScanStrip, restoreMotionDelay });
}
