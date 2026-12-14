/**
 * Desplegable propio para todos los <select> de la app (también los que arman los renderers).
 * El <select> nativo sigue siendo la fuente de verdad y lo que se ve cerrado: solo se reemplaza
 * la lista que abre el sistema operativo (que no respeta el estilo ni el tema). Al elegir, se
 * asigna el valor y se disparan input + change, así todos los listeners existentes siguen igual.
 * En pantallas táctiles se deja el selector nativo (en el celular es más cómodo).
 * No expone globales.
 */
(function () {
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  let pop = null;
  let current = null;
  let active = -1;
  let items = [];
  let typed = '';
  let typedTimer = null;

  function usable(select) {
    return select && select.tagName === 'SELECT' && !select.multiple && !(select.size > 1) && !select.disabled && !select.hasAttribute('data-native-select');
  }

  function anchorOf(select) {
    return select.closest('.hdr-chip, .hdr-menu__row, [data-select-anchor]') || select;
  }

  function build(select) {
    if (!pop) {
      pop = document.createElement('div');
      pop.id = 'select-popover';
      pop.setAttribute('role', 'listbox');
      pop.addEventListener('mousedown', e => e.preventDefault());
      pop.addEventListener('click', e => {
        const li = e.target.closest('[data-index]');
        if (li && !li.hasAttribute('aria-disabled')) pick(+li.getAttribute('data-index'));
      });
      pop.addEventListener('mousemove', e => {
        const li = e.target.closest('[data-index]');
        if (li && !li.hasAttribute('aria-disabled')) setActive(items.indexOf(li));
      });
      document.body.appendChild(pop);
    }
    pop.innerHTML = '';
    items = [];
    const add = (opt) => {
      if (opt.hidden || opt.style.display === 'none') return;
      const li = document.createElement('div');
      li.className = 'select-popover__item';
      li.setAttribute('role', 'option');
      li.setAttribute('data-index', String(opt.index));
      li.textContent = opt.textContent.trim();
      if (opt.disabled) li.setAttribute('aria-disabled', 'true');
      if (opt.index === select.selectedIndex) li.setAttribute('aria-selected', 'true');
      pop.appendChild(li);
      items.push(li);
    };
    [...select.children].forEach(child => {
      if (child.tagName === 'OPTGROUP') {
        const h = document.createElement('div');
        h.className = 'select-popover__group';
        h.textContent = child.label;
        pop.appendChild(h);
        [...child.children].forEach(add);
      } else if (child.tagName === 'OPTION') add(child);
    });
  }

  function place(select) {
    const a = anchorOf(select).getBoundingClientRect();
    pop.style.minWidth = Math.max(160, Math.round(a.width)) + 'px';
    pop.style.left = '0px';
    pop.style.top = '0px';
    pop.classList.add('is-open');
    const p = pop.getBoundingClientRect();
    const below = window.innerHeight - a.bottom - 8;
    const up = below < Math.min(p.height, 220) && a.top > below;
    let top = up ? a.top - p.height - 6 : a.bottom + 6;
    top = Math.max(6, Math.min(top, window.innerHeight - p.height - 6));
    const left = Math.max(6, Math.min(a.left, window.innerWidth - p.width - 6));
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
  }

  function setActive(i) {
    if (i < 0 || i >= items.length) return;
    if (items[active]) items[active].classList.remove('is-active');
    active = i;
    items[active].classList.add('is-active');
    items[active].scrollIntoView({ block: 'nearest' });
  }

  function step(dir) {
    let i = active;
    for (let n = 0; n < items.length; n++) {
      i = (i + dir + items.length) % items.length;
      if (!items[i].hasAttribute('aria-disabled')) return setActive(i);
    }
  }

  function open(select) {
    if (current === select) return close();
    close();
    current = select;
    build(select);
    place(select);
    const sel = items.findIndex(li => li.getAttribute('aria-selected') === 'true');
    active = -1;
    setActive(sel >= 0 ? sel : 0);
    select.setAttribute('aria-expanded', 'true');
    anchorOf(select).classList.add('is-select-open');
    select.focus({ preventScroll: true });
  }

  function close() {
    if (!current) return;
    current.setAttribute('aria-expanded', 'false');
    anchorOf(current).classList.remove('is-select-open');
    current = null;
    if (pop) pop.classList.remove('is-open');
  }

  function pick(optionIndex) {
    const select = current;
    close();
    if (!select || optionIndex === select.selectedIndex) return;
    select.selectedIndex = optionIndex;
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }

  if (coarse) return;

  document.addEventListener('mousedown', e => {
    if (pop && pop.contains(e.target)) return;
    const select = e.target.closest && e.target.closest('select');
    if (e.button === 0 && usable(select)) {
      e.preventDefault();
      open(select);
      return;
    }
    close();
  }, true);

  // Clic sobre el chip o la fila que envuelve al select (fuera del select mismo) también lo abre.
  document.addEventListener('click', e => {
    const wrap = e.target.closest && e.target.closest('.hdr-chip, .hdr-menu__row--select');
    if (!wrap || e.target.closest('select')) return;
    const select = wrap.querySelector('select');
    if (usable(select)) { e.preventDefault(); open(select); }
  });

  document.addEventListener('keydown', e => {
    if (!current) {
      const select = e.target;
      if (usable(select) && (e.key === ' ' || e.key === 'Enter' || e.key === 'F4' || (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')))) {
        e.preventDefault();
        open(select);
      }
      return;
    }
    if (e.key === 'ArrowDown') { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); step(-1); }
    else if (e.key === 'Home') { e.preventDefault(); active = -1; step(1); }
    else if (e.key === 'End') { e.preventDefault(); active = 0; step(-1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (items[active]) pick(+items[active].getAttribute('data-index')); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); }
    else if (e.key === 'Tab') close();
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      // Escribir salta a la primera opción que empieza con esas letras.
      clearTimeout(typedTimer);
      typed += e.key.toLowerCase();
      typedTimer = setTimeout(() => { typed = ''; }, 700);
      const i = items.findIndex(li => !li.hasAttribute('aria-disabled') && li.textContent.toLowerCase().startsWith(typed));
      if (i >= 0) setActive(i);
    }
  }, true);

  window.addEventListener('scroll', e => { if (!pop || !pop.contains(e.target)) close(); }, true);
  window.addEventListener('resize', close);
  window.addEventListener('blur', close);
})();
