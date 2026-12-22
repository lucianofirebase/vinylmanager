/**
 * Vinyl Stock Manager • Movimiento sutil (js/ui/motion-polish.js)
 * Complementa motion.js con animaciones cortas (150–600 ms) que acompañan sin hacer esperar:
 * - enterView(el): la vista que aparece al cambiar de pestaña entra con un fundido corto.
 * - animateStats(view): Estadísticas al entrar: barras que crecen, tarjetas escalonadas y números que cuentan.
 * - flipCapture / flipPlay: al filtrar u ordenar, las tarjetas que siguen en pantalla se deslizan a su nuevo
 *   lugar en vez de saltar (técnica FLIP: se mide antes y después y se anima la diferencia).
 * - pace(key): cuanto más se repite una acción, menos se anima (después de varias veces, nada).
 * - growFrom(el, alto): el mismo elemento crece o se achica hasta su alto nuevo; lo que se suma se va descubriendo.
 * - swapIcon(el, nombre): el ícono nuevo entra desenfocado mientras el anterior se va, en vez de un cambio seco.
 * - spotlight(card): apaga por un momento las demás tarjetas para que se vea a cuál se llegó.
 * Con "reducir movimiento" del sistema no anima nada. Estilos en motion.css ("Movimiento sutil").
 */
(function (global) {
  'use strict';

  const reduced = () => !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // Reinicia una clase de animación aunque ya estuviera puesta, y la saca al terminar.
  function replayClass(el, cls, ms) {
    if (!el || reduced()) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    clearTimeout(el._vsmTimers && el._vsmTimers[cls]);
    el._vsmTimers = el._vsmTimers || {};
    el._vsmTimers[cls] = setTimeout(() => el.classList.remove(cls), ms);
  }

  // 1 las primeras 3 veces, la mitad hasta la 10 y 0 después (por sesión): lo que se hace a cada rato no debe demorar.
  const uses = {};
  function pace(key) {
    if (reduced()) return 0;
    const n = uses[key] = (uses[key] || 0) + 1;
    return n <= 3 ? 1 : n <= 10 ? 0.5 : 0;
  }

  function enterView(el) {
    if (!el) return;
    const p = pace('view');
    if (!p) return;
    el.style.animationDuration = p < 1 ? '130ms' : '';
    replayClass(el, 'vsm-view-enter', 400);
  }

  const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

  // Se llama después del cambio, con el alto que tenía antes. El estado ya es el final: la animación solo acompaña.
  function growFrom(el, before, key) {
    if (!el || typeof el.animate !== 'function') return;
    const now = el.offsetHeight;
    if (!before || !now || Math.abs(now - before) < 4) return;
    const p = pace(key);
    if (!p) return;
    el.animate([{ height: `${before}px`, overflow: 'clip' }, { height: `${now}px`, overflow: 'clip' }],
      { duration: (now > before ? 260 : 170) * p, easing: EASE });
  }

  function swapIcon(el, name) {
    if (!el || el.textContent.trim() === name) return;
    const old = el.textContent;
    const box = el.getBoundingClientRect();
    el.textContent = name;
    const visible = box.width > 0 && box.bottom > 0 && box.top < (global.innerHeight || 0);
    if (!visible || reduced() || typeof el.animate !== 'function') return;
    const cs = getComputedStyle(el);
    const ghost = document.createElement('span');
    ghost.className = 'material-symbols-outlined icon-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.textContent = old;
    Object.assign(ghost.style, { left: `${box.left}px`, top: `${box.top}px`, fontSize: cs.fontSize, lineHeight: cs.lineHeight, color: cs.color, fontVariationSettings: cs.fontVariationSettings });
    document.body.appendChild(ghost);
    const opts = { duration: 180, easing: 'ease-out' };
    el.animate([{ opacity: 0, filter: 'blur(5px)', scale: 0.7 }, { opacity: 1, filter: 'blur(0)', scale: 1 }], opts);
    ghost.animate([{ opacity: 1, filter: 'blur(0)', scale: 1 }, { opacity: 0, filter: 'blur(5px)', scale: 0.7 }], opts);
    setTimeout(() => ghost.remove(), opts.duration - 10);
  }

  let spotTimer = null;
  function spotlight(card, ms = 1600) {
    const grid = card && card.parentElement;
    if (!grid) return;
    const off = () => {
      clearTimeout(spotTimer);
      grid.classList.remove('has-spotlight');
      grid.querySelectorAll('.is-spotlit').forEach(c => c.classList.remove('is-spotlit'));
      ['pointerdown', 'keydown', 'wheel'].forEach(type => global.removeEventListener(type, off, true));
    };
    off();
    card.classList.add('is-spotlit');
    grid.classList.add('has-spotlight');
    spotTimer = setTimeout(off, ms);
    // Si la persona ya sigue con otra cosa, no se le tapa nada.
    ['pointerdown', 'keydown', 'wheel'].forEach(type => global.addEventListener(type, off, { capture: true, passive: true }));
  }

  // Números enteros con separador de miles ("1.413", "52,089", "$U52.089"): cuentan desde 0 hasta su valor.
  // Los que tienen decimales o no son números quedan como están.
  const INT_RE = /^(\D*?)(\d{1,3}(?:([.,])\d{3})*)(\D*)$/;
  function countUp(el, duration = 600) {
    if (!el || reduced() || el.children.length) return;
    const original = el.textContent;
    const m = original.trim().match(INT_RE);
    if (!m) return;
    const [, prefix, digits, sep, suffix] = m;
    const target = parseInt(digits.replace(/[.,]/g, ''), 10);
    if (!Number.isFinite(target) || target < 2) return;
    const fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, sep || '');
    const start = performance.now();
    const tick = now => {
      if (el.textContent !== el._vsmLast && el._vsmLast != null) return; // otro render la reemplazó
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      el._vsmLast = p < 1 ? `${prefix}${fmt(Math.round(target * eased))}${suffix}` : original;
      el.textContent = el._vsmLast;
      if (p < 1) requestAnimationFrame(tick);
      else el._vsmLast = null;
    };
    el._vsmLast = null;
    requestAnimationFrame(tick);
  }

  function animateStats(view) {
    if (!view || pace('stats') < 1) return;
    replayClass(view, 'st-animate', 1400);
    view.querySelectorAll('.st-charts, .st-kpis').forEach(row => {
      [...row.children].forEach((card, i) => card.style.setProperty('--st-i', i));
    });
    view.querySelectorAll('.st-bars').forEach(list => {
      [...list.children].forEach((bar, i) => bar.style.setProperty('--st-i', i));
    });
    view.querySelectorAll('.st-kpi__value, .st-hero__title .st-num').forEach(el => countUp(el));
  }

  // FLIP. keyOf(el) da una clave estable por tarjeta (id del disco, nombre del vendedor).
  function flipCapture(container, selector, keyOf) {
    const rects = new Map();
    if (!container || reduced()) return rects;
    container.querySelectorAll(selector).forEach(el => {
      const key = keyOf(el);
      if (key) rects.set(key, el.getBoundingClientRect());
    });
    return rects;
  }

  // Devuelve cuántas tarjetas se deslizaron. Las que ya estaban no repiten su animación de entrada.
  function flipPlay(container, selector, keyOf, before, entranceClass) {
    if (!container || !before || before.size === 0 || reduced()) return 0;
    let moved = 0;
    const viewportH = global.innerHeight || 0;
    container.querySelectorAll(selector).forEach(el => {
      const prev = before.get(keyOf(el));
      if (!prev) return;
      if (entranceClass) el.classList.remove(entranceClass);
      el.style.animation = 'none';
      const now = el.getBoundingClientRect();
      const dx = prev.left - now.left;
      const dy = prev.top - now.top;
      // Solo lo que se ve (antes o después): animar cientos de tarjetas fuera de pantalla no aporta nada.
      const visible = (now.bottom > 0 && now.top < viewportH) || (prev.bottom > 0 && prev.top < viewportH);
      if ((!dx && !dy) || !visible || typeof el.animate !== 'function') return;
      moved++;
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
        { duration: 320, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    });
    return moved;
  }

  const MotionPolish = { reduced, pace, growFrom, swapIcon, spotlight, enterView, countUp, animateStats, flipCapture, flipPlay };
  global.MotionPolish = MotionPolish;
  if (typeof module !== 'undefined' && module.exports) module.exports = MotionPolish;
})(typeof window !== 'undefined' ? window : globalThis);
