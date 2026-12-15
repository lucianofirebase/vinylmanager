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
    return `Descargando… ${loaded} de ${total > 0 ? total : '?'}`;
  }

  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  /**
   * Resumen al terminar. Sin lista anterior: "Lista cargada: N discos."
   * Con lista anterior: "Lista actualizada: N discos (+a nuevos, −r quitados)." o "…, sin cambios."
   */
  function summaryText(previous, next) {
    const total = plural((next || []).length, 'disco', 'discos');
    if (!previous || previous.length === 0) return `Lista cargada: ${total}.`;
    const { added, removed } = diff(previous, next);
    const changes = [];
    if (added.length) changes.push(`+${plural(added.length, 'nuevo', 'nuevos')}`);
    if (removed.length) changes.push(`−${plural(removed.length, 'quitado', 'quitados')}`);
    return changes.length
      ? `Lista actualizada: ${total} (${changes.join(', ')}).`
      : `Lista actualizada: ${total}, sin cambios.`;
  }

  const WantlistSync = { diff, progressText, summaryText };

  if (typeof global !== 'undefined') global.WantlistSync = WantlistSync;
  if (typeof module !== 'undefined' && module.exports) module.exports = WantlistSync;
})(typeof window !== 'undefined' ? window : globalThis);
