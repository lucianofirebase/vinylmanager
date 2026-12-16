/**
 * Vinyl Stock Manager • Historial de ventas: pedido y caché (js/infrastructure/discogs-sales-history.js)
 * Pide https://www.discogs.com/sell/history/{release_id} por la pestaña de Discogs (fetchThroughTab: usa la
 * sesión de discogs.com del navegador; sin sesión Discogs muestra el ingreso y no hay historial).
 * Lo leído se guarda en localStorage ('sales_history_{id}') por CACHE_DAYS: el historial cambia poco y así
 * no se repite el pedido cada vez que se abre un disco.
 *
 * get(id)    → { status: 'ok', history } | { status: 'login' } | { status: 'error', message }
 * cached(id) → el historial guardado (o null), sin pedir nada: para pintar las ofertas sin generar pedidos.
 */
(function (global) {
  'use strict';

  const CACHE_PREFIX = 'sales_history_';
  const CACHE_DAYS = 21;
  const inFlight = new Map();

  function storage(opts) { return (opts && opts.storage) || global.localStorage; }

  function cached(releaseId, opts) {
    try {
      const raw = storage(opts).getItem(CACHE_PREFIX + releaseId);
      if (!raw) return null;
      const entry = JSON.parse(raw);
      const now = (opts && opts.now) || Date.now();
      if (!entry || !entry.history || now - entry.savedAt > CACHE_DAYS * 86400000) return null;
      return entry.history;
    } catch (e) {
      return null;
    }
  }

  function save(releaseId, history, opts) {
    try {
      storage(opts).setItem(CACHE_PREFIX + releaseId, JSON.stringify({ savedAt: (opts && opts.now) || Date.now(), history }));
    } catch (e) { /* sin lugar: se vuelve a pedir la próxima vez */ }
  }

  /**
   * @param {string|number} releaseId
   * @param {object} [opts] fetchText (url → html; por defecto fetchThroughTab), parse (html → historial),
   *                        storage, now, force (ignora la caché)
   */
  function get(releaseId, opts = {}) {
    const id = String(releaseId || '').replace(/\D/g, '');
    if (!id) return Promise.resolve({ status: 'error', message: 'release id' });
    if (!opts.force) {
      const hit = cached(id, opts);
      if (hit) return Promise.resolve({ status: 'ok', history: hit });
    }
    if (inFlight.has(id)) return inFlight.get(id);

    const fetchText = opts.fetchText || global.fetchThroughTab;
    const parse = opts.parse || (global.SalesHistory && global.SalesHistory.parseSalesHistory);
    const job = (async () => {
      try {
        const html = await fetchText(`https://www.discogs.com/sell/history/${id}`);
        const history = parse(html);
        if (!history) return { status: 'login' };
        save(id, history, opts);
        return { status: 'ok', history };
      } catch (e) {
        if (e && e.isSessionExpired) return { status: 'login' };
        return { status: 'error', message: (e && e.message) || String(e) };
      } finally {
        inFlight.delete(id);
      }
    })();
    inFlight.set(id, job);
    return job;
  }

  const DiscogsSalesHistory = { CACHE_PREFIX, CACHE_DAYS, get, cached };
  global.DiscogsSalesHistory = DiscogsSalesHistory;
  if (typeof module !== 'undefined' && module.exports) module.exports = DiscogsSalesHistory;
})(typeof window !== 'undefined' ? window : globalThis);
