/**
 * Vinyl Stock Manager • Marketplace Parser Module (js/parser.js)
 * DOMParser for Discogs marketplace listings, pricing formats, seller metrics & shipping tiers
 */

const SELLER_ID_CACHE_PREFIX = 'discogs_seller_id_';

// País del comprador: el que se pasa, el selector de la UI, state o el guardado. Fuente única para toda la UI.
// Sin país elegido devuelve '' (antes se suponía Uruguay y se calculaban envíos a un país que nadie eligió).
function resolveBuyerCountry(buyerCountryVal) {
  const fromSelect = typeof buyerCountry !== 'undefined' && buyerCountry ? buyerCountry.value : '';
  const fromState = typeof state !== 'undefined' && state ? state.buyerCountry : '';
  let saved = '';
  try { saved = localStorage.getItem('buyer_country') || ''; } catch (e) { /* sin almacenamiento */ }
  return String(buyerCountryVal || fromSelect || fromState || saved || '').trim();
}

// Caché de ASP: la fuente única es CacheRepository (etapa 2.2).
function getCachedAspBanner(sellerName, buyerCountryVal = null) {
  return cacheRepository.getCachedAspBanner(sellerName, resolveBuyerCountry(buyerCountryVal));
}

function setCachedAspBanner(sellerName, buyerCountryVal, threshold) {
  cacheRepository.setCachedAspBanner(sellerName, resolveBuyerCountry(buyerCountryVal), threshold);
}

async function resolveSellerId(sellerName) {
  if (!sellerName) return null;
  const cleanSeller = sellerName.trim();
  const cacheKey = `${SELLER_ID_CACHE_PREFIX}${cleanSeller.toLowerCase()}`;
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) {
      const parsedId = parseInt(cached, 10);
      if (parsedId > 0) return parsedId;
    }
  } catch (e) {}

  try {
    const userUrl = `https://api.discogs.com/users/${encodeURIComponent(cleanSeller)}`;
    let userJsonStr = null;
    if (typeof fetchThroughTab === 'function') {
      try {
        userJsonStr = await fetchThroughTab(userUrl);
      } catch (tabErr) {}
    }
    if (!userJsonStr && typeof fetchDirect === 'function') {
      try {
        userJsonStr = await fetchDirect(userUrl);
      } catch (dirErr) {}
    }
    if (!userJsonStr) {
      try {
        const resp = await fetch(userUrl, { headers: { 'Accept': 'application/json' } });
        if (resp.ok) userJsonStr = await resp.text();
      } catch (fErr) {}
    }

    if (userJsonStr) {
      const userData = typeof userJsonStr === 'object' ? userJsonStr : JSON.parse(userJsonStr);
      if (userData && userData.id) {
        const id = parseInt(userData.id, 10);
        if (id > 0) {
          try {
            localStorage.setItem(cacheKey, String(id));
          } catch (e) {}
          return id;
        }
      }
    }
  } catch (e) {
    console.warn(`[ASP] Error resolviendo sellerId para ${cleanSeller}:`, e);
  }
  return null;
}

let aspRateLimitCooldownUntil = 0;

function isAspRateLimited() {
  return Date.now() < aspRateLimitCooldownUntil;
}
if (typeof window !== 'undefined') {
  window.isAspRateLimited = isAspRateLimited;
}



function parseReleaseHTML(html, releaseId, buyerCountry = resolveBuyerCountry(), knownForSaleCount = 0) {
  if (typeof DiscogsParser !== 'undefined' && typeof DiscogsParser.parseReleaseHTML === 'function') {
    const res = DiscogsParser.parseReleaseHTML(html, releaseId, buyerCountry, cacheRepository);
    // Discogs dice "no se envía a tu país" y no muestra filas: todas las copias en venta que informó
    // la wantlist son no enviables. (El dominio ya fuerza un mínimo de 1, así que no se compara con 0.)
    const known = typeof knownForSaleCount === 'number' ? knownForSaleCount : 0;
    if (res && res.hasShippingBlockNotice && (res.listings || []).length === 0 && known > res.totalWorldListings) {
      res.totalWorldListings = known;
      res.unshippableCount = Math.max(res.unshippableCount || 0, known);
      if (res.communityStats) res.communityStats.totalOffersCount = known;
    }
    return res;
  }
  return {
    listings: [],
    totalWorldListings: 0,
    unshippableCount: 0,
    unshippableLocations: [],
    isBlockedByShipping: false,
    hasShippingBlockNotice: false,
    communityStats: { haveCount: null, wantCount: null, lowPrice: null, highPrice: null, ratingValue: null, catalogNumber: null, recordLabel: null, totalOffersCount: 0 }
  };
}

function groupListingsBySeller() {
  const sellersMap = {};
  const buyerCountryVal = resolveBuyerCountry();
  
  const isCountryEU = (c) => ShippingEngine.isCountryEU(c);
  const isBuyerEU = isCountryEU(buyerCountryVal);

  (state.allListings || []).forEach(listing => {
    if (!listing) return;
    const sName = (listing.sellerName || '').trim() || 'Vendedor Desconocido';
    
    // Normalize and sanitize price value
    const rawPrice = typeof listing.priceVal === 'number' ? listing.priceVal : parseFloat(listing.priceVal);
    listing.priceVal = (!isNaN(rawPrice) && isFinite(rawPrice) && rawPrice > 0) ? rawPrice : 0;

    // Preserve the detected listing currency
    if (listing.currency === 'JPY' && listing.priceVal < 100) {
      listing.currency = 'USD';
    }
    
    if (!sellersMap[sName]) {
      const rawRating = typeof listing.rating === 'number' ? listing.rating : parseFloat(listing.rating);
      const rawRatingCount = typeof listing.ratingCount === 'number' ? listing.ratingCount : parseInt(listing.ratingCount, 10);
      
      const cachedThresh = (listing.thresholds && listing.thresholds.aspBannerThreshold) || getCachedAspBanner(sName, buyerCountryVal) || null;
      const cachedOfficial = (typeof state !== 'undefined' && state?.verifiedShipping && state.verifiedShipping[sName.toLowerCase()]) || 
                             (typeof shopApiClient !== 'undefined' && shopApiClient._shippingCache && shopApiClient._shippingCache.get(sName.toLowerCase())) || null;

      sellersMap[sName] = {
        name: sName,
        sellerId: listing.sellerId || null,
        rating: (!isNaN(rawRating) && isFinite(rawRating)) ? rawRating : 100,
        ratingCount: (!isNaN(rawRatingCount) && isFinite(rawRatingCount)) ? rawRatingCount : 0,
        shipsFrom: (listing.shipsFrom || 'Internacional').trim(),
        currency: listing.currency || 'USD',
        aspBannerThreshold: cachedThresh,
        freeShippingThreshold: cachedThresh,
        isShippingOfficial: Boolean(cachedOfficial?.isOfficial),
        officialShippingPrice: cachedOfficial ? cachedOfficial.shippingPrice : null,
        officialShippingCurrency: cachedOfficial ? cachedOfficial.currency : null,
        listings: []
      };
    } else {
      if (!sellersMap[sName].sellerId && listing.sellerId) {
        sellersMap[sName].sellerId = listing.sellerId;
      }
      if (!sellersMap[sName].aspBannerThreshold && listing.thresholds && listing.thresholds.aspBannerThreshold) {
        sellersMap[sName].aspBannerThreshold = listing.thresholds.aspBannerThreshold;
        sellersMap[sName].freeShippingThreshold = listing.thresholds.aspBannerThreshold;
      }
      if (!sellersMap[sName].isShippingOfficial && typeof state !== 'undefined' && state?.verifiedShipping && state.verifiedShipping[sName.toLowerCase()]) {
        const off = state.verifiedShipping[sName.toLowerCase()];
        sellersMap[sName].isShippingOfficial = true;
        sellersMap[sName].officialShippingPrice = off.shippingPrice;
        sellersMap[sName].officialShippingCurrency = off.currency;
      }
    }
    
    // Todas las copias, también las repetidas: el filtro de estado elige la más barata que lo cumple
    // (FilterEngine). Sin esto, con una copia VG a €3,99 y otra VG+ a €4,99 del mismo disco, "VG+ o superior"
    // sacaba el disco entero.
    if (!sellersMap[sName].allCopies) sellersMap[sName].allCopies = [];
    sellersMap[sName].allCopies.push(listing);

    // Avoid double listings of same release by same seller (keep cheapest copy)
    const existing = sellersMap[sName].listings.find(l => l && String(l.releaseId) === String(listing.releaseId));
    if (existing) {
      if (listing.priceVal < existing.priceVal) {
        const idx = sellersMap[sName].listings.indexOf(existing);
        sellersMap[sName].listings[idx] = listing;
      }
    } else {
      sellersMap[sName].listings.push(listing);
    }
  });
  
  // Convert map to array and calculate metrics
  state.groupedSellers = Object.values(sellersMap).map(seller => {
    const listCount = (seller.listings || []).length;
    const subtotal = (seller.listings || []).reduce((sum, item) => sum + (item.priceVal || 0), 0);
    
    // Determine location relationship defensively using universal country matching
    let isDomestic = false;
    if (typeof isDomesticSeller === 'function') {
      isDomestic = isDomesticSeller(seller.shipsFrom, buyerCountryVal);
    } else {
      const shipsFromLower = (seller.shipsFrom || '').toLowerCase();
      const buyerLower = (buyerCountryVal || 'uruguay').toLowerCase();
      isDomestic = shipsFromLower.includes(buyerLower) || buyerLower.includes(shipsFromLower);
    }
    
    let isEUToEU = false;
    if (!isDomestic && isBuyerEU && isCountryEU(seller.shipsFrom)) {
      isEUToEU = true;
    }
    
    // Save properties to seller object
    seller.isDomestic = isDomestic;
    seller.isEUToEU = isEUToEU;

    // Free shipping threshold resolution:
    // 1. Authoritative cache for buyer's country takes absolute priority (handles both positive thresholds and verified negative nulls)
    // 2. Listing-level threshold detected during scan (only if domestic or matches region/worldwide)
    const cachedAspForSeller = typeof getCachedAspBanner === 'function' ? getCachedAspBanner(seller.name, buyerCountryVal) : undefined;
    let finalThresh = null;
    // 0. La política de la tienda para este país, si ya se leyó: al reagrupar (p. ej. al leer el carrito) el monto
    //    se perdía hasta la próxima consulta, y con él el aviso de cuánto falta para el envío gratis.
    const policy = resolveSellerShippingPolicy(seller, resolveBuyerCountry(buyerCountryVal));
    if (policy && policy.status === 'success' && policy.country === resolveBuyerCountry(buyerCountryVal)) {
      finalThresh = policyFreeShippingThreshold(policy);
    } else if (cachedAspForSeller !== undefined) {
      finalThresh = cachedAspForSeller;
    } else if (seller.aspBannerThreshold) {
      finalThresh = seller.aspBannerThreshold;
    } else {
      const listingThresh = (seller.listings || []).find(l => l && (l.freeShippingThreshold || l.thresholds?.aspBannerThreshold));
      const detectedThresh = listingThresh?.freeShippingThreshold || listingThresh?.thresholds?.aspBannerThreshold || null;
      if (detectedThresh && (isDomestic || detectedThresh.region || /(?:worldwide|international)/i.test(detectedThresh.raw || ''))) {
        finalThresh = detectedThresh;
      }
    }
    seller.aspBannerThreshold = finalThresh;
    seller.freeShippingThreshold = finalThresh;
    
    let hasFreeShippingUnlocked = false;
    if (seller.freeShippingThreshold && seller.freeShippingThreshold.amount > 0) {
      let thresholdInSellerCurrency = seller.freeShippingThreshold.amount;
      if (seller.freeShippingThreshold.currency && seller.currency && seller.freeShippingThreshold.currency !== seller.currency) {
        const threshRate = CURRENCY_MAP[seller.freeShippingThreshold.currency]?.rate || 1.0;
        const sellerRate = CURRENCY_MAP[seller.currency]?.rate || 1.0;
        thresholdInSellerCurrency = (thresholdInSellerCurrency * threshRate) / sellerRate;
      }
      hasFreeShippingUnlocked = subtotal >= thresholdInSellerCurrency;
    }
    
    const estimatedShipping = calculateSellerShipping(seller, seller.listings || []);
    const totalPrice = subtotal + estimatedShipping;
    
    return {
      ...seller,
      matchCount: listCount,
      subtotal: parseFloat(subtotal.toFixed(2)),
      estimatedShipping: parseFloat(estimatedShipping.toFixed(2)),
      totalPrice: parseFloat(totalPrice.toFixed(2)),
      isDomestic,
      isEUToEU,
      // Envío desconocido solo si NINGUNA oferta muestra un envío a tu país. Discogs a veces muestra "+envío" sin
      // monto en una oferta de una tienda que sí envía (pasó con hhv: 6 de 48); antes con una sola alcanzaba para
      // marcar la tienda entera como estimada y el filtro "Envía a mi país" la sacaba.
      isShippingEstimated: seller.isShippingOfficial ? false : !(seller.listings || []).some(l => l && !l.isShippingEstimated),
      isShippingOfficial: Boolean(seller.isShippingOfficial),
      officialShippingPrice: seller.officialShippingPrice !== undefined ? seller.officialShippingPrice : null,
      officialShippingCurrency: seller.officialShippingCurrency || null,
      freeShippingThreshold: seller.freeShippingThreshold || null,
      hasFreeShippingUnlocked
    };
  });
  
  // Sort sellers primarily by match count descending, secondary by price ascending
  state.groupedSellers.sort((a, b) => {
    if (b.matchCount !== a.matchCount) return b.matchCount - a.matchCount;
    return a.totalPrice - b.totalPrice;
  });

  console.log('Grouped sellers with location-based shipping:', state.groupedSellers);
  populateCountryFilter();
}

