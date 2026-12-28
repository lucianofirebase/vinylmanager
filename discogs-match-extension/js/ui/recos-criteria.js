/**
 * Vinyl Stock Manager • Qué buscar en "Para vos" (js/ui/recos-criteria.js)
 * Artistas y sellos: cualquiera, de tu lista o nuevos; y el estilo. Se guarda en este navegador y vale desde la próxima
 * búsqueda. Qué significa cada opción lo decide js/domain/recommendations.js.
 *   recosCriteria() → lo elegido. recosCriteriaHTML(botón) → el control. sameRecosCriteria(a) → si es lo elegido ahora.
 * Lo dibuja js/ui/recos-view.js. Estilos: recos.css y, para los botones, .budget-seg (budget.css).
 */
const RECOS_CRITERIA_KEY = 'vsm_recos_criteria';
const RECOS_CHOICES = ['any', 'mine', 'new'];

function recosCriteria() {
  const saved = recosRead(RECOS_CRITERIA_KEY, {});
  const choice = (value) => (RECOS_CHOICES.includes(value) ? value : 'any');
  return { artists: choice(saved.artists), labels: choice(saved.labels), style: typeof saved.style === 'string' ? saved.style : '' };
}

// Las búsquedas de antes de que se pudiera elegir no guardaron su criterio: eran con todo en "Cualquiera".
const sameRecosCriteria = (used) => JSON.stringify(used || { artists: 'any', labels: 'any', style: '' }) === JSON.stringify(recosCriteria());

const canSearchRecos = ({ artists, labels, style }) => !(artists === 'new' && labels === 'new' && style === Recommendations.NEW_STYLES);

// En una frase, qué se va a buscar.
function recosCriteriaText(criteria) {
  if (!canSearchRecos(criteria)) return escapeHTML(t('recos.says.nothing'));
  const onlyNewStyles = criteria.style === Recommendations.NEW_STYLES;
  // A estilos nuevos no se llega por tus estilos: solo por tus artistas o tus sellos.
  const side = (own, other) => (onlyNewStyles && own === 'any' && other === 'new' ? 'mine' : own);
  const says = t(`recos.says.${side(criteria.artists, criteria.labels)}.${side(criteria.labels, criteria.artists)}`);
  const only = onlyNewStyles ? t('recos.says.newStyles') : criteria.style ? t('recos.says.style', { style: criteria.style }) : '';
  return escapeHTML([says, only].filter(Boolean).join(' '));
}

function recosCriteriaHTML(button) {
  const criteria = recosCriteria();
  const axis = (name) => `<div class="budget-seg" role="group" aria-label="${t('recos.' + name)}">
        <span class="budget-seg__title">${t('recos.' + name)}</span>
        <div class="budget-seg__btns">${RECOS_CHOICES.map(value => `<button type="button" class="budget-seg__btn" data-recos-axis="${name}" data-value="${value}" aria-pressed="${criteria[name] === value}">${t('recos.choice.' + value)}</button>`).join('')}</div>
      </div>`;
  const styles = Recommendations.stylesOf(state.wants);
  // El elegido sigue en la lista aunque ya no quede ningún disco de ese estilo.
  if (criteria.style && criteria.style !== Recommendations.NEW_STYLES && !styles.some(s => s.name === criteria.style)) styles.push({ name: criteria.style, n: 0 });
  const option = (value, text) => `<option value="${escapeHTML(value)}"${criteria.style === value ? ' selected' : ''}>${escapeHTML(text)}</option>`;
  return `<section class="recos-mix" aria-label="${t('recos.criteria')}">
      <div class="recos-mix__fields">${axis('artists')}${axis('labels')}
        <label class="budget-seg"><span class="budget-seg__title">${t('recos.style')}</span>
          <select id="recos-style">${option('', t('recos.choice.any'))}${option(Recommendations.NEW_STYLES, t('recos.choice.new'))}${styles.map(s => option(s.name, `${s.name} (${I18n.formatNumber(s.n)})`)).join('')}</select></label>
      </div>
      <div class="recos-mix__foot"><p class="recos-mix__says" aria-live="polite">${recosCriteriaText(criteria)}</p>${button}</div>
    </section>`;
}

// Se redibuja y el foco queda en el mismo control.
function chooseRecos(change, focusOn) {
  recosWrite(RECOS_CRITERIA_KEY, { ...recosCriteria(), ...change });
  renderRecos();
  document.querySelector(focusOn)?.focus();
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-recos-axis]');
  if (btn) chooseRecos({ [btn.dataset.recosAxis]: btn.dataset.value }, `[data-recos-axis="${btn.dataset.recosAxis}"][data-value="${btn.dataset.value}"]`);
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'recos-style') chooseRecos({ style: e.target.value }, '#recos-style');
});
