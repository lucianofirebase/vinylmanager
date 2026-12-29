/**
 * Vinyl Stock Manager • Lista y colección en Discogs (js/infrastructure/discogs-library.js)
 * Pedidos a la API oficial con la cuenta conectada (fetchDirect los firma y respeta el límite de Discogs):
 *   wants(user) / collection(user) → todos los discos, tal como los da Discogs.
 *   latestWants(user) → lo último que se agregó a la lista (hasta 100).
 *   search({ kind, name, style, year }, reach) → vinilos de ese artista, sello o estilo (y, si van, de ese estilo y ese
 *     año): los más buscados o, con reach, los que tiene o quiere hasta esa cantidad de gente. Trae también algunos de
 *     más. Si un pedido falla en el camino, el error lleva en items lo que ya se leyó.
 *   addWant(user, id) → el disco agregado; removeWant(user, id). Si el servidor de conexión todavía no sabe firmar
 *     cambios, el error lleva code 'unsupported' (se agrega desde discogs.com).
 */
(function (global) {
  'use strict';

  const API = 'https://api.discogs.com';
  const getJson = async (path) => JSON.parse(await global.fetchDirect(API + path));

  async function allPages(path, list) {
    const out = [];
    let page = 1, pages = 1;
    do {
      const data = await getJson(`${path}?page=${page}&per_page=100`);
      out.push(...(data[list] || []));
      pages = (data.pagination && data.pagination.pages) || 1;
    } while (page++ < pages);
    return out;
  }

  const wants = (user) => allPages(`/users/${encodeURIComponent(user)}/wants`, 'wants');
  // Discogs no documenta este orden para la lista: si las fechas no vienen de la más nueva a la más vieja, se lee entera.
  async function latestWants(user) {
    const { wants: items = [], pagination = {} } = await getJson(`/users/${encodeURIComponent(user)}/wants?sort=added&sort_order=desc&page=1&per_page=100`);
    const dates = items.map(w => Date.parse(w.date_added));
    const newestFirst = dates.every((date, i) => date <= (i ? dates[i - 1] : Infinity));
    return newestFirst || (pagination.pages || 1) === 1 ? items : wants(user);
  }
  const collection = (user) => allPages(`/users/${encodeURIComponent(user)}/collection/folders/0/releases`, 'releases');

  const LAST_PAGE = 100;  // Discogs no muestra más de 10.000 resultados
  const ENOUGH = 25;      // discos que entran en el límite, para no pedir más páginas
  const EXTRA_PAGES = 3;  // las que se leen de más si no alcanzan: a muchos los quiere poca gente, pero los tiene mucha

  // Discogs ordena del más buscado al menos. Con reach, se busca por mitades la primera página donde empiezan los que
  // quiere esa cantidad de gente: Deep House de 1997 tiene 19 páginas y los de 200 personas están en la octava.
  async function search({ kind, name, style, year }, reach = 0) {
    const query = new URLSearchParams({ type: 'release', [kind]: name, format: 'Vinyl', sort: 'want', per_page: '100', ...(style && { style }), ...(year && { year }) });
    const people = (record, what) => Number(record.community && record.community[what]) || 0;
    const read = new Map();
    const all = () => [...read.values()].flat();
    let pages = 1;
    const page = async (n) => {
      if (!read.has(n)) {
        const data = await getJson(`/database/search?${query}&page=${n}`);
        pages = Math.min((data.pagination && data.pagination.pages) || 1, LAST_PAGE);
        read.set(n, data.results || []);
      }
      return read.get(n);
    };
    const arrives = (items) => !items.length || people(items[items.length - 1], 'want') <= reach;
    const fitting = () => all().filter(r => Math.max(people(r, 'want'), people(r, 'have')) <= reach).length;
    try {
      let at = 1;
      if (reach && !arrives(await page(1))) {
        let last = pages;
        for (at = Math.min(2, last); at < last;) {
          const middle = Math.floor((at + last) / 2);
          if (arrives(await page(middle))) last = middle; else at = middle + 1;
        }
      }
      await page(at);
      for (let extra = 1; reach && extra <= EXTRA_PAGES && at + extra <= pages && fitting() < ENOUGH; extra++) await page(at + extra);
      return all();
    } catch (e) {
      throw Object.assign(e, { items: all() });
    }
  }

  async function change(method, user, id) {
    const resp = await global.DiscogsOAuth.sendApi(method, `${API}/users/${encodeURIComponent(user)}/wants/${Number(id)}`);
    if (!resp.ok) throw new Error(`HTTP Error ${resp.status}`);
    return resp;
  }
  const addWant = async (user, id) => (await change('PUT', user, id)).json();
  const removeWant = async (user, id) => { await change('DELETE', user, id); };

  global.DiscogsLibrary = { wants, latestWants, collection, search, addWant, removeWant };
})(window);
