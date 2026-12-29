/**
 * Vinyl Stock Manager • "Para vos": de qué disco partir (js/ui/recos-start.js)
 * En "Gente con mi gusto" elegís uno de tus discos (js/domain/own-records.js). Es un enlace a la página de Discogs que
 * dice quiénes lo tienen: la abrís vos, y al volver con esa página abierta la búsqueda empieza sola.
 *   recosStartHTML(data) → el disco elegido o el buscador. searchPickedStart() → al volver (backToRecos, js/ui/recos-view.js).
 *   keepOwnRecords(user, wants, owned) → lo que leyó una búsqueda. recos.own: { user, wants, owned, loading, failedAt };
 *   se lee una vez por sesión y, si algo falló, de nuevo al minuto. Estilos: recos.css.
 */
const START_SHOWN = 6;
const START_WAIT = { tries: 8, every: 1000 }; // la página puede estar cargando todavía
const PICK_LASTS = 10 * 60000;
const sameStart = (a, b) => Boolean(a && b) && a.kind === b.kind && a.id === b.id;

function keepOwnRecords(user, wants, owned) {
  recos.own = { user, wants, owned, failedAt: wants && owned ? 0 : Date.now() };
}

async function loadOwnRecords() {
  const user = DiscogsOAuth.getUsername(), before = recos.own && recos.own.user === user ? recos.own : null;
  if (recos.busy || (before && (before.loading || !before.failedAt || Date.now() - before.failedAt < 60000))) return;
  if (!before && recos.own) Object.assign(recos, { query: '', choosing: false, picked: null }); // cambió la cuenta
  const mine = recos.own = { ...before, user, loading: true, failedAt: 0 };
  if (!before) renderRecos();
  const wants = await DiscogsLibrary.wants(user).catch(() => null);
  const owned = wants && await DiscogsLibrary.collection(user).catch(() => null);
  if (recos.own !== mine) return; // cambió la cuenta o lo leyó una búsqueda
  keepOwnRecords(user, wants, owned);
  paintStartList();
}

// Se abre en otra pestaña y, al volver, la búsqueda empieza sola.
const startLink = ({ kind, id }) => `href="https://www.discogs.com/${kind}/stats/${Number(id)}" target="_blank" rel="noopener" data-kind="${kind}" data-page="${Number(id)}"`;

function startRowHTML({ id, title, artist, image, where, page }) {
  return `<li><a class="recos-pick__row" data-recos-pick="${escapeHTML(id)}" ${startLink(page)}>
      <span class="recos-pick__cover">${image ? `<img src="${escapeHTML(image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="material-symbols-outlined" aria-hidden="true">album</span>'}</span>
      <span class="recos-pick__text"><b>${escapeHTML(title)}</b> <span>${escapeHTML(artist)}</span> <span>${t('recos.pickFrom.' + where)}</span></span>
    </a></li>`;
}

function startListHTML() {
  const own = recos.own || {};
  const favorites = new Set((state.wants || []).filter(w => w.isPriority).map(w => String(w.id)));
  const all = OwnRecords.merge(own.wants, own.owned, favorites), found = OwnRecords.find(all, recos.query);
  const more = found.length - START_SHOWN;
  const note = !own.wants ? t(own.failedAt ? 'recos.pickFailed' : 'recos.reading') : [
    !all.length ? t('recos.pickNone') : !found.length ? t('recos.pickEmpty') : more > 0 ? t('recos.pickMore', { n: more }) : '',
    own.owned ? '' : t('recos.pickOnlyList')
  ].filter(Boolean).join(' ');
  return `<ul class="recos-pick__list">${found.slice(0, START_SHOWN).map(startRowHTML).join('')}</ul><p class="recos-pick__note" role="status">${note}</p>`;
}
function paintStartList() {
  const list = document.querySelector('.recos-pick');
  if (list) list.innerHTML = startListHTML();
}

// data: lo último que se encontró. Con resultados, el buscador espera a que lo pidas para no taparlos.
function recosStartHTML(data) {
  const chosen = recos.page || (data && data.from), choosing = !recos.busy && (recos.choosing || !data);
  const what = recos.page && !(data && sameStart(data.from, recos.page)) ? `<p class="recos-start__what">${t('recos.startWhat')}</p>` : '';
  const title = (key) => `<span class="budget-seg__title">${t(key)}</span>`;
  return `<div class="budget-seg recos-mix__start">
      ${chosen ? `${title('recos.start')} <p class="recos-start" aria-live="polite">${escapeHTML(chosen.title)}</p>${what}` : ''}
      ${choosing ? `${title(chosen ? 'recos.pickAnother' : 'recos.pick')}<p class="recos-start__what">${t('recos.pickHow')}</p>
      <input type="search" id="recos-pick-search" class="recos-pick__search" value="${escapeHTML(recos.query)}" placeholder="${t('recos.pickSearch')}" aria-label="${t('recos.pickSearch')}" autocomplete="off">
      <div class="recos-pick">${startListHTML()}</div>`
    : `<button type="button" class="recos-start__other" data-recos-pick-other${recos.busy ? ' disabled' : ''}>${t('recos.pickOther')}</button>`}
    </div>`;
}

// Para repetir la búsqueda si ya cerraste la página.
const recosReopenHTML = (from) => `<a class="recos__go is-quiet" ${startLink(from)}>${t('recos.reopen')}</a>`;

async function searchPickedStart() {
  const picked = recos.picked;
  recos.picked = null;
  if (!picked || Date.now() - picked.at > PICK_LASTS) return;
  for (let i = 0; i < START_WAIT.tries; i++) {
    if (sameStart(await DiscogsOwners.openPage(), picked)) {
      Object.assign(recos, { choosing: false, query: '' });
      if (recosFrom() === 'people') searchRecos();
      return;
    }
    await new Promise(go => setTimeout(go, START_WAIT.every));
  }
  showToast(t('recos.noPage'), 'warning', 9000);
}

// Con el botón del medio también se abre.
function pickStart(e) {
  const link = e.target.closest('#recos-view a[data-page]');
  if (link && e.button < 2) recos.picked = { kind: link.dataset.kind, id: Number(link.dataset.page), at: Date.now() };
}
document.addEventListener('auxclick', pickStart);
document.addEventListener('click', (e) => {
  pickStart(e);
  if (!e.target.closest('[data-recos-pick-other]')) return;
  recos.choosing = true;
  renderRecos();
  document.getElementById('recos-pick-search').focus();
});
document.addEventListener('input', (e) => {
  if (e.target.id !== 'recos-pick-search') return;
  recos.query = e.target.value;
  paintStartList();
  loadOwnRecords();
});
