/**
 * Vinyl Stock Manager • Pila de avisos (js/ui/toast-stack.js)
 * Con 3 avisos o más a la vez, los viejos se juntan detrás del último; al pasar el mouse (o tocar) se despliegan.
 * Nunca se tapa una advertencia ni un error: si hay alguno detrás, se ven todos.
 * ToastStack.layout(container) ubica los avisos; lo llama showToast (js/renderers.js) al agregar y al sacar uno.
 */
(function (global) {
  'use strict';

  const GAP = 8, PEEK = 9, MIN_PILE = 3;

  function layout(container) {
    if (!container.dataset.stack) {
      container.dataset.stack = '1';
      ['pointerenter', 'pointerleave'].forEach(type => container.addEventListener(type, () => layout(container)));
    }
    const items = [...container.querySelectorAll('.toast-item')].reverse(); // el último, adelante
    const hiddenProblem = items.slice(1).some(el => el.matches('.warning, .error'));
    const piled = items.length >= MIN_PILE && !hiddenProblem && !container.matches(':hover');
    container.classList.toggle('is-piled', piled);
    items.forEach(el => { el.style.height = ''; });
    const heights = items.map(el => el.offsetHeight);
    let offset = 0;
    items.forEach((el, i) => {
      el.style.zIndex = String(items.length - i);
      el.style.height = piled && i ? `${heights[0]}px` : '';
      el.style.setProperty('--toast-y', `${piled ? -PEEK * Math.min(i, 2) : -offset}px`);
      el.style.setProperty('--toast-scale', piled ? 1 - 0.05 * Math.min(i, 2) : 1);
      offset += heights[i] + GAP;
    });
  }

  global.ToastStack = { layout };
})(window);
