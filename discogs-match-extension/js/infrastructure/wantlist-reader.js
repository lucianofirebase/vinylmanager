/**
 * Vinyl Stock Manager • Lectura de la lista de deseos (js/infrastructure/wantlist-reader.js)
 * Descarga la lista ENTERA: por la API y, si falla, por la web de Discogs. Si alguna página no se pudo leer lanza un
 * error en vez de devolver una lista cortada, que parecería completa y haría borrar discos y ofertas.
 * La usan loadWantlist, refreshWantlistIncremental (scanner.js) y js/ui/wantlist-auto-refresh.js. No toca la pantalla ni el estado.
 *
 * WantlistReader.read(usuario, { fetchPage, onPage, onLoaded, onFallback }) → discos
 *   fetchPage(url): pide una página de la API. onPage(origen 'api'|'web', página, leídos): antes de cada una.
 *   onLoaded(leídos, total o 0): después de cada una. onFallback(error): la API falló y se pasa a la web.
 * Los errores de lectura llevan error.wantlist: 'failed' (no se pudo leer entera) o 'private'.
 */
const WantlistReader = (() => {
  const API_PAUSE_MS = 1200;
  const WEB_PAUSE_MS = 600;
  const MAX_WEB_PAGES = 500; // tope de seguridad: 50.000 discos
  const MIN_PAGE_LENGTH = 500; // menos que esto no es una página de Discogs
  const NOT_FOUND = /HTTP Error 404|Page Not Found/;
  const PRIVATE = /is private|es privada|private wantlist/;

  const pause = (ms) => new Promise(r => setTimeout(r, ms));
  const readError = (wantlist, message) => Object.assign(new Error(message), { wantlist });

  async function fromApi(username, { fetchPage, onPage, onLoaded }) {
    const wants = [];
    let pages = 1;
    for (let page = 1; page <= pages; page++) {
      if (page > 1) await pause(API_PAUSE_MS);
      onPage('api', page, wants.length);
      const data = JSON.parse(await fetchPage(`https://api.discogs.com/users/${username}/wants?page=${page}&per_page=100`));
      if (!data || !Array.isArray(data.wants) || !data.pagination) throw readError('failed', `page ${page}: no list in the answer`);
      pages = data.pagination.pages || 1;
      // Una página vacía solo puede ser la última, o la única de una lista sin discos.
      if (!data.wants.length && (page < pages || (page === 1 && data.pagination.items > 0))) throw readError('failed', `page ${page}: empty`);
      wants.push(...data.wants.map(WantlistSync.fromApiItem));
      onLoaded(wants.length, data.pagination.items || 0);
    }
    return wants;
  }

  // Una página de la lista en la web: { html, items, source }. null: no existe, ya se pasó el final.
  // source: cuál de las direcciones contestó; las páginas siguientes se piden primero ahí.
  async function webPage(username, page, source) {
    const user = encodeURIComponent(username.trim());
    const urls = [
      `https://www.discogs.com/wantlist?user=${user}&limit=100&page=${page}`,
      `https://www.discogs.com/users/${user}/wants?limit=100&page=${page}`,
      `https://www.discogs.com/user/${user}/wants?limit=100&page=${page}`
    ];
    const order = urls.map((_, i) => i).sort((a, b) => (b === source) - (a === source));
    for (const i of order) {
      let notFound = false;
      try {
        const html = (await fetchThroughTab(urls[i])) || '';
        const items = parseWantlistHTML(html);
        notFound = !items.length && NOT_FOUND.test(html);
        if (items.length || (html.length > MIN_PAGE_LENGTH && !notFound)) return { html, items, source: i };
      } catch (e) {
        notFound = e.status === 404 || NOT_FOUND.test(e.message);
        console.warn(`[WantlistReader] ${urls[i]}:`, e.message);
      }
      if (notFound && i === source) return null; // la dirección que venía contestando no tiene más páginas
    }
    throw readError('failed', `page ${page}: not read`);
  }

  async function fromWeb(username, { onPage, onLoaded }) {
    const byId = new Map();
    let source = null;
    let atEnd = null; // lo que decía la última página con discos ("1 – 100 de 884"): true, false o null si no lo dice
    for (let page = 1; !atEnd; page++) {
      if (page > MAX_WEB_PAGES) throw readError('failed', 'too many pages');
      if (page > 1) await pause(WEB_PAUSE_MS);
      onPage('web', page, byId.size);
      const got = await webPage(username, page, source);
      const items = got ? got.items : [];
      if (page === 1 && !items.length) throw readError(PRIVATE.test(got.html) ? 'private' : 'failed', 'page 1: no records');
      const before = byId.size;
      items.forEach(w => { if (!byId.has(w.id)) byId.set(w.id, w); });
      if (byId.size === before) { // no existe, no trae discos, o repite los de antes
        if (atEnd === false) throw readError('failed', `page ${page}: the list goes on`);
        break;
      }
      source = got.source;
      atEnd = DiscogsParser.paginationAtEnd(got.html);
      onLoaded(byId.size, 0);
    }
    return [...byId.values()];
  }

  async function read(username, hooks) {
    try {
      return await fromApi(username, hooks);
    } catch (e) {
      hooks.onFallback(e);
      return fromWeb(username, hooks);
    }
  }

  return { read };
})();
