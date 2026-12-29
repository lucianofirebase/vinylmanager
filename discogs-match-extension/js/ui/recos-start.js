/**
 * Vinyl Stock Manager • "Para vos": de qué disco partir (js/ui/recos-start.js)
 * En "Gente con mi gusto" elegís uno de tus discos (js/domain/own-records.js) y la búsqueda empieza: la app abre por
 * detrás la página de Discogs que dice quiénes lo tienen, la lee y la cierra (js/infrastructure/discogs-owners.js). Si
 * no pudo, ofrece abrirla: al volver con esa página abierta, la búsqueda empieza sola.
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

const startData = ({ kind, id }, title) => `data-kind="${kind}" data-page="${Number(id)}" data-title="${escapeHTML(title)}"`;

function startRowHTML({ id, title, artist, image, where, page }) {
  return `<li><button type="button" class="recos-pick__row" data-recos-pick="${escapeHTML(id)}" ${startData(page, `${artist} - ${title}`)}>
      <span class="recos-pick__cover">${image ? `<img src="${escapeHTML(image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="material-symbols-outlined" aria-hidden="true">album</span>'}</span>
      <span class="recos-pick__text"><b>${escapeHTML(title)}</b> <span>${escapeHTML(artist)}</span> <span>${t('recos.pickFrom.' + where)}</span></span>
    </button></li>`;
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
  const next = recos.starting || recos.page, chosen = next || (data && data.from), choosing = !recos.busy && (recos.choosing || !data);
  const what = next && !(data && sameStart(data.from, next)) ? `<p class="recos-start__what">${t('recos.startWhat')}</p>` : '';
  const title = (key) => `<span class="budget-seg__title">${t(key)}</span>`;
  return `<div class="budget-seg recos-mix__start">
      ${chosen ? `${title('recos.start')} <p class="recos-start" aria-live="polite">${escapeHTML(chosen.title)}</p>${what}` : ''}
      ${choosing ? `${title(chosen ? 'recos.pickAnother' : 'recos.pick')}<p class="recos-start__what">${t('recos.pickHow')}</p>
      <input type="search" id="recos-pick-search" class="recos-pick__search" value="${escapeHTML(recos.query)}" placeholder="${t('recos.pickSearch')}" aria-label="${t('recos.pickSearch')}" autocomplete="off">
      <div class="recos-pick">${startListHTML()}</div>`
    : `<button type="button" class="recos-start__other" data-recos-pick-other${recos.busy ? ' disabled' : ''}>${t('recos.pickOther')}</button>`}
    </div>`;
}

// Para repetir la búsqueda con el mismo disco.
const recosAgainHTML = (from) => `<button type="button" class="recos__go is-quiet" ${startData(from, from.title)}>${t('recos.again')}</button>`;

// Si la app no pudo leer la página: la abrís vos y, al volver, la búsqueda empieza sola.
const openStart = (picked) => ({ label: t('recos.openPage'), run: () => {
  recos.picked = { ...picked, at: Date.now() };
  window.open(DiscogsOwners.pageUrl(picked), '_blank', 'noopener');
} });

async function searchPickedStart() {
  const picked = recos.picked;
  recos.picked = null;
  if (!picked || Date.now() - picked.at > PICK_LASTS) return;
  for (let i = 0; i < START_WAIT.tries; i++) {
    if (sameStart(await DiscogsOwners.openPage(), picked)) {
      Object.assign(recos, { choosing: false, query: '' });
      if (recosFrom() === 'people') searchRecos(picked);
      return;
    }
    await new Promise(go => setTimeout(go, START_WAIT.every));
  }
  showToast(t('recos.noPage'), 'warning', 9000);
}

document.addEventListener('click', (e) => {
  const picked = e.target.closest('#recos-view [data-page]');
  if (picked) {
    searchRecos({ kind: picked.dataset.kind, id: Number(picked.dataset.page), title: picked.dataset.title });
    if (recos.busy) document.querySelector('[data-recos-panel]').focus({ preventScroll: true }); // lo que tocaste ya no está
  }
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
