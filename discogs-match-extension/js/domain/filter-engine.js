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

// Países del filtro "Europa (región)": la Europa geográfica, con los nombres que usa Discogs en "Envíos desde"
// (en inglés). Se compara el país sin la aclaración entre paréntesis: "Spain (Canary Islands)" es Spain,
// "France (European Territory)" es France, "United Kingdom (Channel Islands)" es United Kingdom.
const EUROPE_FILTER_COUNTRIES = new Set(['albania', 'andorra', 'austria', 'belarus', 'belgium', 'bosnia-herzegovina',
  'bosnia and herzegovina', 'bulgaria', 'croatia', 'cyprus', 'czech republic', 'czechia', 'denmark', 'estonia',
  'faroe islands', 'finland', 'france', 'germany', 'gibraltar', 'greece', 'hungary', 'iceland', 'ireland', 'italy',
  'kosovo', 'latvia', 'liechtenstein', 'lithuania', 'luxembourg', 'macedonia', 'north macedonia', 'malta',
  'moldova, republic of', 'moldova', 'monaco', 'montenegro', 'netherlands', 'norway', 'poland', 'portugal', 'romania',
  'san marino', 'serbia', 'slovak republic', 'slovakia', 'slovenia', 'spain', 'sweden', 'switzerland', 'ukraine',
  'united kingdom', 'vatican city state', 'holy see (vatican city state)']);

// Texto en minúsculas y sin tildes, para buscar: "bjork" encuentra "Björk".
const foldText = (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// País de "Envíos desde" sin la aclaración final entre paréntesis, en minúsculas.
const baseCountry = (shipsFrom) => String(shipsFrom || '').replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();

class FilterEngine {
  constructor() {
    this.conditionRanks = GOLDMINE_RANKS;
  }

  /**
   * País con el que se agrupa una tienda en el selector "Origen": la clave de countryConfig si el texto de
   * "Envíos desde" lo nombra (o un alias); si no, el texto tal cual. El filtro usa la misma función, así que
   * toda tienda que aparece bajo un país en el selector pasa el filtro de ese país.
   */
  countryKeyOf(shipsFrom, countryConfig = null) {
    const clean = String(shipsFrom || '').trim();
    const lower = clean.toLowerCase();
    for (const key in (countryConfig || {})) {
      if (key === 'Other') continue;
      if (lower.includes(key.toLowerCase())) return key;
      const aliases = countryConfig[key] && countryConfig[key].aliases;
      if (Array.isArray(aliases) && aliases.map(a => String(a).toLowerCase()).some(a => a.length === 2
        ? new RegExp(`(^|[^a-z])${a}([^a-z]|$)`, 'i').test(lower)
        : lower.includes(a))) return key;
    }
    return clean;
  }

  isEuropeanCountry(shipsFrom) {
    return EUROPE_FILTER_COUNTRIES.has(baseCountry(shipsFrom));
  }

  /** ¿La oferta coincide con la búsqueda? Artista, título, sello o nº de catálogo, sin tildes ni mayúsculas. */
  listingMatchesSearch(listing, want, query) {
    const words = foldText(query).split(/\s+/).filter(Boolean);
    if (!words.length) return false;
    const w = want || {};
    const l = listing || {};
    const artist = w.artist || l.releaseArtist || l.artist || '';
    const title = w.title || l.releaseTitle || l.title || '';
    // Todas las palabras, en cualquier orden: "journey coltrane" encuentra "Alice Coltrane — Journey In…".
    const text = foldText([artist, title, l.title, w.label, w.catno].filter(Boolean).join(' '));
    return words.every(word => text.includes(word));
  }

  /** Partes de un texto que coinciden con la búsqueda: [{ text, hit }] en orden (sin distinguir tildes ni mayúsculas). */
  splitByMatch(text, query) {
    const chars = [...String(text || '')];
    const marked = new Array(chars.length).fill(false);
    const at = []; // letra original de cada letra sin tilde
    let folded = '';
    chars.forEach((c, i) => { for (const f of foldText(c)) { folded += f; at.push(i); } });
    for (const word of foldText(query).split(/\s+/).filter(Boolean)) {
      for (let p = folded.indexOf(word); p !== -1; p = folded.indexOf(word, p + word.length)) {
        for (let k = p; k < p + word.length; k++) marked[at[k]] = true;
      }
    }
    // El espacio entre dos palabras que coinciden también se marca: queda una sola franja.
    chars.forEach((c, i) => { if (/\s/.test(c) && marked[i - 1] && marked[i + 1]) marked[i] = true; });
    const parts = [];
    chars.forEach((c, i) => {
      const last = parts[parts.length - 1];
      if (last && last.hit === marked[i]) last.text += c;
      else parts.push({ text: c, hit: marked[i] });
    });
    return parts;
  }

  /** Rango Goldmine, o null si no hay estado o no se reconoce: no vale lo mismo que ningún grado. */
  getConditionRank(condition) {
    if (!condition) return null;
    const clean = condition.trim();
    if (this.conditionRanks[clean] !== undefined) return this.conditionRanks[clean];
    const upper = clean.toUpperCase();
    for (const [k, v] of Object.entries(this.conditionRanks)) {
      if (k.toUpperCase() === upper) return v;
    }
    return null;
  }

  /** Calificación de 0 a 100, o null si no se leyó. Acepta 99.5, "99.5" y "99,5%". */
  knownRating(value) {
    const text = String(value ?? '').trim().replace(/\s*%$/, '').replace(',', '.');
    const n = /^\d+(?:\.\d+)?$/.test(text) ? Number(text) : NaN;
    return n <= 100 ? n : null;
  }

  /** Calificación de una oferta o tienda. rating null: con ratingCount 0, Discogs dice que no tiene; con null, no se leyó. */
  shopRating({ rating, ratingCount } = {}) {
    const count = parseInt(ratingCount, 10);
    return { rating: this.knownRating(rating), ratingCount: count >= 0 ? count : null };
  }

  isConditionAccepted(itemCondition, minCondition) {
    if (!minCondition || minCondition === 'any') return true;
    const itemRank = this.getConditionRank(itemCondition);
    const minRank = this.getConditionRank(minCondition);
    return itemRank !== null && itemRank >= minRank;
  }

  /**
   * Por disco, la copia más barata que cumple el estado mínimo, entre todas las copias de la tienda
   * (seller.allCopies; sin ese dato, las de seller.listings). En el orden de seller.listings.
   */
  cheapestAcceptedCopies(seller, minCondRank) {
    const pool = Array.isArray(seller.allCopies) ? seller.allCopies : (seller.listings || []);
    const best = new Map();
    pool.forEach(l => {
      if (!l) return;
      const rank = this.getConditionRank(l.mediaCondition);
      if (rank === null ? minCondRank > 0 : rank < minCondRank) return; // sin dato: solo si no se pide un mínimo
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
      countryConfig = null, buyerCountry = '', aspCacheResolver = null, shippingStateOf = null, shippingOf = null, isExcluded = null,
      isBargain = null
    } = options;

    return sellers.filter(seller => {
      // Filter listings matching min condition requirement
      const accepted = minCondRank > 0
        ? this.cheapestAcceptedCopies(seller, minCondRank)
        : seller.listings;
      // "Gangas": de esas copias, solo las más baratas que la mediana de ventas de su disco.
      const validListings = isBargain ? accepted.filter(isBargain) : accepted;

      seller.displayListings = validListings;

      // 1. Matches limit
      if (validListings.length < minMatches) return false;

      // 2. Rating limit
      if (minRating > 0 && !(this.knownRating(seller.rating) >= minRating)) return false; // sin calificación no pasa un mínimo

      // 3. Country filter
      if (country !== 'all') {
        if (country === 'Europe') {
          if (!this.isEuropeanCountry(seller.shipsFrom)) return false;
        } else if (this.countryKeyOf(seller.shipsFrom, countryConfig).toLowerCase() !== String(country).toLowerCase()) {
          return false;
        }
      }

      // 4 y 5. Favoritos y búsqueda: solo con los discos que se muestran (los que pasan el estado mínimo).
      if (priorityOnly) {
        const favorites = new Set(priorityIds.map(String));
        if (!validListings.some(l => favorites.has(String(l.releaseId)))) return false;
      }
      if (searchQuery) {
        const matchesSearch = validListings.some(l =>
          this.listingMatchesSearch(l, wants.find(w => String(w.id) === String(l.releaseId)), searchQuery));
        if (!matchesSearch) return false;
      }
      // 6. Envía a mi país: con envío publicado y sin una política que diga que no envía. Si la política no se pudo
      // leer, se queda: no saber no es lo mismo que no enviar.
      if (hasShipping && (seller.isShippingEstimated || (shippingStateOf && shippingStateOf(seller) === 'no_ships'))) {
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

      if (shippingOf) this.priceSeller(seller, { shippingOf, isExcluded });
      return true;
    });
  }

  /**
   * Lo que se compraría en esta tienda: los discos que se muestran menos los que se desmarcaron, y su total con envío.
   * Todo lo que habla de plata (tarjeta, pestañas de orden, orden, opciones de compra) sale de acá.
   */
  priceSeller(seller, { shippingOf, isExcluded = null }) {
    const shown = seller.displayListings || seller.listings || [];
    seller.buyListings = isExcluded ? shown.filter(l => !isExcluded(seller, l)) : shown;
    const subtotal = seller.buyListings.reduce((sum, l) => sum + (Number(l.priceVal) || 0), 0);
    seller.totalPrice = seller.buyListings.length ? subtotal + (Number(shippingOf(seller, seller.buyListings)) || 0) : 0;
    return seller;
  }

  /** Los discos de la tienda que entran en las cuentas (ver priceSeller). */
  buyable(seller) {
    return seller.buyListings || seller.displayListings || seller.listings || [];
  }

  /** Ordena una copia de la lista (lógica de renderResults, etapa 3.1). currencyMap: CURRENCY_MAP para normalizar precios. */
  // Cuánto le falta (en USD) al lote del vendedor para llegar a su envío gratis: 0 si ya lo desbloqueó,
  // Infinity si no tiene umbral conocido. listings: el lote a mirar (por defecto, lo que se compraría en la tienda).
  freeShippingGapUSD(seller, currencyMap = null, listings = this.buyable(seller)) {
    const threshold = seller.freeShippingThreshold;
    if (!threshold || !(threshold.amount > 0)) return seller.hasFreeShippingUnlocked ? 0 : Infinity;
    const rate = (code) => (currencyMap && currencyMap[code]?.rate) || 1.0;
    const subtotal = listings.reduce((sum, l) => sum + (l.priceVal || 0), 0);
    const thresholdUSD = threshold.amount * rate(threshold.currency || seller.currency);
    return Math.max(thresholdUSD - subtotal * rate(seller.currency), 0);
  }

  sortSellers(sellers, sortCriteria = 'matches-desc', currencyMap = null) {
    return [...sellers].sort((a, b) => {
      const countA = this.buyable(a).length;
      const countB = this.buyable(b).length;

      if (sortCriteria === 'matches-desc') {
        if (countB !== countA) {
          return countB - countA; // Primary: mayor cantidad de coincidencias
        }
        // Secondary: menor precio total, en la misma moneda (USD).
        const usd = (s) => (s.totalPrice || 0) * ((currencyMap && currencyMap[s.currency]?.rate) || 1.0);
        return usd(a) - usd(b);
      } else if (sortCriteria === 'price-asc') {
        // "MENOR PRECIO PROMEDIO": Costo promedio real por disco normalizado a USD
        const rateA = (currencyMap && currencyMap[a.currency]?.rate) || 1.0;
        const rateB = (currencyMap && currencyMap[b.currency]?.rate) || 1.0;
        // Sin ningún disco marcado no hay precio por disco: va al final, no primero por "costar 0".
        const avgA = countA ? ((a.totalPrice || 0) * rateA) / countA : Number.MAX_VALUE;
        const avgB = countB ? ((b.totalPrice || 0) * rateB) / countB : Number.MAX_VALUE;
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
        const ra = this.shopRating(a), rb = this.shopRating(b);
        if ((ra.rating === null) !== (rb.rating === null)) return ra.rating === null ? 1 : -1; // sin calificación, al final
        if (ra.rating !== rb.rating) return rb.rating - ra.rating;
        if ((ra.ratingCount || 0) !== (rb.ratingCount || 0)) return (rb.ratingCount || 0) - (ra.ratingCount || 0);
        return countB - countA;
      }
      return countB - countA;
    });
  }
}

const filterEngine = new FilterEngine();

// Static helpers on class
FilterEngine.getConditionRank = (cond) => filterEngine.getConditionRank(cond);
FilterEngine.knownRating = (value) => filterEngine.knownRating(value);
FilterEngine.shopRating = (shop) => filterEngine.shopRating(shop);
FilterEngine.isConditionAccepted = (itemCond, minCond) => filterEngine.isConditionAccepted(itemCond, minCond);
FilterEngine.matchesConditionFilter = (itemCond, minCond) => filterEngine.isConditionAccepted(itemCond, minCond);
FilterEngine.applyFilters = (sellers, options) => filterEngine.applyFilters(sellers, options);
FilterEngine.sortSellers = (sellers, sortBy, currencyMap) => filterEngine.sortSellers(sellers, sortBy, currencyMap);
FilterEngine.priceSeller = (seller, options) => filterEngine.priceSeller(seller, options);
FilterEngine.freeShippingGapUSD = (seller, currencyMap, listings) => filterEngine.freeShippingGapUSD(seller, currencyMap, listings);
FilterEngine.buyable = (seller) => filterEngine.buyable(seller);
FilterEngine.cheapestAcceptedCopies = (seller, minCondRank) => filterEngine.cheapestAcceptedCopies(seller, minCondRank);
FilterEngine.countryKeyOf = (shipsFrom, countryConfig) => filterEngine.countryKeyOf(shipsFrom, countryConfig);
FilterEngine.isEuropeanCountry = (shipsFrom) => filterEngine.isEuropeanCountry(shipsFrom);
FilterEngine.listingMatchesSearch = (listing, want, query) => filterEngine.listingMatchesSearch(listing, want, query);
FilterEngine.splitByMatch = (text, query) => filterEngine.splitByMatch(text, query);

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


