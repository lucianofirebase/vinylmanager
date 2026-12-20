/**
 * Vinyl Stock Manager • Wantlist Sync (js/domain/wantlist-sync.js)
 * Reglas puras de la actualización de la lista de deseos desde Discogs: qué cambió entre la lista
 * anterior y la descargada, y los textos de progreso y resumen que ve el usuario.
 * Lo usan scanner.js:loadWantlist (botón "Actualizar lista") y refreshWantlistIncremental.
 */
(function(global) {
  'use strict';

  /** Discos que están en `next` y no en `previous` (added) y al revés (removed). Compara por id. */
  function diff(previous, next) {
    const prevIds = new Set((previous || []).map(w => w.id));
    const nextIds = new Set((next || []).map(w => w.id));
    return {
      added: (next || []).filter(w => !prevIds.has(w.id)),
      removed: (previous || []).filter(w => !nextIds.has(w.id))
    };
  }

  /** Texto corto para el botón mientras descarga: "Descargando… 200 de 312". */
  function progressText(loaded, total) {
    return t('sync.progress', { done: loaded, total: total > 0 ? total : '?' });
  }


  /**
   * Resumen al terminar. Sin lista anterior: "Lista cargada: N discos."
   * Con lista anterior: "Lista actualizada: N discos (+a nuevos, −r quitados)." o "…, sin cambios."
   */
  function summaryText(previous, next) {
    const total = t('sync.records', { n: (next || []).length });
    if (!previous || previous.length === 0) return t('sync.loaded', { total });
    const { added, removed } = diff(previous, next);
    const changes = [];
    if (added.length) changes.push(`+${t('sync.new', { n: added.length })}`);
    if (removed.length) changes.push(`−${t('sync.removed', { n: removed.length })}`);
    return changes.length
      ? t('sync.updated', { total, changes: changes.join(', ') })
      : t('sync.unchanged', { total });
  }

  /** Un disco de la respuesta de /users/{u}/wants de la API, con la forma que usa la app. dateAdded: ISO de Discogs. */
  function fromApiItem(item) {
    const info = item.basic_information || {};
    const community = info.community;
    return {
      id: item.id || info.id,
      title: info.title || `Disco #${item.id}`,
      artist: (info.artists || []).map(a => a.name).join(', ') || 'Desconocido',
      year: info.year || '',
      image: info.cover_image || info.thumb || '',
      genres: info.genres || [],
      styles: info.styles || [],
      formats: (info.formats || []).map(f => f.name + (f.descriptions ? ` (${f.descriptions.join(', ')})` : '')).join(' • '),
      // Los formatos tal cual (con cantidad): para estimar el peso del envío (js/domain/shipping-table.js).
      media: (info.formats || []).map(f => ({ name: f.name || '', qty: f.qty || '1', descriptions: f.descriptions || [] })),
      labels: (info.labels || []).map(l => `${l.name}${l.catno ? ` - ${l.catno}` : ''}`).join(' • '),
      wantCount: (community && (community.want || community.in_wantlist)) || 0,
      haveCount: (community && community.have) || 0,
      forSaleCount: (info.num_for_sale || info.numForSale) || item.num_for_sale || 0,
      dateAdded: item.date_added || ''
    };
  }

  /** Completa la fecha en que se agregó cada disco y sus formatos (media) con la lista recién descargada
   *  (las listas guardadas antes no los tenían). */
  function fillDatesAdded(current, fresh) {
    const byId = new Map((fresh || []).map(w => [w.id, w]));
    (current || []).forEach(w => {
      const f = byId.get(w.id);
      if (!f) return;
      if (!w.dateAdded && f.dateAdded) w.dateAdded = f.dateAdded;
      if (!w.media && f.media) w.media = f.media;
    });
  }

  /**
   * Orden de la grilla de la lista de deseos (no cambia state.wants):
   * 'discogs' = como vino; 'added-desc' = últimos agregados primero; 'added-asc' = los más viejos primero.
   * Los discos sin fecha van al final, en su orden.
   */
  function sortWants(wants, mode) {
    const list = (wants || []).slice();
    if (mode !== 'added-desc' && mode !== 'added-asc') return list;
    const dir = mode === 'added-desc' ? -1 : 1;
    const time = (w) => { const t = Date.parse(w.dateAdded || ''); return Number.isNaN(t) ? null : t; };
    return list.map((w, i) => ({ w, i, t: time(w) })).sort((a, b) => {
      if (a.t === null || b.t === null) return (a.t === null) - (b.t === null) || a.i - b.i;
      return (a.t - b.t) * dir || a.i - b.i;
    }).map(x => x.w);
  }

  const WantlistSync = { diff, progressText, summaryText, fromApiItem, fillDatesAdded, sortWants };

  if (typeof global !== 'undefined') global.WantlistSync = WantlistSync;
  if (typeof module !== 'undefined' && module.exports) module.exports = WantlistSync;
})(typeof window !== 'undefined' ? window : globalThis);
