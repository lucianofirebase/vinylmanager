/**
 * Vinyl Stock Manager • Estadísticas de marketplace de un release (js/infrastructure/discogs-market-stats.js)
 * GET /marketplace/stats/{release_id}?curr_abbr=XXX: copias en venta, precio más bajo y si está bloqueado
 * para la venta. Es un JSON chico: sirve para ver si un disco sin stock volvió a tener copias sin
 * escanear su página entera. Cuenta contra el límite de 60 pedidos/min (lo regula discogsRateLimiter).
 */
(function (global) {
  // Monedas que acepta curr_abbr según la documentación de la API.
  const API_CURRENCIES = ['USD', 'GBP', 'EUR', 'CAD', 'AUD', 'JPY', 'CHF', 'MXN', 'BRL', 'NZD', 'SEK', 'ZAR'];

  function parseMarketStats(json) {
    const data = typeof json === 'string' ? JSON.parse(json) : (json || {});
    const lp = data.lowest_price;
    return {
      numForSale: typeof data.num_for_sale === 'number' ? data.num_for_sale : 0,
      lowestPrice: lp && typeof lp.value === 'number' ? { value: lp.value, currency: lp.currency || 'USD' } : null,
      blocked: Boolean(data.blocked_from_sale)
    };
  }

  // currency: la moneda en que mostrar el precio; si la API no la acepta, Discogs usa la del usuario.
  async function fetchReleaseMarketStats(releaseId, { currency = '', fetchText = global.fetchDirect } = {}) {
    const curr = API_CURRENCIES.includes(String(currency).toUpperCase()) ? `?curr_abbr=${String(currency).toUpperCase()}` : '';
    const text = await fetchText(`https://api.discogs.com/marketplace/stats/${encodeURIComponent(releaseId)}${curr}`);
    return parseMarketStats(text);
  }

  const DiscogsMarketStats = { API_CURRENCIES, parseMarketStats, fetchReleaseMarketStats };
  global.DiscogsMarketStats = DiscogsMarketStats;
  if (typeof module !== 'undefined' && module.exports) module.exports = DiscogsMarketStats;
})(typeof window !== 'undefined' ? window : globalThis);
