/**
 * Vinyl Stock Manager • Ayuda de "Para vos" (js/ui/recos-help.js)
 * El botón "?" de arriba a la derecha explica, en preguntas y respuestas, cómo se eligen los discos con la forma de buscar
 * que está a la vista. Cuenta las reglas de js/domain/recommendations.js y shared-taste.js: si cambian, cambia recos.help.*
 *   recosHelpHTML() → el botón, que dibuja js/ui/recos-view.js. Estilos: recos.css.
 */
const RECOS_HELP = {
  list: ['listFrom', 'listFirst', 'choices', 'style', 'reach', 'out'],
  people: ['peopleFrom', 'peopleWho', 'peopleFirst', 'reach', 'out', 'peopleWait']
};

const recosHelpHTML = () => `<button type="button" class="recos-help__open" data-recos-help aria-haspopup="dialog" aria-label="${t('recos.help')}" data-tooltip="${t('recos.help')}" data-tooltip-pos="left">?</button>`;

function openRecosHelp() {
  const from = recosFrom();
  const reach = from === 'people' ? peopleReach() || PEOPLE_REACH : recosCriteria().reach || RECOS_REACH[0]; // con "Cualquiera", el ejemplo es el de entrada
  const numbers = { reach: I18n.formatNumber(reach), checks: PEOPLE_CHECKS, enough: PEOPLE_ENOUGH, records: DiscogsOwners.RECENT, min: SharedTaste.MIN_SHARED, artist: Recommendations.PER_ARTIST, label: Recommendations.PER_LABEL };
  const dialog = document.createElement('dialog');
  dialog.className = 'recos-help';
  dialog.setAttribute('aria-labelledby', 'recos-help-title');
  dialog.innerHTML = `<div class="recos-help__box">
      <div class="recos-help__head"><h2 id="recos-help-title">${t('recos.help')}</h2>
        <button type="button" class="recos-help__close" data-help-close aria-label="${t('h.cerrar_2')}"><span class="material-symbols-outlined" aria-hidden="true">close</span></button></div>
      ${RECOS_HELP[from].map(k => `<h3>${t(`recos.help.${k}.q`, numbers)}</h3><p>${t(`recos.help.${k}.a`, numbers)}</p>`).join('')}
    </div>`;
  // Fuera de la caja, el evento llega al propio dialog. Se mira dónde empezó: seleccionar texto y soltar afuera no la cierra.
  dialog.addEventListener('mousedown', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('click', (e) => { if (e.target.closest('[data-help-close]')) dialog.close(); });
  dialog.addEventListener('keydown', (e) => e.stopPropagation()); // Escape cierra solo la ayuda
  dialog.addEventListener('close', () => {
    dialog.remove();
    document.querySelector('[data-recos-help]')?.focus({ preventScroll: true }); // la pestaña pudo redibujarse
  });
  document.body.append(dialog);
  dialog.showModal();
}

document.addEventListener('click', (e) => { if (e.target.closest('[data-recos-help]')) openRecosHelp(); });
