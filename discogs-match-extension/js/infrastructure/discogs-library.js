/**
 * Vinyl Stock Manager • Lista y colección en Discogs (js/infrastructure/discogs-library.js)
 * Pedidos a la API oficial con la cuenta conectada (fetchDirect los firma y respeta el límite de Discogs):
 *   wants(user) / collection(user) → todos los discos, tal como los da Discogs.
 *   search({ kind, name, style, year }) → los vinilos más buscados de ese artista, sello o estilo (y, si van, de ese
 *     estilo y ese año).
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
  const collection = (user) => allPages(`/users/${encodeURIComponent(user)}/collection/folders/0/releases`, 'releases');

  async function search({ kind, name, style, year }) {
    const query = new URLSearchParams({ type: 'release', [kind]: name, format: 'Vinyl', sort: 'want', per_page: '100', ...(style && { style }), ...(year && { year }) });
    return (await getJson(`/database/search?${query}`)).results || [];
  }

  async function change(method, user, id) {
    const resp = await global.DiscogsOAuth.sendApi(method, `${API}/users/${encodeURIComponent(user)}/wants/${Number(id)}`);
    if (!resp.ok) throw new Error(`HTTP Error ${resp.status}`);
    return resp;
  }
  const addWant = async (user, id) => (await change('PUT', user, id)).json();
  const removeWant = async (user, id) => { await change('DELETE', user, id); };

  global.DiscogsLibrary = { wants, collection, search, addWant, removeWant };
})(window);
