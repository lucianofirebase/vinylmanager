(function(global) {
  'use strict';

  const GOLDMINE_RANKS = global.GOLDMINE_RANKS || {
    'M': 6,
    'Mint (M)': 6,
    'NM': 5,
    'Near Mint (NM or M-)': 5,
    'VG+': 4,
    'Very Good Plus (VG+)': 4,
    'VG': 3,
    'Very Good (VG)': 3,
    'G+': 2,
    'Good Plus (G+)': 2,
    'G': 1,
    'Good (G)': 1,
    'F': 0,
    'Fair (F)': 0,
    'P': -1,
    'Poor (P)': -1
  };

// Países del filtro "Europe" de la grilla (comparación exacta con shipsFrom en minúsculas).
const EUROPE_FILTER_COUNTRIES = ['spain', 'germany', 'france', 'italy', 'united kingdom', 'netherlands', 'belgium', 'austria', 'switzerland', 'sweden', 'norway', 'denmark', 'finland', 'portugal', 'greece', 'poland', 'ireland', 'czech republic', 'hungary', 'romania', 'bulgaria', 'croatia', 'slovenia', 'slovakia', 'slovak republic', 'estonia', 'latvia', 'lithuania', 'luxembourg', 'cyprus', 'iceland', 'españa', 'deutschland', 'francia', 'italia'];

class FilterEngine {
  constructor() {
    this.conditionRanks = GOLDMINE_RANKS;
  }

  getConditionRank(condition) {
    if (!condition) return 0;
    const clean = condition.trim();
    if (this.conditionRanks[clean] !== undefined) return this.conditionRanks[clean];
    const upper = clean.toUpperCase();
    for (const [k, v] of Object.entries(this.conditionRanks)) {
      if (k.toUpperCase() === upper) return v;
    }
    return 0;
  }

  isConditionAccepted(itemCondition, minCondition) {
    if (!minCondition || minCondition === 'any') return true;
    const itemRank = this.getConditionRank(itemCondition);
    const minRank = this.getConditionRank(minCondition);
    return itemRank >= minRank;
  }

  /**
   * Por disco, la copia más barata que cumple el estado mínimo, entre todas las copias de la tienda
   * (seller.allCopies; sin ese dato, las de seller.listings). En el orden de seller.listings.
   */
  cheapestAcceptedCopies(seller, minCondRank) {
    const pool = Array.isArray(seller.allCopies) ? seller.allCopies : (seller.listings || []);
    const best = new Map();
    pool.forEach(l => {
      if (!l || this.getConditionRank(l.mediaCondition) < minCondRank) return;
      const key = String(l.releaseId);
      const prev = best.get(key);
      if (!prev || (Number(l.priceVal) || 0) < (Number(prev.priceVal) || 0)) best.set(key, l);
    });
    const order = (seller.listings || []).map(l => String(l && l.releaseId));
    return [...best.values()].sort((a, b) => order.indexOf(String(a.releaseId)) - order.indexOf(String(b.releaseId)));
  }

  /**
   * Filtra vendedores para la grilla de resultados. Es la lógica que usa renderResults
   * (movida desde renderers.js en la etapa 3.1, sin cambios de comportamiento).
   * Muta cada vendedor: displayListings y, desde el caché de ASP, aspBannerThreshold/freeShippingThreshold.
   */
  applyFilters(sellers, options = {}) {
    const {
      minMatches, minRating, country = 'all', minCondRank = 0,
      priorityOnly = false, priorityIds = [], searchQuery = '', wants = [],
      hasShipping = false, freeShippingOnly = false,
      countryConfig = null, buyerCountry = 'Uruguay', aspCacheResolver = null
    } = options;

    return sellers.filter(seller => {
      // Filter listings matching min condition requirement
      const validListings = minCondRank > 0
        ? this.cheapestAcceptedCopies(seller, minCondRank)
        : seller.listings;

      seller.displayListings = validListings;

      // 1. Matches limit
      if (validListings.length < minMatches) return false;

      // 2. Rating limit
      if (seller.rating < minRating) return false;

      // 3. Country filter
      if (country !== 'all') {
        const loc = seller.shipsFrom.trim().toLowerCase();
        if (country === 'Europe') {
          if (!EUROPE_FILTER_COUNTRIES.some(c => loc === c)) return false;
        } else {
          // Normalize the filter value and build a set of accepted names
          const accepted = new Set([country.toLowerCase()]);
          if (countryConfig && countryConfig[country] && Array.isArray(countryConfig[country].aliases)) {
            countryConfig[country].aliases.forEach(alias => accepted.add(alias.toLowerCase()));
          }
          // Use exact match: loc must be one of the accepted names
          if (!accepted.has(loc)) return false;
        }
      }

      // 4. Priority items filter
      if (priorityOnly) {
        const hasPriorityItem = seller.listings.some(l => priorityIds.includes(l.releaseId));
        if (!hasPriorityItem) return false;
      }

      // 5. Search query filter (Artist / Album Title)
      if (searchQuery) {
        const matchesSearch = seller.listings.some(l => {
          const want = wants.find(w => w.id === l.releaseId);
          const titleMatch = want?.title?.toLowerCase().includes(searchQuery);
          const artistMatch = want?.artist?.toLowerCase().includes(searchQuery);
          const rawTitleMatch = l.title?.toLowerCase().includes(searchQuery);
          return titleMatch || artistMatch || rawTitleMatch;
        });
        if (!matchesSearch) return false;
      }
      // 6. Has shipping configured filter
      if (hasShipping && seller.isShippingEstimated) {
        return false;
      }
      // Sync cached ASP banner if available, but never overwrite a confirmed official v3 shippingPolicy
      const hasOfficialFreeShipping = Boolean(seller.shippingPolicy && seller.shippingPolicy.freeShipping && seller.shippingPolicy.freeShippingMinimum != null);
      if (!hasOfficialFreeShipping && typeof aspCacheResolver === 'function') {
        const cached = aspCacheResolver(seller.name, buyerCountry);
        if (cached !== undefined) {
          seller.aspBannerThreshold = cached;
          seller.freeShippingThreshold = cached;
          if (!cached) {
            seller.hasFreeShippingUnlocked = false;
          }
        }
      }

      // 7. Free shipping / threshold filter
      if (freeShippingOnly) {
        const hasThreshold = Boolean((seller.freeShippingThreshold && seller.freeShippingThreshold.amount > 0) || hasOfficialFreeShipping);
        const isDirectFree = Boolean(
          (seller.officialShippingPrice !== null && seller.officialShippingPrice === 0) ||
          (seller.estimatedShipping === 0 && !hasThreshold) ||
          (seller.displayListings && seller.displayListings.length > 0 && seller.displayListings.every(l => l && l.isDirectFree))
        );
        if (!hasThreshold && !isDirectFree && !seller.hasFreeShippingUnlocked) {
          return false;
        }
      }

      return true;
    });
  }

  /** Ordena una copia de la lista (lógica de renderResults, etapa 3.1). currencyMap: CURRENCY_MAP para normalizar precios. */
  // Cuánto le falta (en USD) al lote del vendedor para llegar a su envío gratis: 0 si ya lo desbloqueó,
  // Infinity si no tiene umbral conocido.
  freeShippingGapUSD(seller, currencyMap = null) {
    if (seller.hasFreeShippingUnlocked) return 0;
    const threshold = seller.freeShippingThreshold;
    if (!threshold || !(threshold.amount > 0)) return Infinity;
    const rate = (code) => (currencyMap && currencyMap[code]?.rate) || 1.0;
    const listings = seller.displayListings || seller.listings || [];
    const subtotal = listings.reduce((sum, l) => sum + (l.priceVal || 0), 0);
    const thresholdUSD = threshold.amount * rate(threshold.currency || seller.currency);
    return Math.max(thresholdUSD - subtotal * rate(seller.currency), 0);
  }

  sortSellers(sellers, sortCriteria = 'matches-desc', currencyMap = null) {
    return [...sellers].sort((a, b) => {
      const countA = (a.displayListings || a.listings || []).length;
      const countB = (b.displayListings || b.listings || []).length;

      if (sortCriteria === 'matches-desc') {
        if (countB !== countA) {
          return countB - countA; // Primary: mayor cantidad de coincidencias
        }
        return (a.totalPrice || 0) - (b.totalPrice || 0); // Secondary: menor precio total
      } else if (sortCriteria === 'price-asc') {
        // "MENOR PRECIO PROMEDIO": Costo promedio real por disco normalizado a USD
        const rateA = (currencyMap && currencyMap[a.currency]?.rate) || 1.0;
        const rateB = (currencyMap && currencyMap[b.currency]?.rate) || 1.0;
        const avgA = ((a.totalPrice || 0) * rateA) / Math.max(countA, 1);
        const avgB = ((b.totalPrice || 0) * rateB) / Math.max(countB, 1);
        if (Math.abs(avgA - avgB) > 0.01) {
          return avgA - avgB;
        }
        return countB - countA; // Desempate: mayor cantidad de discos
      } else if (sortCriteria === 'free-unlocked') {
        // Primero los que ya tienen el envío gratis desbloqueado; después los que están más cerca de desbloquearlo.
        const gapA = this.freeShippingGapUSD(a, currencyMap);
        const gapB = this.freeShippingGapUSD(b, currencyMap);
        if (gapA !== gapB) return gapA - gapB;
        if (countB !== countA) return countB - countA;
        return (a.totalPrice || 0) - (b.totalPrice || 0);
      } else if (sortCriteria === 'rating-desc') {
        const ratingA = typeof a.rating === 'number' ? a.rating : parseFloat(a.rating) || 0;
        const ratingB = typeof b.rating === 'number' ? b.rating : parseFloat(b.rating) || 0;
        if (ratingB !== ratingA) {
          return ratingB - ratingA; // Primary: mejor rating
        }
        const countRatingA = typeof a.ratingCount === 'number' ? a.ratingCount : parseInt(a.ratingCount, 10) || 0;
        const countRatingB = typeof b.ratingCount === 'number' ? b.ratingCount : parseInt(b.ratingCount, 10) || 0;
        if (countRatingB !== countRatingA) {
          return countRatingB - countRatingA;
        }
        return countB - countA;
      }
      return countB - countA;
    });
  }
}

const filterEngine = new FilterEngine();

// Static helpers on class
FilterEngine.getConditionRank = (cond) => filterEngine.getConditionRank(cond);
FilterEngine.isConditionAccepted = (itemCond, minCond) => filterEngine.isConditionAccepted(itemCond, minCond);
FilterEngine.matchesConditionFilter = (itemCond, minCond) => filterEngine.isConditionAccepted(itemCond, minCond);
FilterEngine.applyFilters = (sellers, options) => filterEngine.applyFilters(sellers, options);
FilterEngine.sortSellers = (sellers, sortBy, currencyMap) => filterEngine.sortSellers(sellers, sortBy, currencyMap);
FilterEngine.cheapestAcceptedCopies = (seller, minCondRank) => filterEngine.cheapestAcceptedCopies(seller, minCondRank);

  if (typeof global !== 'undefined') {
    global.GOLDMINE_RANKS = GOLDMINE_RANKS;
    global.FilterEngine = FilterEngine;
    global.filterEngine = filterEngine;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = FilterEngine;
    module.exports.GOLDMINE_RANKS = GOLDMINE_RANKS;
    module.exports.FilterEngine = FilterEngine;
    module.exports.filterEngine = filterEngine;
  }
})(typeof window !== 'undefined' ? window : globalThis);


