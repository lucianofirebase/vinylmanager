/**
 * Vinyl Stock Manager • Pestaña "Para vos" (js/ui/recos-view.js)
 * Discos que no están en tu lista ni en tu colección, a partir de los artistas, sellos y estilos que más se repiten en tu
 * lista (js/domain/recommendations.js), con el criterio que elijas (js/ui/recos-criteria.js), o de la gente que comparte
 * discos con vos (js/ui/recos-people.js). Se buscan cuando lo pedís y quedan guardados hasta que los busques de nuevo.
 * renderRecos() → la llama switchTab. Para el detalle de un disco (js/modals.js): recommendedRecord(id) → sus datos;
 * showInspectorReco(id) → los botones para agregarlo o descartarlo mientras se escucha. Estilos: recos.css.
 */
const RECOS_KEYS = { list: 'vsm_recos', people: 'vsm_recos_people' }, RECOS_NO_KEY = 'vsm_recos_no', RECOS_ADDED_KEY = 'vsm_recos_added';
const RECOS_PAGE = 24;
const recos = { busy: false, progress: '', done: 0, shown: RECOS_PAGE, saving: new Set(), added: null, from: null, page: null, data: null, checkedAt: 0, checking: false, waiting: new Map(),
  own: null, query: '', choosing: false, starting: null, startedAt: 0, picked: null }; // js/ui/recos-start.js

function recosRead(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
}
function recosWrite(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* sin lugar: vale para esta sesión */ }
}

// { user, at, items, noCollection } y, según de dónde se parte, { criteria, failed } o { from, people, mates, unread }.
// Lo de otra cuenta no vale.
function recosData() {
  if (!recos.data) recos.data = recosRead(RECOS_KEYS[recosFrom()], null);
  return recos.data && recos.data.user === DiscogsOAuth.getUsername() ? recos.data : null;
}

function recommendedRecord(releaseId) {
  const r = (recosData()?.items || []).find(x => String(x.id) === String(releaseId));
  return r && { title: r.title, artist: r.artist, image: r.image, year: r.year, formats: r.formats, labels: [r.label, r.catno].filter(Boolean).join(' - ') };
}

// Lo que ya está en tu lista queda marcado. Se guarda acá y no se mira en state.wants, porque al restaurar un análisis
// vuelve la lista de ese momento. Si todavía no se guardó nada, vale state.wants.
function recosAdded() {
  if (!recos.added) recos.added = recosRead(RECOS_ADDED_KEY, null);
  const saved = recos.added && recos.added.user === DiscogsOAuth.getUsername();
  return new Set(saved ? recos.added.ids : (state.wants || []).map(w => String(w.id)));
}
function saveRecosAdded(ids) {
  if (!DiscogsOAuth.isConnected()) return;
  recos.added = { user: DiscogsOAuth.getUsername(), ids: [...ids] };
  recosWrite(RECOS_ADDED_KEY, recos.added);
}
// La lista recién leída de Discogs manda: ahí se ve lo que agregaste o sacaste en su página (también la llama js/scanner.js).
// before: recosAdded() al empezar a leer. Lo agregado o deshecho acá desde entonces puede no estar en lo leído.
function syncRecosAdded(wants, before) {
  const ids = new Set(wants.map(w => String(w.id))), now = recosAdded();
  recos.checkedAt = Date.now();
  now.forEach(id => { if (!before.has(id)) ids.add(id); });
  before.forEach(id => { if (!now.has(id)) ids.delete(id); });
  saveRecosAdded(ids);
  if (state.currentTab === 'recos') renderRecos();
}

// Lo que agregás en discogs.com no pasa por la app: se mira la lista al volver y al entrar a la pestaña (una vez por
// minuto, como mucho). Si la app te mandó a agregarlo allá y todavía no figura, vuelve a mirar unas veces más.
const RECOS_RECHECK = [3000, 6000, 12000, 20000];
const awaitsAdded = () => [...recos.waiting].some(([id, since]) => Date.now() - since < 10 * 60000 && !recosAdded().has(id));
async function markAddedInDiscogs(cameBack, again = 0) {
  const due = (cameBack && awaitsAdded()) || Date.now() - recos.checkedAt > (cameBack ? 10000 : 60000);
  if (!due || recos.checking || recos.busy || state.isScanning || state.wantsLoading || !DiscogsOAuth.isConnected() || !recosData()) return;
  const user = DiscogsOAuth.getUsername(), before = recosAdded(), offered = new Set(recosData().items.map(r => String(r.id)));
  recos.checking = true;
  recos.checkedAt = Date.now();
  try {
    const found = (await DiscogsLibrary.latestWants(user)).filter(w => offered.has(String(w.id)) && !before.has(String(w.id)));
    if (found.length && DiscogsOAuth.getUsername() === user) {
      if (state.wants.length) state.wants.push(...found.map(WantlistSync.fromApiItem).filter(f => !state.wants.some(w => String(w.id) === String(f.id))));
      saveRecosAdded(new Set([...recosAdded(), ...found.map(w => String(w.id))]));
      wantsChanged();
    }
  } catch (e) { /* se mira la próxima vez */ }
  recos.checking = false;
  if (!cameBack || !awaitsAdded() || again >= RECOS_RECHECK.length) return;
  clearTimeout(recos.recheck);
  recos.recheck = setTimeout(() => { if (!document.hidden && state.currentTab === 'recos') markAddedInDiscogs(true, again + 1); }, RECOS_RECHECK[again]);
}

function visibleRecos() {
  const added = recosAdded(), dismissed = new Set(recosRead(RECOS_NO_KEY, []));
  return (recosData()?.items || []).filter(r => added.has(String(r.id)) || !dismissed.has(String(r.id)));
}

function recoAddHTML(id, added) {
  const saving = recos.saving.has(id);
  return `<button type="button" class="reco__add${added ? ' is-added' : ''}" data-reco-add="${id}"${added || saving ? ' disabled' : ''}>${t(added ? 'recos.added' : saving ? 'recos.adding' : 'recos.add')}</button>`;
}

// Solo si el detalle se abrió desde esta pestaña. Los botones siguen aunque una búsqueda nueva cambie los resultados.
function showInspectorReco(releaseId) {
  const here = document.getElementById('recos-view').offsetParent; // la pestaña a la vista
  document.getElementById('inspector-reco').dataset.reco = here && recommendedRecord(releaseId) ? releaseId : '';
  paintInspectorReco();
}
function paintInspectorReco() {
  const bar = document.getElementById('inspector-reco'), id = bar.dataset.reco, added = recosAdded().has(id);
  const focused = bar.contains(document.activeElement);
  bar.hidden = !id;
  bar.innerHTML = !id ? '' : recoAddHTML(id, added) + (added ? '' : `<button type="button" class="reco__skip" data-reco-no="${id}"${recos.saving.has(id) ? ' disabled' : ''}>${t('recos.no')}</button>`);
  if (focused) (bar.querySelector('.reco__add:enabled') || document.getElementById('btn-close-inspector-modal')).focus();
}

function recoCardHTML(r, inList) {
  const id = String(r.id);
  const added = inList.has(id);
  const why = r.reasons.map(x => t({ artist: 'recos.byArtist', label: 'recos.byLabel', style: 'recos.byStyle', people: 'recos.byPeople' }[x.kind], { n: x.n, name: escapeHTML(x.name), shared: x.shared })).join(' ');
  const known = r.want !== null && r.have !== null;
  const meta = [r.year, r.label].filter(Boolean).map(escapeHTML).join(', ');
  return `<li class="reco" data-reco="${id}">
      <button type="button" class="reco__open" data-inspect-release="${id}">
        <span class="reco__cover">${r.image ? `<img src="${escapeHTML(r.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="material-symbols-outlined" aria-hidden="true">album</span>'}</span>
        <b class="reco__title">${escapeHTML(r.title)}</b>
        <span class="reco__artist">${escapeHTML(r.artist)}</span>
      </button>
      <span class="reco__meta">${meta}</span>
      <p class="reco__why">${why}</p>
      <span class="reco__meta">${known ? t('recos.community', { want: I18n.formatNumber(r.want), have: I18n.formatNumber(r.have) }) : t('recos.communityNone')}</span>
      <div class="reco__actions">
        ${recoAddHTML(id, added)}
        ${added ? '' : `<button type="button" class="reco__no" data-reco-no="${id}"${recos.saving.has(id) ? ' disabled' : ''} aria-label="${escapeHTML(t('recos.noFor', { title: r.title }))}" data-tooltip="${t('recos.no')}"><span class="material-symbols-outlined" aria-hidden="true">close</span></button>`}
      </div>
    </li>`;
}

function recosGoHTML(text, { quiet, off }) {
  return `<button type="button" class="recos__go${recos.busy ? ' is-busy' : quiet ? ' is-quiet' : ''}" style="--done: ${recos.done}%" data-recos-go${recos.busy || off ? ' disabled' : ''}>${recos.busy ? recos.progress : text}</button>`;
}

function tasteResults(data, items) {
  return { items, count: t('recos.count', { n: items.length }), note: data.failed ? t('recos.partial', { n: data.failed }) : '', empty: t('recos.empty') };
}

function recosBodyHTML() {
  if (!DiscogsOAuth.isConnected()) return `<p class="recos__note">${t('recos.connect')}</p>`;
  const data = recosData(), people = recosFrom() === 'people';
  const same = data && (people || sameRecosCriteria(data.criteria));
  const search = recosFromHTML() + (people ? recosPeopleHTML(data)
    : recosCriteriaHTML(recosGoHTML(t(!data ? 'recos.go' : same ? 'recos.again' : 'recos.goNew'), { quiet: same, off: !canSearchRecos(recosCriteria()) })));
  if (!data) return search;
  const { items, count, note, empty } = (people ? peopleResults : tasteResults)(data, visibleRecos());
  const inList = recosAdded();
  const said = [data.noCollection && t('recos.noCollection'), note].filter(Boolean).map(x => `<p class="recos__note">${x}</p>`).join('');
  const stale = same || recos.busy ? '' : `<span class="recos__stale">${t('recos.stale')}</span>`;
  return `${search}<div class="recos__bar"><span>${count}</span>${stale}</div>${said}
    ${items.length ? `<ul class="recos__grid">${items.slice(0, recos.shown).map(r => recoCardHTML(r, inList)).join('')}</ul>` : `<p class="recos__note">${empty}</p>`}
    ${items.length > recos.shown ? `<button type="button" class="recos__more" data-recos-more>${t('recos.more', { n: Math.min(RECOS_PAGE, items.length - recos.shown) })}</button>` : ''}`;
}

// Se redibuja entera; si el foco estaba en un control, vuelve a él.
function renderRecos() {
  const view = document.getElementById('recos-view'), at = document.activeElement;
  const control = at !== view && view.contains(at) && [...at.attributes].filter(a => a.name === 'id' || a.name.startsWith('data-')).map(a => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
  view.innerHTML = `<div class="recos__head"><h1 class="recos__title">${t('recos.title')}</h1>${recosHelpHTML()}</div><p class="recos__intro">${t(recosFrom() === 'people' ? 'recos.introPeople' : 'recos.intro')}</p>${recosBodyHTML()}`;
  const next = control && view.querySelector(control);
  if (next) {
    next.focus({ preventScroll: true });
    if (at.id === 'recos-pick-search') next.setSelectionRange(at.selectionStart, at.selectionEnd); // se sigue escribiendo donde estaba
  }
  paintInspectorReco();
  lookForOwnersPage();
  markAddedInDiscogs();
  if (recosFrom() === 'people' && DiscogsOAuth.isConnected()) loadOwnRecords();
}

// El amarillo del botón llega hasta lo que ya se buscó (recos.css).
function paintRecosProgress(text, percent) {
  recos.progress = text;
  recos.done = Math.round(percent);
  const btn = document.querySelector('[data-recos-go]');
  if (!btn) return;
  btn.textContent = recos.progress;
  btn.style.setProperty('--done', `${recos.done}%`);
}

async function findByTaste({ wants, owned }) {
  const criteria = recosCriteria();
  const favorites = new Set((state.wants || []).filter(w => w.isPriority).map(w => String(w.id)));
  const taste = Recommendations.tasteOf(wants, favorites);
  const queries = Recommendations.queriesFor(taste, criteria);
  const items = [];
  let failed = 0;
  for (const [i, query] of queries.entries()) {
    paintRecosProgress(t('recos.progress', { i: i + 1, n: queries.length }), 100 * i / queries.length);
    try { items.push(...await DiscogsLibrary.search(query, criteria.reach)); } catch (e) { failed++; items.push(...(e.items || [])); }
    if (!DiscogsOAuth.isConnected()) throw new Error('sin cuenta');
  }
  if (queries.length && failed === queries.length) throw new Error('sin resultados');
  return { criteria, items: Recommendations.rank({ taste, items, have: [...wants, ...(owned || [])], criteria }), failed };
}

// picked: el disco del que partir, en "Gente con mi gusto" (js/ui/recos-start.js).
async function searchRecos(picked = null) {
  if (recos.busy) return;
  if (state.isScanning) { showToast(t('recos.scanning'), 'info'); return; }
  const user = DiscogsOAuth.getUsername(), from = recosFrom(), marked = recosAdded();
  const find = from === 'people' ? findByPeople : findByTaste;
  if (picked) Object.assign(recos, { starting: picked, startedAt: Date.now(), page: null, query: '' });
  recos.choosing = false;
  recos.busy = true;
  recos.progress = t(from === 'people' ? 'recos.opening' : 'recos.reading');
  recos.done = 0;
  renderRecos();
  try {
    const start = from === 'people' ? await ownersToSearch(user, picked) : null;
    paintRecosProgress(t('recos.reading'), 0);
    const wants = await DiscogsLibrary.wants(user);
    const owned = await DiscogsLibrary.collection(user).catch(() => null); // puede ser privada o fallar: se avisa
    if (!wants.length && (from === 'list' || !(owned || []).length)) { showToast(t('recos.noWants'), 'warning', 6000); return; }
    keepOwnRecords(user, wants, owned);
    syncRecosAdded(wants, marked);
    const data = { user, at: Date.now(), ...await find({ wants, owned, start }), noCollection: !owned };
    recosWrite(RECOS_KEYS[from], data);
    if (recosFrom() === from) { recos.data = data; recos.shown = RECOS_PAGE; }
  } catch (e) {
    showToast(t(e.notice || 'recos.failed'), 'error', e.action ? 15000 : 7000, e.action);
  } finally {
    recos.busy = false;
    recos.starting = null;
    renderRecos();
  }
}

// La lista cambió: se guarda y se actualizan el contador y la pantalla de la lista.
function wantsChanged() {
  persistWantsCache();
  updateWantsTicker();
  renderRecos();
}

async function addReco(id) {
  if (recos.saving.has(id) || recosAdded().has(id)) return;
  recos.saving.add(id);
  renderRecos();
  try {
    const want = WantlistSync.fromApiItem(await DiscogsLibrary.addWant(DiscogsOAuth.getUsername(), id));
    if (!state.wants.some(w => String(w.id) === id)) state.wants.push(want);
    saveRecosAdded(recosAdded().add(id));
    showToast(t('recos.addedToast', { title: want.title }), 'success', 8000, { label: t('trim.undo'), run: () => removeReco(id) });
  } catch (e) {
    // No se pudo desde acá: se agrega en la página del disco y, al volver, markAddedInDiscogs lo marca.
    if (DiscogsOAuth.isConnected()) { // si venció la sesión, la app ya pide conectar de nuevo
      window.open(`https://www.discogs.com/release/${id}`, '_blank', 'noopener');
      recos.waiting.set(id, Date.now());
      const old = e.code === 'unsupported';
      showToast(t(old ? 'recos.unsupported' : 'recos.addFailed'), old ? 'info' : 'warning', 9000);
    }
  }
  recos.saving.delete(id);
  wantsChanged();
}

async function removeReco(id) {
  try {
    await DiscogsLibrary.removeWant(DiscogsOAuth.getUsername(), id);
    state.wants = state.wants.filter(w => String(w.id) !== id);
    const added = recosAdded();
    added.delete(id);
    saveRecosAdded(added);
    showToast(t('recos.removed'), 'success');
  } catch (e) { showToast(t('recos.removeFailed'), 'error', 7000); }
  wantsChanged();
}

function dismissReco(id) {
  recosWrite(RECOS_NO_KEY, [...new Set([...recosRead(RECOS_NO_KEY, []), id])]);
  recos.waiting.delete(id);
  renderRecos();
  showToast(t('recos.dismissed'), 'info', 7000, { label: t('trim.undo'), run: () => {
    recosWrite(RECOS_NO_KEY, recosRead(RECOS_NO_KEY, []).filter(x => x !== id));
    renderRecos();
  } });
}

document.addEventListener('click', (e) => {
  const at = (attr) => e.target.closest(`[${attr}]`);
  if (at('data-recos-go')) searchRecos();
  else if (at('data-recos-more')) { recos.shown += RECOS_PAGE; renderRecos(); }
  else if (at('data-reco-add')) addReco(at('data-reco-add').dataset.recoAdd);
  else if (at('data-reco-no')) {
    if (at('data-reco-no').closest('#inspector-reco')) closeQuickInspector();
    dismissReco(at('data-reco-no').dataset.recoNo);
  }
});
// Al volver a la app desde una página de Discogs.
function backToRecos() {
  if (document.hidden || state.currentTab !== 'recos') return;
  lookForOwnersPage();
  markAddedInDiscogs(true);
  searchPickedStart();
}
document.addEventListener('visibilitychange', backToRecos);
window.addEventListener('focus', backToRecos);
document.addEventListener('vsm:language-change', () => { if (state.currentTab === 'recos') renderRecos(); });
