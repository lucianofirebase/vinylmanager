/**
 * Aviso de propina: aparece una vez tras un rato de uso real y se puede apagar para siempre.
 * - Cuenta solo tiempo con la pestaña a la vista y la persona usándola (no el escaneo corriendo solo).
 * - Espera un momento tranquilo: con resultados en pantalla, sin escaneo, sin otra ventana abierta y sin estar escribiendo.
 * - "Ahora no", Escape o clic afuera: vuelve recién a los 30 días y tras otro rato de uso.
 * - "No volver a mostrar" o abrir el link de propina: no aparece más.
 * El link es el del pie (#tip-link). Estilos: .app-dialog y .tip-dialog en controls.css.
 */
(function (global) {
  const KEY = 'tip_reminder';
  const USE_BEFORE_MS = 20 * 60 * 1000;
  const SNOOZE_MS = 30 * 24 * 60 * 60 * 1000;
  const TICK_MS = 5000;
  const IDLE_MAX_MS = 60 * 1000; // sin tocar nada por más de esto, no se está usando
  const PAUSE_MS = 2500;         // no aparece justo cuando se está por hacer clic
  const BUSY = '.tour, .hdr-menu:not([hidden]), #select-popover.is-open, body.has-cart-panel, body.has-scan-panel';

  function read() {
    try { return Object.assign({ usedMs: 0, snoozeUntil: 0, off: false }, JSON.parse(localStorage.getItem(KEY))); }
    catch (e) { return { usedMs: 0, snoozeUntil: 0, off: false }; }
  }
  // Devuelve false si no se pudo guardar: sin poder recordar la respuesta, no se muestra.
  function write(data) {
    try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch (e) { return false; }
  }

  // Una ventana encima de la página (esto y lo que sigue lo mira también js/ui/first-tour.js).
  function isWindowOpen() {
    return Boolean(document.querySelector('.app-dialog-backdrop, dialog[open]')) || [...document.querySelectorAll('.modal-overlay')].some(m => m.style.display !== 'none');
  }
  // Hay algo abierto, un panel trabajando o alguien escribiendo.
  function isScreenBusy() {
    if (document.querySelector(BUSY) || isWindowOpen()) return true;
    const el = document.activeElement;
    return Boolean(el && el.matches('textarea, select, input:not([type="checkbox"]):not([type="radio"])'));
  }
  const isQuietMoment = () => !state.isScanning && (state.groupedSellers || []).length > 0 && !isScreenBusy();

  function step(now, idleMs) {
    const data = read();
    if (data.off || now < data.snoozeUntil || document.hidden || idleMs > IDLE_MAX_MS) return;
    data.usedMs += TICK_MS;
    if (data.usedMs >= USE_BEFORE_MS && idleMs >= PAUSE_MS && isQuietMoment()) {
      // Se anota antes de mostrarlo: si se cierra la pestaña, o hay otra abierta, no se repite.
      if (write({ usedMs: 0, snoozeUntil: now + SNOOZE_MS, off: false })) show();
    } else write(data);
  }

  function show() {
    const link = document.getElementById('tip-link');
    if (!link) return;
    const back = document.createElement('div');
    back.className = 'app-dialog-backdrop';
    back.innerHTML = `
      <div class="app-dialog tip-dialog" role="dialog" aria-modal="true" aria-labelledby="tip-dialog-title" aria-describedby="tip-dialog-text">
        <h2 id="tip-dialog-title" class="tip-dialog__title">${t('tip.title')}</h2>
        <p id="tip-dialog-text" class="app-dialog__text">${t('tip.text')}</p>
        <div class="app-dialog__actions">
          <button type="button" class="tip-dialog__never" data-tip="never">${t('tip.never')}</button>
          <button type="button" class="app-dialog__btn" data-tip="later">${t('tip.later')}</button>
          <a class="app-dialog__btn app-dialog__btn--primary" data-tip="give" target="_blank" rel="noopener noreferrer">${t('h.tip')}</a>
        </div>
      </div>`;
    back.querySelector('[data-tip="give"]').href = link.href;
    const previous = document.activeElement;
    const close = (forever) => {
      if (forever) write(Object.assign(read(), { off: true }));
      document.removeEventListener('keydown', onKey, true);
      back.classList.remove('is-open');
      setTimeout(() => back.remove(), 160);
      if (previous && previous.focus) previous.focus({ preventScroll: true });
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(false); return; }
      if (e.key !== 'Tab') return;
      const items = [...back.querySelectorAll('[data-tip]')];
      const next = items.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1);
      e.preventDefault();
      items[(next + items.length) % items.length].focus();
    };
    back.addEventListener('click', e => {
      const act = e.target.closest('[data-tip]');
      if (act) close(act.dataset.tip !== 'later');
      else if (e.target === back) close(false);
    });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(back);
    requestAnimationFrame(() => back.classList.add('is-open'));
    back.querySelector('[data-tip="later"]').focus({ preventScroll: true });
  }

  let lastActivity = Date.now();
  ['pointermove', 'pointerdown', 'keydown', 'wheel', 'scroll'].forEach(type =>
    document.addEventListener(type, () => { lastActivity = Date.now(); }, { passive: true, capture: true }));
  setInterval(() => step(Date.now(), Date.now() - lastActivity), TICK_MS);

  global.TipReminder = { step, isScreenBusy, isWindowOpen, KEY, USE_BEFORE_MS, SNOOZE_MS, TICK_MS };
})(window);
