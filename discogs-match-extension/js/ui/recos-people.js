/**
 * Vinyl Stock Manager • "Para vos": gente con tu gusto (js/ui/recos-people.js)
 * La otra forma de buscar en la pestaña: en vez de partir de tu lista, parte de quiénes tienen un disco que te gusta.
 * Abrís en Discogs la página de quiénes lo tienen (js/infrastructure/discogs-owners.js), se miran sus colecciones públicas
 * y se muestra lo que se repite entre quienes comparten discos con vos (js/domain/shared-taste.js). Tarda minutos: Discogs
 * deja hacer 60 pedidos por minuto. De esas personas no se guarda nada, solo los discos y cuántas los tienen.
 *   recosFrom() → 'list' | 'people'. recosFromHTML() → el selector. recosPeopleHTML(data) → el panel.
 *   ownersToSearch(user) → a quiénes mirar. findByPeople({ wants, owned, start }) → lo que guarda la búsqueda. Lo usa js/ui/recos-view.js. Estilos: recos.css.
 */
const RECOS_FROM_KEY = 'vsm_recos_from'; // { from, reach }
const PEOPLE_REACH = 1000;               // de entrada: con 200 quedan 3 de cada 40 (medido el 29/12/2026)
// Cuánta gente tiene un disco se pregunta de a uno: hasta juntar los que entran en el límite, sin pasarse de pedidos.
const PEOPLE_ENOUGH = 40, PEOPLE_CHECKS = 100;

// Se lee una vez: si se cambia en otra pestaña de la app, esta sigue mostrando lo suyo.
function recosFrom() {
  if (!recos.from) recos.from = recosRead(RECOS_FROM_KEY, {}).from === 'people' ? 'people' : 'list';
  return recos.from;
}
function peopleReach() {
  const { reach } = recosRead(RECOS_FROM_KEY, {});
  return RECOS_REACH.includes(reach) ? reach : PEOPLE_REACH;
}

function recosFromHTML() {
  const button = (value) => `<button type="button" class="budget-seg__btn" data-recos-from="${value}" aria-pressed="${recosFrom() === value}">${t('recos.from.' + value)}</button>`;
  return `<div class="budget-seg__btns recos-from" role="group" aria-label="${t('recos.from')}">${button('list')}${button('people')}</div>`;
}

const sameStart = (a, b) => Boolean(a && b) && a.kind === b.kind && a.id === b.id;

function recosPeopleHTML(data) {
  const page = recos.page;
  const again = data && sameStart(data.from, page);
  const reach = recosSegHTML(t('recos.reach'), 'data-people-reach', RECOS_REACH.map(n => ({ value: n, text: recosReachText(n), on: n === peopleReach() })));
  return `<section class="recos-mix" aria-label="${t('recos.criteria')}">
      <div class="recos-mix__fields">
        <div class="budget-seg"><span class="budget-seg__title">${t('recos.start')}</span>
          <p class="recos-start${page ? ' is-found' : ''}" aria-live="polite">${page ? escapeHTML(page.title) : t('recos.startNone')}</p></div>
        ${reach}
      </div>
      <div class="recos-mix__foot"><p class="recos-mix__says">${t('recos.says.people', { people: 50, records: DiscogsOwners.RECENT })}</p>${recosGoHTML(t(again ? 'recos.again' : 'recos.peopleGo'), { quiet: again, off: !page })}</div>
    </section>`;
}

// Qué se muestra de lo encontrado, según cuánta gente lo tiene. Cambiar el límite no busca de nuevo.
function peopleResults(data, items) {
  const reach = peopleReach();
  const shown = SharedTaste.within(items, reach);
  const unknown = reach ? items.filter(r => r.want === null || r.have === null).length : 0;
  const over = items.length - shown.length - unknown;
  return {
    items: shown,
    count: t('recos.countFrom', { n: shown.length, title: escapeHTML(data.from.title) }),
    note: [
      t('recos.mates', { n: data.mates, people: data.people, min: SharedTaste.MIN_SHARED }),
      over > 0 && t('recos.over', { n: over, reach: I18n.formatNumber(reach) }),
      reach > 0 && !(data.reach && data.reach <= reach) && t('recos.deeper'),
      unknown > 0 && t('recos.unknown', { n: unknown }),
      data.unread > 0 && t('recos.unread', { n: data.unread })
    ].filter(Boolean).join(' '),
    empty: t(over > 0 ? 'recos.peopleOver' : data.mates ? 'recos.peopleEmpty' : 'recos.noMates')
  };
}

// Se leen al apretar el botón, antes que nada: la página puede cambiar mientras se busca.
async function ownersToSearch(user) {
  const { tabId, ...from } = (recos.page = await DiscogsOwners.openPage()) || {};
  const names = (tabId === undefined ? [] : await DiscogsOwners.names(tabId).catch(() => [])).filter(n => n.toLowerCase() !== user.toLowerCase());
  if (!names.length) throw Object.assign(new Error('sin nombres'), { notice: 'recos.noNames' });
  return { from, names };
}

async function findByPeople({ wants, owned, start: { from, names } }) {
  const reach = peopleReach();
  const mine = [...wants, ...(owned || [])];
  const people = [];
  let unread = 0;
  for (const [i, name] of names.entries()) {
    paintRecosProgress(t('recos.peopleProgress', { i: i + 1, n: names.length }), 70 * i / names.length); // 7 de cada 10 pedidos
    try { people.push(await DiscogsOwners.recent(name)); } catch (e) { unread++; }
    if (!DiscogsOAuth.isConnected()) throw new Error('sin cuenta');
  }
  if (!people.length) throw new Error('sin colecciones');
  const close = SharedTaste.closeTo(people, mine);
  const candidates = SharedTaste.rank({ people: close, mine, from }).slice(0, PEOPLE_CHECKS);
  const items = [];
  for (const item of candidates) {
    const enough = SharedTaste.within(items, reach).length;
    if (enough >= PEOPLE_ENOUGH) break;
    paintRecosProgress(t('recos.checking', { i: items.length + 1 }), 70 + 30 * Math.max(enough / PEOPLE_ENOUGH, items.length / candidates.length));
    items.push({ ...item, ...await DiscogsOwners.community(item.id).catch(() => ({})) });
    if (!DiscogsOAuth.isConnected()) throw new Error('sin cuenta');
  }
  return { from, reach, people: people.length, mates: close.length, unread, items };
}

// La página de quiénes lo tienen se abre en otra pestaña: se mira al entrar y al volver a esta.
async function lookForOwnersPage() {
  if (recosFrom() !== 'people' || state.currentTab !== 'recos' || recos.busy || !DiscogsOAuth.isConnected()) return;
  const page = await DiscogsOwners.openPage();
  if (recos.busy || JSON.stringify(page) === JSON.stringify(recos.page)) return;
  recos.page = page;
  if (state.currentTab === 'recos') renderRecos();
}

function chooseRecosFrom(change, focusOn) {
  recos.from = change.from || recosFrom();
  recosWrite(RECOS_FROM_KEY, { reach: peopleReach(), ...change, from: recos.from });
  recos.data = null; // cada forma de buscar guarda lo suyo
  recos.shown = RECOS_PAGE;
  renderRecos();
  document.querySelector(focusOn)?.focus();
}

document.addEventListener('click', (e) => {
  const from = e.target.closest('[data-recos-from]'), reach = e.target.closest('[data-people-reach]');
  if (from) chooseRecosFrom({ from: from.dataset.recosFrom }, `[data-recos-from="${from.dataset.recosFrom}"]`);
  if (reach) chooseRecosFrom({ reach: Number(reach.dataset.peopleReach) }, `[data-people-reach="${reach.dataset.peopleReach}"]`);
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) lookForOwnersPage(); });
window.addEventListener('focus', () => lookForOwnersPage());
