/**
 * Vinyl Stock Manager • WantlistStats (js/domain/wantlist-stats.js)
 * Cálculo puro de las estadísticas de compra de la pestaña "Estadísticas" (sin DOM).
 * Lo dibuja js/ui/stats-insights.js. Todos los montos salen en USD (los formatea la UI).
 */
(function(global) {
  'use strict';

  // Tramos del histograma de "precio más bajo por disco" (USD). El último es abierto.
  const PRICE_EDGES_USD = [10, 20, 35, 60];
  const GRADE_ORDER = ['M', 'NM', 'VG+', 'VG', 'G+', 'G', 'F', 'P'];
  const GOOD_GRADES = new Set(['M', 'NM', 'VG+']);

  const num = (v) => {
    const n = typeof v === 'number' ? v : parseFloat(v);
    return isFinite(n) ? n : 0;
  };

  function defaultToUSD(listing) {
    const map = global.CURRENCY_MAP || {};
    const rate = (map[listing.currency] && map[listing.currency].rate) || 1;
    return num(listing.priceVal) * rate;
  }

  function defaultGrade(cond) {
    const parser = global.DiscogsParser;
    const text = String(cond || '').trim();
    if (GRADE_ORDER.includes(text.toUpperCase())) return text.toUpperCase();
    return (parser && parser.gradeFromText && parser.gradeFromText(text)) || null;
  }

  function median(sorted) {
    if (sorted.length === 0) return 0;
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  /**
   * @param {object} input
   * @param {Array} input.wants       state.wants
   * @param {Array} input.listings    state.allListings (solo copias que envían al país del comprador)
   * @param {Array} [input.sellers]   state.groupedSellers (para la tienda con más discos)
   * @param {Function} [input.toUSD]  listing -> precio en USD
   * @param {Function} [input.gradeOf] condición -> 'M' | 'NM' | 'VG+' ... | null
   * @param {Function} [input.acceptsCopy] listing -> bool: copias que cuentan para los PRECIOS (el filtro de estado).
   *   Sin él, todas. Los conteos del mercado (países, estado de las copias) usan siempre todas las copias:
   *   una copia Poor o "solo la funda" a US$0,50 no es el precio de ese disco.
   */
  function compute({ wants = [], listings = [], sellers = [], toUSD = defaultToUSD, gradeOf = defaultGrade, acceptsCopy = null } = {}) {
    const wantById = new Map();
    (wants || []).forEach(w => { if (w && w.id != null) wantById.set(String(w.id), w); });

    // Copias válidas de discos de la lista, agrupadas por disco.
    const known = (listings || []).filter(l => l && l.releaseId != null && wantById.has(String(l.releaseId)));
    const valid = known.filter(l => global.ListingPrice.isUsable(l));
    // Cuántas copias hay de cada disco: también las que no tienen precio leído (si no, "una sola copia" sería falso).
    const copiesOf = new Map();
    known.forEach(l => {
      const key = String(l.releaseId);
      if (!acceptsCopy || acceptsCopy(l)) copiesOf.set(key, (copiesOf.get(key) || 0) + 1);
    });
    const byRelease = new Map();
    valid.forEach(l => {
      const key = String(l.releaseId);
      if (!byRelease.has(key)) byRelease.set(key, []);
      byRelease.get(key).push(l);
    });

    // Por disco: copia más barata (entre las que pasan el filtro de estado) y cantidad de copias.
    const releases = [];
    byRelease.forEach((ls, key) => {
      let cheapest = null;
      let cheapestUSD = Infinity;
      ls.forEach(l => {
        if (acceptsCopy && !acceptsCopy(l)) return;
        const usd = toUSD(l);
        if (usd > 0 && usd < cheapestUSD) { cheapestUSD = usd; cheapest = l; }
      });
      if (cheapest) releases.push({ want: wantById.get(key), listing: cheapest, priceUSD: cheapestUSD, copies: copiesOf.get(key) });
    });
    releases.sort((a, b) => a.priceUSD - b.priceUSD);

    const prices = releases.map(r => r.priceUSD);
    const price = {
      releases: releases.length,
      totalUSD: prices.reduce((s, p) => s + p, 0),
      minUSD: prices.length ? prices[0] : 0,
      medianUSD: median(prices),
      maxUSD: prices.length ? prices[prices.length - 1] : 0
    };

    const edges = [0, ...PRICE_EDGES_USD, Infinity];
    const priceBuckets = edges.slice(0, -1).map((from, i) => ({
      fromUSD: from,
      toUSD: edges[i + 1],
      count: prices.filter(p => p >= from && p < edges[i + 1]).length
    }));

    // Países: cuántos discos distintos se consiguen desde cada país (y cuántas tiendas).
    const countryMap = new Map();
    valid.forEach(l => {
      const country = String(l.shipsFrom || '').trim() || t('common.noData');
      if (!countryMap.has(country)) countryMap.set(country, { country, releaseIds: new Set(), sellerNames: new Set() });
      const c = countryMap.get(country);
      c.releaseIds.add(String(l.releaseId));
      if (l.sellerName) c.sellerNames.add(String(l.sellerName).toLowerCase());
    });
    const countries = [...countryMap.values()]
      .map(c => ({ country: c.country, releases: c.releaseIds.size, sellers: c.sellerNames.size }))
      .sort((a, b) => b.releases - a.releases || b.sellers - a.sellers || a.country.localeCompare(b.country));

    // Estado del disco (Goldmine) de todas las copias.
    const gradeCounts = new Map(GRADE_ORDER.map(g => [g, 0]));
    let ungraded = 0;
    valid.forEach(l => {
      const g = gradeOf(l.mediaCondition);
      if (g && gradeCounts.has(g)) gradeCounts.set(g, gradeCounts.get(g) + 1);
      else ungraded++;
    });
    const conditions = GRADE_ORDER.map(grade => ({ grade, count: gradeCounts.get(grade) })).filter(c => c.count > 0);
    const goodCopies = conditions.filter(c => GOOD_GRADES.has(c.grade)).reduce((s, c) => s + c.count, 0);

    // Favoritos (★) y discos con una sola copia en venta.
    const favoritesTotal = [...wantById.values()].filter(w => w.isPriority).length;
    const favoritesAvailable = releases.filter(r => r.want && r.want.isPriority);
    const singleCopy = releases.filter(r => r.copies === 1);

    // Tienda que junta más discos de la lista (envío combinado).
    const topSeller = [...(sellers || [])]
      .filter(s => s && Array.isArray(s.listings) && s.listings.length > 0)
      .sort((a, b) => b.listings.length - a.listings.length || num(a.totalPrice) - num(b.totalPrice))[0] || null;

    return {
      copies: valid.length,
      releases,
      price,
      priceBuckets,
      countries,
      conditions,
      goodCopies,
      ungraded,
      favorites: { total: favoritesTotal, available: favoritesAvailable },
      singleCopy,
      topSeller: topSeller ? {
        name: topSeller.name,
        shipsFrom: topSeller.shipsFrom || '',
        count: topSeller.listings.length,
        currency: topSeller.currency || 'USD',
        subtotal: num(topSeller.subtotal),
        shipping: num(topSeller.estimatedShipping),
        listings: topSeller.listings
      } : null
    };
  }

  const WantlistStats = { compute, PRICE_EDGES_USD, GRADE_ORDER };

  if (typeof global !== 'undefined') global.WantlistStats = WantlistStats;
  if (typeof module !== 'undefined' && module.exports) module.exports = WantlistStats;
})(typeof window !== 'undefined' ? window : globalThis);
