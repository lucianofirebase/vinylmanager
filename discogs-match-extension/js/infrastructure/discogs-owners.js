/**
 * Vinyl Stock Manager • Quiénes tienen un disco (js/infrastructure/discogs-owners.js)
 * La API de Discogs no dice quiénes tienen un disco: sale de su página (discogs.com/…/stats/…). Discogs pide que los
 * programas no recorran esas páginas: se lee la que tenés abierta o se abre una sola, la del disco que elegiste.
 *   pageUrl({ kind, id }) → la dirección de esa página. kind: 'master' | 'release'.
 *   openPage(since)  → { tabId, kind, id, title } de la última que miraste (desde ese momento), o null.
 *   names(tabId)     → los nombres que muestra en "lo tienen" (Discogs muestra hasta 50); null si esa parte no está
 *     o la pestaña no contesta (dormida, a medio cargar).
 *   read({ kind, id }) → abre esa página por detrás, lee los nombres y la cierra (si no entraste en ella); null si
 *     no pudo leerla.
 *   recent(name)     → los últimos discos que sumó esa persona a su colección pública (hasta RECENT).
 *   community(id)    → { want, have } de una edición; null lo que Discogs no diga.
 * Los nombres se usan solo para leer las colecciones: no se guardan ni se muestran.
 */
(function (global) {
  'use strict';

  const API = 'https://api.discogs.com';
  const STATS = /^https:\/\/www\.discogs\.com\/(?:[a-z]{2}(?:_[A-Z]{2})?\/)?(master|release)\/stats\/(\d+)/;
  const TITLE_START = /^(Stats for|Estadísticas de|Statistiken für|Statistiques pour|Statistiche per|Estatísticas de|のために制御する) /;
  const LOADING = /^(https:\/\/)?(www\.)?discogs\.com\//; // mientras carga no trae url, o el título es la dirección
  const RECENT = 300, PER_PAGE = 100;
  const WAIT = { every: 500, answer: 5000, most: 20000 }; // cada cuánto mira si cargó, cuánto espera que conteste y hasta cuándo
  const pause = (ms) => new Promise(go => setTimeout(go, ms));
  const getJson = async (path) => JSON.parse(await global.fetchDirect(API + path));

  const pageUrl = ({ kind, id }) => `https://www.discogs.com/${kind}/stats/${Number(id)}`;

  async function openPage(since = 0) {
    if (!global.IS_EXTENSION) return null;
    const tabs = await chrome.tabs.query({ url: 'https://www.discogs.com/*' }).catch(() => []);
    const pages = tabs.map(tab => ({ tab, at: STATS.exec(tab.url || '') })).filter(p => p.at && p.tab.title && !LOADING.test(p.tab.title) && (p.tab.lastAccessed || 0) >= since);
    if (!pages.length) return null;
    const { tab, at } = pages.reduce((a, b) => ((b.tab.lastAccessed || 0) > (a.tab.lastAccessed || 0) ? b : a));
    return { tabId: tab.id, kind: at[1], id: Number(at[2]), title: String(tab.title || '').replace(TITLE_START, '') };
  }

  // Corre dentro de la página de Discogs: no puede usar nada de afuera. "124 miembros tienen esto", en sus siete idiomas.
  // null si ese grupo no está: todavía no cargó o es otra página.
  function readNames() {
    const OWNERS = /have this|tienen esto|besitzen es|qui ont ça|posseggono|possuem isto|持っています/;
    const group = [...document.querySelectorAll('.release_stats_group')].find(g => OWNERS.test(g.querySelector('h2')?.textContent || ''));
    if (!group) return null;
    const links = [...group.querySelectorAll('a[href*="/user/"]')];
    return [...new Set(links.map(a => decodeURIComponent(a.getAttribute('href').split('/user/')[1].split(/[?#/]/)[0])))];
  }

  async function names(tabId) {
    const [done] = await Promise.race([chrome.scripting.executeScript({ target: { tabId }, func: readNames }), pause(WAIT.answer).then(() => [])]);
    return (done && done.result) || null;
  }

  let ours = null; // la pestaña que se abrió por detrás: si se cierra la app, se cierra también. Si entraste en ella, ya es tuya
  async function closeOurs() {
    const tab = ours;
    ours = null;
    if (tab && !tab.active) await chrome.tabs.remove(tab.id).catch(() => {});
  }
  global.addEventListener('pagehide', closeOurs);

  async function read(page) {
    const until = Date.now() + WAIT.most;
    ours = await chrome.tabs.create({ url: pageUrl(page), active: false });
    try {
      while (Date.now() < until) {
        await pause(WAIT.every);
        const found = await names(ours.id).catch(() => null);
        ours = await chrome.tabs.get(ours.id); // falla si la cerraste vos
        if (found) return found;
      }
    } catch (e) { /* no se pudo leer */ } finally { await closeOurs(); }
    return null;
  }

  async function recent(name) {
    const items = [];
    let page = 1, pages = 1;
    do {
      const data = await getJson(`/users/${encodeURIComponent(name)}/collection/folders/0/releases?sort=added&sort_order=desc&per_page=${PER_PAGE}&page=${page}`);
      items.push(...(data.releases || []));
      pages = (data.pagination && data.pagination.pages) || 1;
    } while (++page <= pages && items.length < RECENT);
    return items;
  }

  async function community(id) {
    const { community: c = {} } = await getJson(`/releases/${Number(id)}`);
    const count = (n) => (Number.isFinite(n) ? n : null);
    return { want: count(c.want), have: count(c.have) };
  }

  global.DiscogsOwners = { RECENT, WAIT, pageUrl, openPage, names, read, recent, community };
})(typeof window !== 'undefined' ? window : globalThis);
