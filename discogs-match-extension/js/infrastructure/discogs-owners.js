/**
 * Vinyl Stock Manager • Quiénes tienen un disco (js/infrastructure/discogs-owners.js)
 * La API de Discogs no dice quiénes tienen un disco: sale de la página que abriste vos (discogs.com/…/stats/…). La
 * extensión no abre ni recorre esas páginas: lee la que está abierta, cuando lo pedís.
 *   openPage()       → { tabId, kind: 'master' | 'release', id, title } de la última que miraste, o null.
 *   names(tabId)     → los nombres que muestra en "lo tienen" (Discogs muestra hasta 50); [] si no los encontró.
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
  const getJson = async (path) => JSON.parse(await global.fetchDirect(API + path));

  async function openPage() {
    if (!global.IS_EXTENSION) return null;
    const tabs = await chrome.tabs.query({ url: 'https://www.discogs.com/*' }).catch(() => []);
    const pages = tabs.map(tab => ({ tab, at: STATS.exec(tab.url || '') })).filter(p => p.at && p.tab.title && !LOADING.test(p.tab.title));
    if (!pages.length) return null;
    const { tab, at } = pages.reduce((a, b) => ((b.tab.lastAccessed || 0) > (a.tab.lastAccessed || 0) ? b : a));
    return { tabId: tab.id, kind: at[1], id: Number(at[2]), title: String(tab.title || '').replace(TITLE_START, '') };
  }

  // Corre dentro de la página de Discogs: no puede usar nada de afuera. "124 miembros tienen esto", en sus siete idiomas.
  function readNames() {
    const OWNERS = /have this|tienen esto|besitzen es|qui ont ça|posseggono|possuem isto|持っています/;
    const group = [...document.querySelectorAll('.release_stats_group')].find(g => OWNERS.test(g.querySelector('h2')?.textContent || ''));
    const links = group ? [...group.querySelectorAll('a[href*="/user/"]')] : [];
    return [...new Set(links.map(a => decodeURIComponent(a.getAttribute('href').split('/user/')[1].split(/[?#/]/)[0])))];
  }

  async function names(tabId) {
    const [done] = await chrome.scripting.executeScript({ target: { tabId }, func: readNames });
    return (done && done.result) || [];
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

  global.DiscogsOwners = { RECENT, openPage, names, recent, community };
})(typeof window !== 'undefined' ? window : globalThis);
