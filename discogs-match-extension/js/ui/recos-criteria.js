/**
 * Vinyl Stock Manager • Qué buscar en "Para vos" (js/ui/recos-criteria.js)
 * Artistas y sellos: cualquiera, de tu lista o nuevos; cuánta gente lo tiene o lo quiere; y el estilo. Se guarda en este
 * navegador y vale desde la próxima búsqueda. Qué significa cada opción lo decide js/domain/recommendations.js.
 *   recosCriteria() → lo elegido. recosCriteriaHTML(botón) → el control. sameRecosCriteria(a) → si es lo elegido ahora.
 *   recosReachHTML(n) → la barra de cuánta gente, y recosReachOf(guardado) → un valor de esa barra; los usa también js/ui/recos-people.js.
 * Lo dibuja js/ui/recos-view.js. Estilos: recos.css y, para los botones, .budget-seg (budget.css).
 */
const RECOS_CRITERIA_KEY = 'vsm_recos_criteria';
const RECOS_CHOICES = ['any', 'mine', 'new'];
// Los lugares de la barra: más juntos donde hay menos gente. El último, 0, es sin límite. De entrada, lo poco conocido.
const RECOS_REACH = [50, 100, 150, 200, 250, 300, 400, 500, 600, 700, 800, 900, 1000, 1250, 1500, 1750, 2000, 0];
const RECOS_REACH_START = 200;
const recosReachOf = (saved) => (RECOS_REACH.includes(Number(saved)) ? Number(saved) : RECOS_REACH_START);

function recosCriteria() {
  const saved = recosRead(RECOS_CRITERIA_KEY, {});
  const choice = (value) => (RECOS_CHOICES.includes(value) ? value : 'any');
  return { artists: choice(saved.artists), labels: choice(saved.labels), style: typeof saved.style === 'string' ? saved.style : '', reach: recosReachOf(saved.reach) };
}

// Lo que una búsqueda anterior no guardó es porque todavía no se podía elegir: era "Cualquiera".
const sameRecosCriteria = (used) => JSON.stringify({ artists: 'any', labels: 'any', style: '', reach: 0, ...used }) === JSON.stringify(recosCriteria());

const canSearchRecos = ({ artists, labels, style }) => !(artists === 'new' && labels === 'new' && style === Recommendations.NEW_STYLES);

// En una frase, qué se va a buscar.
function recosCriteriaText(criteria) {
  if (!canSearchRecos(criteria)) return escapeHTML(t('recos.says.nothing'));
  const onlyNewStyles = criteria.style === Recommendations.NEW_STYLES;
  // A estilos nuevos no se llega por tus estilos: solo por tus artistas o tus sellos.
  const side = (own, other) => (onlyNewStyles && own === 'any' && other === 'new' ? 'mine' : own);
  const says = t(`recos.says.${side(criteria.artists, criteria.labels)}.${side(criteria.labels, criteria.artists)}`);
  const only = onlyNewStyles ? t('recos.says.newStyles') : criteria.style ? t('recos.says.style', { style: criteria.style }) : '';
  const reach = criteria.reach ? t('recos.says.reach', { n: I18n.formatNumber(criteria.reach) }) : '';
  return escapeHTML([says, only, reach].filter(Boolean).join(' '));
}

const recosReachText = (n) => (n ? t('recos.upTo', { n: I18n.formatNumber(n) }) : t('recos.choice.any'));

// Un grupo de botones donde se elige uno: options = [{ value, text, on }].
function recosSegHTML(title, attributes, options) {
  return `<div class="budget-seg" role="group" aria-label="${title}">
        <span class="budget-seg__title">${title}</span>
        <div class="budget-seg__btns">${options.map(o => `<button type="button" class="budget-seg__btn" ${attributes}="${o.value}" aria-pressed="${o.on}">${o.text}</button>`).join('')}</div>
      </div>`;
}

// La barra: se arrastra o se mueve con las flechas, y al lado dice hasta cuántas personas.
function recosReachHTML(reach) {
  const at = RECOS_REACH.indexOf(reach), last = RECOS_REACH.length - 1, text = recosReachText(reach);
  return `<div class="budget-seg">
        <span class="budget-seg__title">${t('recos.reach')}</span>
        <div class="recos-reach"><input type="range" data-recos-reach min="0" max="${last}" value="${at}" style="--at: ${100 * at / last}%" aria-label="${t('recos.reach')}" aria-valuetext="${text}">
          <span class="recos-reach__now" aria-hidden="true">${text}</span></div>
      </div>`;
}

function recosCriteriaHTML(button) {
  const criteria = recosCriteria();
  const axis = (name) => recosSegHTML(t('recos.' + name), `data-recos-axis="${name}" data-value`,
    RECOS_CHOICES.map(value => ({ value, text: t('recos.choice.' + value), on: criteria[name] === value })));
  const styles = Recommendations.stylesOf(state.wants);
  // El elegido sigue en la lista aunque ya no quede ningún disco de ese estilo.
  if (criteria.style && criteria.style !== Recommendations.NEW_STYLES && !styles.some(s => s.name === criteria.style)) styles.push({ name: criteria.style, n: 0 });
  const option = (value, text) => `<option value="${escapeHTML(value)}"${criteria.style === value ? ' selected' : ''}>${escapeHTML(text)}</option>`;
  return `<section class="recos-mix" aria-label="${t('recos.criteria')}">
      <div class="recos-mix__fields">${axis('artists')}${axis('labels')}${recosReachHTML(criteria.reach)}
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
// Mientras se arrastra solo cambia lo que dice; se elige al soltar.
document.addEventListener('input', (e) => {
  if (!e.target.matches('[data-recos-reach]')) return;
  const text = recosReachText(RECOS_REACH[e.target.value]);
  e.target.style.setProperty('--at', `${100 * e.target.value / e.target.max}%`);
  e.target.setAttribute('aria-valuetext', text);
  e.target.nextElementSibling.textContent = text;
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'recos-style') chooseRecos({ style: e.target.value }, '#recos-style');
  if (!e.target.matches('[data-recos-reach]')) return;
  const reach = RECOS_REACH[e.target.value];
  if (recosFrom() === 'people') chooseRecosFrom({ limit: reach }, '[data-recos-reach]');
  else chooseRecos({ reach }, '[data-recos-reach]');
});
