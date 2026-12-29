/**
 * Vinyl Stock Manager • Tus discos (js/domain/own-records.js)
 * Reglas puras, sin red ni DOM: tu lista de deseos y tu colección juntas, para elegir uno.
 *   merge(wants, owned, favorites) → [{ id, title, artist, image, where: 'list' | 'collection', page }], sin repetir:
 *     favoritos primero y después lo último que agregaste. wants y owned: como los da Discogs (owned puede ser null).
 *     page: { kind, id }, dónde muestra Discogs quiénes lo tienen: con todas sus ediciones (master) si las junta.
 *   find(records, query) → los que coinciden por artista y título; sin texto, todos.
 */
(function (global) {
  'use strict';

  function merge(wants, owned, favorites) {
    const records = new Map();
    const add = (where) => (item) => {
      const info = item.basic_information || {};
      const { id, title, artist, image, dateAdded } = global.WantlistSync.fromApiItem(item);
      if (!id) return;
      const page = info.master_id ? { kind: 'master', id: info.master_id } : { kind: 'release', id };
      records.set(id, { id, title, artist, image: info.thumb || image, dateAdded, where, page });
    };
    (wants || []).forEach(add('list'));
    (owned || []).forEach(add('collection'));
    const favorite = (r) => (favorites.has(String(r.id)) ? 1 : 0);
    return global.WantlistSync.sortWants([...records.values()], 'added-desc').sort((a, b) => favorite(b) - favorite(a));
  }

  const find = (records, query) => (String(query || '').trim() ? records.filter(r => global.filterEngine.listingMatchesSearch(null, r, query)) : records);

  const OwnRecords = { merge, find };
  global.OwnRecords = OwnRecords;
  if (typeof module !== 'undefined' && module.exports) module.exports = OwnRecords;
})(typeof window !== 'undefined' ? window : globalThis);
