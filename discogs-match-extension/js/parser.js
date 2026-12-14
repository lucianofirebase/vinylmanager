/**
 * Vinyl Stock Manager • Marketplace Parser Module (js/parser.js)
 * DOMParser for Discogs marketplace listings, pricing formats, seller metrics & shipping tiers
 */

// Helper to calculate estimated shipping for a seller based on matches count (accounting for weight tiers & per-disc increments)
function calculateSellerShipping(seller, listingsList) {
  return (typeof ShippingEngine !== 'undefined' && ShippingEngine.calculateSellerShipping)
    ? ShippingEngine.calculateSellerShipping(seller, listingsList)
    : 0;
}

function parseWantlistHTML(html) {
  return (typeof DiscogsParser !== 'undefined' && DiscogsParser.parseWantlistHTML)
    ? DiscogsParser.parseWantlistHTML(html)
    : [];
}

function parseLocalePrice(cleanPrice, currency) {
  return (typeof DiscogsParser !== 'undefined' && DiscogsParser.parseLocalePrice)
    ? DiscogsParser.parseLocalePrice(cleanPrice, currency)
    : (parseFloat(cleanPrice) || 0);
}

function detectCurrencyInContext(text, fallbackCurrency = 'USD') {
  return (typeof CurrencyService !== 'undefined' && CurrencyService.detectCurrencyInContext)
    ? CurrencyService.detectCurrencyInContext(text, fallbackCurrency)
    : (fallbackCurrency || 'USD');
}

const ASP_CACHE_PREFIX = 'discogs_asp_banner_v12_';
const ASP_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const SELLER_ID_CACHE_PREFIX = 'discogs_seller_id_';

function getCachedAspBanner(sellerName, buyerCountryVal = null) {
  if (!sellerName) return undefined;
  const cleanSeller = sellerName.trim();
  const buyer = buyerCountryVal || (typeof buyerCountry !== 'undefined' && buyerCountry ? buyerCountry.value : (typeof state !== 'undefined' && state && state.buyerCountry ? state.buyerCountry : 'Uruguay')) || 'Uruguay';
  const cacheKey = `${ASP_CACHE_PREFIX}${cleanSeller.toLowerCase()}_${buyer.toLowerCase()}`;
  try {
    const raw = localStorage.getItem(cacheKey);
    if (!raw) return undefined;
    const data = JSON.parse(raw);
    if (data && (Date.now() - data.timestamp < ASP_CACHE_TTL_MS)) {
      if (data.threshold) return data.threshold;
      if (data.hasBanner === false) return null; // Verified no banner
    }
  } catch (e) {}
  return undefined;
}

function setCachedAspBanner(sellerName, buyerCountryVal, threshold) {
  if (!sellerName) return;
  const cleanSeller = sellerName.trim();
  const buyer = buyerCountryVal || (typeof buyerCountry !== 'undefined' && buyerCountry ? buyerCountry.value : (typeof state !== 'undefined' && state && state.buyerCountry ? state.buyerCountry : 'Uruguay')) || 'Uruguay';
  const cacheKey = `${ASP_CACHE_PREFIX}${cleanSeller.toLowerCase()}_${buyer.toLowerCase()}`;
  try {
    localStorage.setItem(cacheKey, JSON.stringify({
      timestamp: Date.now(),
      hasBanner: Boolean(threshold),
      threshold: threshold || null
    }));
  } catch (e) {}
}

/**
 * Parse official Discogs shipping policies JSON endpoint:
 * https://api.discogs.com/v3/marketplace/shipping/policies?seller_id=${seller_id}&country=${country}
 */
function parseShippingPoliciesJson(data, buyerCountryVal = 'Uruguay') {
  return (typeof ShippingEngine !== 'undefined' && ShippingEngine.parseShippingPoliciesJson)
    ? ShippingEngine.parseShippingPoliciesJson(data, buyerCountryVal)
    : null;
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
    console.warn(`[DEBUG ASP] Error resolviendo sellerId para ${cleanSeller}:`, e);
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

/**
 * Maps a country name to its ISO-3166-1 alpha-2 code for use in Discogs country-filtered URLs.
 * Returns null if no mapping is found (will use unfiltered URL as fallback).
 */
function countryNameToCode(countryName) {
  if (!countryName) return null;
  const lower = countryName.toLowerCase().trim();
  const map = {
    'uruguay': 'UY', 'argentina': 'AR', 'brazil': 'BR', 'chile': 'CL', 'colombia': 'CO',
    'peru': 'PE', 'mexico': 'MX', 'united states': 'US', 'usa': 'US', 'us': 'US',
    'canada': 'CA', 'united kingdom': 'GB', 'uk': 'GB', 'great britain': 'GB',
    'germany': 'DE', 'deutschland': 'DE', 'france': 'FR', 'spain': 'ES', 'españa': 'ES',
    'italy': 'IT', 'netherlands': 'NL', 'belgium': 'BE', 'sweden': 'SE', 'norway': 'NO',
    'denmark': 'DK', 'finland': 'FI', 'poland': 'PL', 'czech republic': 'CZ',
    'austria': 'AT', 'switzerland': 'CH', 'portugal': 'PT', 'greece': 'GR',
    'australia': 'AU', 'new zealand': 'NZ', 'japan': 'JP', 'south korea': 'KR',
    'china': 'CN', 'india': 'IN', 'russia': 'RU', 'south africa': 'ZA',
    'israel': 'IL', 'turkey': 'TR', 'indonesia': 'ID', 'philippines': 'PH',
    'thailand': 'TH', 'malaysia': 'MY', 'singapore': 'SG', 'hong kong': 'HK',
    'taiwan': 'TW', 'ukraine': 'UA', 'hungary': 'HU', 'romania': 'RO',
    'slovakia': 'SK', 'croatia': 'HR', 'slovenia': 'SI', 'serbia': 'RS',
    'bulgaria': 'BG', 'estonia': 'EE', 'latvia': 'LV', 'lithuania': 'LT',
    'ireland': 'IE', 'iceland': 'IS', 'luxembourg': 'LU', 'malta': 'MT',
    'cyprus': 'CY', 'latvia': 'LV'
  };
  return map[lower] || null;
}

/**
 * Parse the seller's storefront HTML DOM for official Discogs ASP free-shipping promo banners.
 * Looks for the dedicated banner element Discogs renders (e.g. <div class="seller-promo"> or 
 * similar promo text blocks), then falls back to regex on page text.
 * Returns threshold object or null.
 */
function parseStorefrontHtmlForBanner(html, buyer, sellerShipsFrom) {
  if (!html || html.length < 200) return null;

  try {
    const domParser = new DOMParser();
    const doc = domParser.parseFromString(html, 'text/html');

    // 1. Check if seller explicitly does NOT ship to buyer country (hard negative)
    const bodyText = (doc.body ? doc.body.textContent : html);
    const buyerLower = buyer.toLowerCase();
    const doesNotShipPatterns = [
      /does\s+not\s+ship\s+to/i,
      /no\s+hace?\s+env[íi]os?\s+a/i,
      /no\s+envia?\s+a/i,
      /not\s+available\s+in/i,
      /no\s+disponible\s+en/i
    ];
    // Only mark as hard negative if the text mentions the buyer country explicitly
    for (const pat of doesNotShipPatterns) {
      const match = bodyText.match(pat);
      if (match) {
        const context = bodyText.slice(
          Math.max(0, (bodyText.indexOf(match[0])) - 5),
          Math.min(bodyText.length, (bodyText.indexOf(match[0])) + match[0].length + 60)
        ).toLowerCase();
        if (context.includes(buyerLower) || context.includes('uruguay') && buyerLower.includes('urug')) {
          console.log(`[DEBUG ASP] Hard negative: seller does not ship to "${buyer}"`);
          return { _hardNegative: true };
        }
      }
    }

    // 2. DOM-first: look for Discogs promo/banner elements
    const bannerSelectors = [
      '.seller-promo', '.seller-promo-banner', '[class*="seller-promo"]',
      '[class*="sellerPromo"]', '[class*="promo-banner"]', '[class*="PromoBanner"]',
      '.asp-banner', '[data-asp]', '[class*="free-shipping-banner"]',
      '[class*="freeShipping"]', '.marketplace-promo', '[class*="marketplacePromo"]'
    ];

    for (const sel of bannerSelectors) {
      const el = doc.querySelector(sel);
      if (el) {
        const bannerText = el.textContent || '';
        const parsed = parseFreeShippingThresholds(bannerText, null, buyer, sellerShipsFrom);
        if (parsed?.aspBannerThreshold) {
          console.log(`[DEBUG ASP] ✓ Banner DOM element found (${sel}):`, parsed.aspBannerThreshold);
          return parsed.aspBannerThreshold;
        }
      }
    }

    // 3. Regex on full page text (existing approach)
    const parsed = parseFreeShippingThresholds(html, null, buyer, sellerShipsFrom);
    if (parsed?.aspBannerThreshold) {
      console.log(`[DEBUG ASP] ✓ Banner found via regex on page text:`, parsed.aspBannerThreshold);
      return parsed.aspBannerThreshold;
    }
  } catch (e) {
    console.warn('[DEBUG ASP] Error parsing storefront HTML:', e.message);
  }

  return null;
}

async function checkSellerAspBanner(sellerName, buyerCountryVal = null, sellerId = null, sellerShipsFrom = null) {
  if (!sellerName) return null;
  const cleanSeller = sellerName.trim();
  const buyer = buyerCountryVal || (typeof buyerCountry !== 'undefined' && buyerCountry ? buyerCountry.value : (typeof state !== 'undefined' && state && state.buyerCountry ? state.buyerCountry : 'Uruguay')) || 'Uruguay';
  
  if (Date.now() < aspRateLimitCooldownUntil) {
    console.warn(`[DEBUG ASP] Cooldown activo por 429 (${Math.ceil((aspRateLimitCooldownUntil - Date.now()) / 1000)}s restantes). Omitiendo "${cleanSeller}".`);
    return null;
  }

  const cached = getCachedAspBanner(sellerName, buyer);
  if (cached !== undefined) {
    return cached;
  }

  console.group(`🔍 [DEBUG ASP] "${cleanSeller}" para país "${buyer}"`);

  let threshold = null;
  let fetchSucceeded = false;

  // Build country-filtered storefront URL so Discogs shows only listings/banners valid for buyer's country
  const countryCode = countryNameToCode(buyer);
  const storeBaseUrl = `https://www.discogs.com/seller/${encodeURIComponent(cleanSeller)}`;
  const storeUrl = countryCode
    ? `${storeBaseUrl}?ships_to=${encodeURIComponent(countryCode)}`
    : storeBaseUrl;

  // Scrape seller storefront page HTML (with country filter applied)
  if (typeof fetchThroughTab === 'function') {
    try {
      console.log(`[DEBUG ASP] Solicitando URL (storefront con país "${buyer}" / código "${countryCode || 'N/A'}"): ${storeUrl}`);
      const storeHtml = await fetchThroughTab(storeUrl);
      if (storeHtml && storeHtml.length > 200) {
        fetchSucceeded = true;
        const result = parseStorefrontHtmlForBanner(storeHtml, buyer, sellerShipsFrom);
        if (result && result._hardNegative) {
          // Seller explicitly does not ship to buyer's country → cache as confirmed no-banner
          console.log(`[DEBUG ASP] Seller "${cleanSeller}" confirmed does not ship to "${buyer}". Caching negative.`);
          console.groupEnd();
          setCachedAspBanner(cleanSeller, buyer, null);
          return null;
        }
        threshold = result || null;
      }
    } catch (errStore) {
      console.warn(`[DEBUG ASP] Storefront falló para ${cleanSeller}:`, errStore.message);
      if (errStore.isRateLimited || errStore.status === 429 || (errStore.message && errStore.message.includes('429'))) {
        aspRateLimitCooldownUntil = Date.now() + 30000;
        console.warn(`[DEBUG ASP] 429 Detectado en Discogs. Activando cooldown de 30 segundos.`);
      }
    }
  }

  if (threshold) {
    console.log(`[DEBUG ASP] ✓ Encontrado umbral oficial para ${cleanSeller}:`, threshold);
  } else {
    console.log(`[DEBUG ASP] ✗ Sin umbral de envío gratis oficial para ${cleanSeller} hacia ${buyer}`);
  }

  console.groupEnd();
  
  if (fetchSucceeded) {
    setCachedAspBanner(cleanSeller, buyer, threshold);
  } else {
    console.warn(`[DEBUG ASP] No se obtuvo respuesta válida para ${cleanSeller}, NO se guarda resultado negativo.`);
  }

  return threshold;
}

const OFFICIAL_MODAL_SHIPPING_REGEX = /(?:free\s+shipping|env[íi]o\s+(?:gratuito|gratis)|kostenloser\s+versand|frais\s+de\s+port\s+gratuits?|livraison\s+gratuite|spedizione\s+gratuita)\s*:\s*[\s\S]{0,100}?\b(?:subtotal|zwischensumme|sous-total|subtotale|pedido|order)\b[\s\S]{0,80}?(?:debe\s+ser|must\s+be|doit\s+[êe]tre|muss\s+mindestens|deve\s+essere|al\s+menos|at\s+least|mindestens)[\s\S]{0,40}?(?:de\s+|d'au\s+moins\s+)?(?:[€$£¥]\s*|\b(?:eur|usd|gbp|cad|aud)\b\s*)?([0-9]+(?:[.,][0-9]{1,2})?)/i;

const GENERAL_FREE_SHIP_REGEX = /(?:free\s+(?:(?:worldwide|international|domestic|airmail|standard|express)\s+)?(?:shipping|delivery|postage)|env[íi]o\s+(?:(?:internacional|dom[ée]stico|est[áa]ndar|express)\s+)?(?:gratis|gratuito)|port\s+gratuit|livraison\s+gratuite|kostenloser\s+versand|spedizione\s+gratuita)\s*(?:on\s+orders\s+over|for\s+orders\s+over|orders\s+over|orders\s+from|over|from|a\s+partir\s+de|en\s+pedidos\s+(?:de\s+m[áa]s\s+de|superiores\s+a|a\s+partir\s+de)?|superando\s+(?:los\s+)?|en\s+compras\s+mayores\s+a|ab|d[èe]s|oltre)\s*(?:[€$£¥]\s*|\b(?:eur|usd|gbp|cad|aud)\b\s*)?([0-9]+(?:[.,][0-9]{1,2})?)/i;

function doesRegionMatchBuyer(regionName, buyerCountryVal) {
  if (!regionName || !buyerCountryVal) return false;
  const reg = regionName.toLowerCase().trim();
  const buyer = buyerCountryVal.toLowerCase().trim();

  // Worldwide indicators
  if (/\b(worldwide|international|internacional|all\s+countries|rest\s+of\s+(?:the\s+)?world|global|everywhere|cualquier\s+pa[íi]s|todos\s+los\s+pa[íi]ses)\b/i.test(reg)) {
    return true;
  }

  // Exact or substring match
  if (reg.includes(buyer) || buyer.includes(reg)) {
    return true;
  }

  // Common aliases
  if (buyer === 'uruguay' && /\b(uruguay|sudam[ée]rica|south\s+america|am[ée]rica\s+del\s+sur|mercosur)\b/i.test(reg)) return true;
  if ((buyer === 'united states' || buyer === 'usa' || buyer === 'us') && /\b(united\s+states|usa|u\.s\.a\.|u\.s\.|us|domestic)\b/i.test(reg)) return true;
  if ((buyer === 'united kingdom' || buyer === 'uk') && /\b(united\s+kingdom|uk|great\s+britain|gb|england)\b/i.test(reg)) return true;
  if ((buyer === 'germany' || buyer === 'deutschland') && /\b(germany|deutschland|de)\b/i.test(reg)) return true;
  if ((buyer === 'spain' || buyer === 'españa') && /\b(spain|españa|es)\b/i.test(reg)) return true;

  // Europe / EU
  const isBuyerEU = typeof isCountryEU === 'function' ? isCountryEU(buyerCountryVal) : false;
  if (isBuyerEU && /\b(europe|europa|eu|european\s+union)\b/i.test(reg)) return true;

  return false;
}

function parseFreeShippingThresholds(fullRowText, currency = 'USD', buyerCountryVal = 'Uruguay', sellerShipsFrom = '') {
  return (typeof ShippingEngine !== 'undefined' && ShippingEngine.parseFreeShippingThresholds)
    ? ShippingEngine.parseFreeShippingThresholds(fullRowText, currency, detectCurrencyInContext, buyerCountryVal, sellerShipsFrom)
    : null;
}

function parseReleaseHTML(html, releaseId, buyerCountry = 'Uruguay', knownForSaleCount = 0) {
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
  const buyerCountryVal = (buyerCountry ? buyerCountry.value : 'Uruguay') || 'Uruguay';
  
  // List of European countries to check EU-to-EU shipping
  const euroCountries = ['spain', 'germany', 'france', 'italy', 'united kingdom', 'uk', 'netherlands', 'belgium', 'austria', 'switzerland', 'sweden', 'norway', 'portugal', 'greece', 'poland', 'ireland', 'spain (es)', 'deutschland', 'de', 'es'];
  
  const isCountryEU = (c) => {
    if (!c || typeof c !== 'string') return false;
    const lower = c.toLowerCase();
    return euroCountries.some(eu => lower.includes(eu));
  };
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
    if (cachedAspForSeller !== undefined) {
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
        thresholdInSellerCurrency = (thresholdInSellerCurrency / threshRate) * sellerRate;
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
      isShippingEstimated: seller.isShippingOfficial ? false : (seller.listings || []).some(l => l && l.isShippingEstimated),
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

