/**
 * Cartelitos [data-tooltip] en una capa propia, por encima de todo.
 * Los ::before/::after de dashboard.css quedaban recortados por cualquier contenedor con overflow
 * (tablas de vendedores, tarjetas): un z-index no sale de ese recorte. Esta capa es un único
 * elemento position:fixed colgado de <body>, que copia el texto y la posición (data-tooltip-pos)
 * del elemento señalado y se mantiene dentro de la ventana. motion.css apaga los pseudo-elementos.
 * También reemplaza los title="" (cartel del sistema operativo) por este mismo cartel.
 */
(function () {
  const SHOW_DELAY_MS = 320;
  const WARM_MS = 300; // recién se veía otro: al pasar de un botón al de al lado, el siguiente sale al instante
  const GAP = 8;
  const MARGIN = 6;
  let layer = null;
  let current = null;
  let timer = null;
  let warmUntil = 0;

  function ensureLayer() {
    if (layer) return layer;
    layer = document.createElement('div');
    layer.id = 'tooltip-layer';
    layer.setAttribute('role', 'tooltip');
    layer.innerHTML = '<span class="tooltip-layer-text"></span><span class="tooltip-layer-arrow"></span>';
    document.body.appendChild(layer);
    return layer;
  }

  function place(target) {
    const el = ensureLayer();
    const text = target.getAttribute('data-tooltip');
    if (!text) return hide();
    el.querySelector('.tooltip-layer-text').textContent = text;
    el.classList.remove('is-visible');
    el.style.left = '0px';
    el.style.top = '0px';
    const r = target.getBoundingClientRect();
    const t = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let pos = target.getAttribute('data-tooltip-pos') || 'top';
    // Si no entra del lado pedido, se da vuelta.
    if (pos === 'top' && r.top - t.height - GAP < MARGIN) pos = 'bottom';
    else if (pos === 'bottom' && r.bottom + t.height + GAP > vh - MARGIN) pos = 'top';
    else if (pos === 'left' && r.left - t.width - GAP < MARGIN) pos = 'right';
    else if (pos === 'right' && r.right + t.width + GAP > vw - MARGIN) pos = 'left';

    let left;
    let top;
    if (pos === 'top' || pos === 'bottom') {
      left = r.left + r.width / 2 - t.width / 2;
      top = pos === 'top' ? r.top - t.height - GAP : r.bottom + GAP;
    } else {
      top = r.top + r.height / 2 - t.height / 2;
      left = pos === 'left' ? r.left - t.width - GAP : r.right + GAP;
    }
    left = Math.max(MARGIN, Math.min(left, vw - t.width - MARGIN));
    top = Math.max(MARGIN, Math.min(top, vh - t.height - MARGIN));
    el.style.left = Math.round(left) + 'px';
    el.style.top = Math.round(top) + 'px';
    // La flecha apunta al centro del elemento aunque la burbuja se haya corrido para entrar en pantalla.
    const arrow = el.querySelector('.tooltip-layer-arrow');
    arrow.style.left = (pos === 'top' || pos === 'bottom') ? Math.round(r.left + r.width / 2 - left) + 'px' : '';
    arrow.style.top = (pos === 'left' || pos === 'right') ? Math.round(r.top + r.height / 2 - top) + 'px' : '';
    el.setAttribute('data-pos', pos);
    el.classList.add('is-visible');
  }

  // warm: se pasó a otro lado (no fue un clic, un scroll ni Escape).
  function hide(warm) {
    if (warm !== true) warmUntil = 0;
    else if (layer && layer.classList.contains('is-visible')) warmUntil = Date.now() + WARM_MS;
    clearTimeout(timer);
    timer = null;
    current = null;
    if (layer) layer.classList.remove('is-visible');
  }

  // Los title="" muestran el cartel del sistema operativo (y a veces junto con el nuestro):
  // al pasar el mouse se pasan a data-tooltip y se quita el title.
  function adoptTitle(start) {
    const el = start && start.closest ? start.closest('[title]') : null;
    if (!el || el instanceof SVGElement) return;
    const text = el.getAttribute('title');
    el.removeAttribute('title');
    if (!text) return;
    if (!el.hasAttribute('data-tooltip') || el.hasAttribute('data-tooltip-from-title')) {
      el.setAttribute('data-tooltip', text);
      el.setAttribute('data-tooltip-from-title', '');
    }
    if (!el.getAttribute('aria-label') && !el.textContent.trim()) el.setAttribute('aria-label', text);
  }

  function onEnter(e) {
    if (e.type === 'mouseover') adoptTitle(e.target);
    // Con el foco solo se muestra si llegó por teclado (un clic también enfoca el botón).
    if (e.type === 'focusin' && e.target.matches && !e.target.matches(':focus-visible')) return;
    const target = e.target && e.target.closest ? e.target.closest('[data-tooltip]') : null;
    if (target === current) return;
    hide(true);
    if (!target) return;
    current = target;
    const warm = Date.now() < warmUntil;
    ensureLayer().classList.toggle('is-warm', warm);
    if (warm) { place(target); return; }
    timer = setTimeout(() => { if (current === target && target.isConnected) place(target); }, SHOW_DELAY_MS);
  }

  function onLeave(e) {
    if (!current) return;
    const to = e.relatedTarget;
    if (to && current.contains(to)) return;
    hide(true);
  }

  document.documentElement.classList.add('js-tooltips');
  document.addEventListener('mouseover', onEnter);
  document.addEventListener('mouseout', onLeave);
  document.addEventListener('focusin', onEnter);
  document.addEventListener('focusout', () => hide(true));
  document.addEventListener('mousedown', hide, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
  window.addEventListener('scroll', hide, true);
  window.addEventListener('resize', hide);
})();
