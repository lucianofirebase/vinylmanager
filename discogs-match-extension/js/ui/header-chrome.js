/**
 * Header: menús desplegables ("Actualizar lista ▾" y ⚙) y estado visual de los filtros.
 * - [data-menu-toggle="id"] abre/cierra el menú #id; se cierra al hacer clic afuera, con Escape
 *   o al elegir una acción del menú. Los botones de adentro conservan sus ids y listeners.
 * - Un filtro [data-filter-chip] se marca (.is-set) cuando su valor difiere del inicial
 *   ("Restablecer filtros" vuelve todos a esos valores). Cada select se ajusta al ancho del
 *   texto elegido, no al de su opción más larga.
 * No expone globales.
 */
(function () {
  function closeAll(except) {
    document.querySelectorAll('[data-menu-toggle]').forEach(btn => {
      const menu = document.getElementById(btn.getAttribute('data-menu-toggle'));
      if (!menu || menu === except) return;
      menu.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    });
  }

  function bindMenus() {
    document.querySelectorAll('[data-menu-toggle]').forEach(btn => {
      const menu = document.getElementById(btn.getAttribute('data-menu-toggle'));
      if (!menu) return;
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const open = menu.hidden;
        closeAll(menu);
        menu.hidden = !open;
        btn.setAttribute('aria-expanded', String(open));
      });
      // Elegir una acción cierra el menú (los selects de país/moneda no: se cambian ahí mismo).
      menu.addEventListener('click', e => {
        const action = e.target.closest('button, [role="menuitem"]');
        if (action && !action.closest('.hdr-menu__row--select')) setTimeout(() => closeAll(), 0);
      });
    });
    // #user-card detiene la propagación: su menú de cuenta se ubica antes de cerrar este.
    const userCard = document.getElementById('user-card');
    if (userCard) {
      userCard.addEventListener('click', () => setTimeout(() => closeAll(), 0));
      userCard.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); userCard.click(); } });
    }
    document.addEventListener('click', e => {
      if (e.target.closest('[data-menu-root], #input-fallback, #select-popover')) return;
      closeAll();
    });
    // Escape con un menú abierto solo cierra el menú: no llega al "volver atrás" global de la app.
    window.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || !document.querySelector('.hdr-menu:not([hidden])')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      closeAll();
    }, true);
  }

  function chipSelects() {
    return [...document.querySelectorAll('[data-filter-chip]')].map(chip => ({ chip, select: chip.querySelector('select') })).filter(x => x.select);
  }
  function resettable() {
    return [...document.querySelectorAll('#filter-toolbar select, #filter-toolbar input[type="checkbox"]')];
  }
  // Sin opción marcada en el HTML, la primera (el origen se arma con los países encontrados: "Cualquier país").
  function defaultValue(select) {
    const def = [...select.options].find(o => o.defaultSelected) || select.options[0];
    return def ? def.value : '';
  }
  function isDefault(el) {
    if (el.type === 'checkbox') return el.checked === el.defaultChecked || el.disabled;
    return el.value === defaultValue(el);
  }

  let measurer = null;
  function fitSelect(select) {
    const opt = select.options[select.selectedIndex];
    if (!opt) return;
    if (!measurer) {
      measurer = document.createElement('span');
      measurer.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;left:-9999px;top:0;font:inherit;font-weight:600';
    }
    // Se mide dentro del mismo contenedor, así hereda exactamente la tipografía del select.
    select.parentElement.appendChild(measurer);
    measurer.textContent = opt.textContent.trim();
    const w = measurer.getBoundingClientRect().width;
    measurer.remove();
    if (w > 0) select.style.width = Math.ceil(w) + 8 + 'px';
  }

  function refreshFilters() {
    chipSelects().forEach(({ chip, select }) => {
      chip.classList.toggle('is-set', !isDefault(select));
      fitSelect(select);
    });
    document.querySelectorAll('[data-fit-select] select').forEach(fitSelect);
    const reset = document.getElementById('btn-reset-filters');
    if (reset) reset.hidden = resettable().every(isDefault);
  }

  function bindFilters() {
    const toolbar = document.getElementById('filter-toolbar');
    if (!toolbar) return;
    toolbar.addEventListener('change', refreshFilters);
    // Los filtros guardados se restauran por código (sin evento change): se refresca al mostrarse la barra.
    new MutationObserver(refreshFilters).observe(toolbar, { attributes: true, attributeFilter: ['style'] });
    const reset = document.getElementById('btn-reset-filters');
    if (reset) {
      reset.addEventListener('click', () => {
        resettable().filter(el => !isDefault(el)).forEach(el => {
          if (el.type === 'checkbox') el.checked = el.defaultChecked;
          else el.value = defaultValue(el);
          el.dispatchEvent(new Event('change', { bubbles: true }));
        });
        refreshFilters();
      });
    }
    refreshFilters();
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindMenus();
    bindFilters();
  });
  // Otro idioma, otro largo de texto: los chips se vuelven a medir.
  document.addEventListener('vsm:language-change', refreshFilters);
})();
