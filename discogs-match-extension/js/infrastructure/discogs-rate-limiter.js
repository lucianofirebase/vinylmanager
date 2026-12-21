/**
 * Vinyl Stock Manager • Limitador de pedidos a la API de Discogs (js/infrastructure/discogs-rate-limiter.js)
 *
 * Discogs permite 60 pedidos por minuto (promedio móvil de 60 s) y en cada respuesta informa
 * X-Discogs-Ratelimit, -Used y -Remaining. La documentación pide frenar del lado de la app en vez de
 * esperar el 429: antes de cada pedido a api.discogs.com se llama a waitTurn(), y con cada respuesta
 * a noteResponse(headers). Cuando quedan pocos pedidos, waitTurn espera a que se libere lugar; y desde que
 * se conoce el límite, además espacia los pedidos al ritmo en que Discogs libera lugar (1 s con 60/min):
 * frenar solo con la reserva dejaba pasar ráfagas que Discogs cortaba con 429 (dos "¿HAY STOCK?" seguidos,
 * 78 pedidos en menos de un minuto, 21/12/2026).
 * Si la respuesta no trae los encabezados (p. ej. la web por CORS), no frena nada.
 */
(function (global) {
  const WINDOW_MS = 60000;   // ventana móvil de Discogs
  const RESERVE = 3;          // pedidos que se dejan libres (otras pestañas, reintentos)

  function createDiscogsRateLimiter({ now = () => Date.now(), sleep = (ms) => new Promise(r => setTimeout(r, ms)) } = {}) {
    let limit = 60;
    let remaining = null;      // null = todavía no sabemos (no se frena)
    let updatedAt = 0;
    let lastTurnAt = null;     // cuándo salió el último pedido (para espaciarlos)
    let chain = Promise.resolve();

    // Cada lugar se libera, en promedio, cada WINDOW_MS / limit (1 s con el límite de 60).
    const slotMs = () => Math.ceil(WINDOW_MS / Math.max(limit, 1));

    function noteResponse(headers) {
      if (!headers || typeof headers.get !== 'function') return;
      const total = parseInt(headers.get('X-Discogs-Ratelimit'), 10);
      const left = parseInt(headers.get('X-Discogs-Ratelimit-Remaining'), 10);
      if (Number.isFinite(total) && total > 0) limit = total;
      if (Number.isFinite(left)) { remaining = left; updatedAt = now(); }
    }

    // Cuánto esperar antes del próximo pedido (sin reservar lugar).
    function delayBeforeNext() {
      if (remaining === null) return 0;
      if (now() - updatedAt >= WINDOW_MS) return 0; // sin pedidos en 60 s: la ventana se vació
      if (remaining > RESERVE) return 0;
      return slotMs() * (RESERVE + 1 - remaining);
    }

    // Los pedidos esperan en fila para que varios en paralelo no gasten el mismo lugar.
    function waitTurn() {
      const turn = chain.then(async () => {
        if (remaining !== null && now() - updatedAt >= WINDOW_MS) remaining = limit;
        const reserveWait = delayBeforeNext();
        const paceWait = remaining !== null && lastTurnAt !== null ? Math.max(0, lastTurnAt + slotMs() - now()) : 0;
        const wait = Math.max(reserveWait, paceWait);
        if (wait > 0) await sleep(wait);
        if (reserveWait > 0) {
          remaining = RESERVE + 1; // se liberó lugar mientras tanto; la próxima respuesta lo corrige
          updatedAt = now();
        }
        lastTurnAt = now();
        if (remaining !== null) remaining--;
        return wait;
      });
      chain = turn.catch(() => {});
      return turn;
    }

    return {
      noteResponse,
      waitTurn,
      delayBeforeNext,
      get state() { return { limit, remaining, updatedAt }; }
    };
  }

  const discogsRateLimiter = createDiscogsRateLimiter();
  global.createDiscogsRateLimiter = createDiscogsRateLimiter;
  global.discogsRateLimiter = discogsRateLimiter;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createDiscogsRateLimiter, RESERVE, WINDOW_MS };
  }
})(typeof window !== 'undefined' ? window : globalThis);
