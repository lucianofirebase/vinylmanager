/**
 * Vinyl Stock Manager • Architecture Facade Layer (js/facade.js)
 * Exposes clean, backward-compatible APIs on window for legacy callers, inline HTML event handlers,
 * and Chrome extension popup/content scripts.
 */

(function(global) {
  'use strict';

  // 1. Currency & Pricing APIs
  if (global.CurrencyService) {
    global.formatPrice = (amount, currency, displayCurrency) =>
      global.CurrencyService.formatPrice(amount, currency, displayCurrency);
    global.getCurrencyRate = (curr) => global.CurrencyService.getCurrencyRate(curr);
    global.convertPrice = (amount, from, to) => global.CurrencyService.convertPrice(amount, from, to);
    global.detectCurrencyInContext = (text, fallback) => global.CurrencyService.detectCurrencyInContext(text, fallback);
  }

  // 2. Shipping & ASP APIs
  if (global.ShippingEngine) {
    // Si esas ofertas son exactamente un pedido del carrito de Discogs, el envío es el exacto del carrito
    // (js/infrastructure/cart-exact.js); si no, el cálculo de ShippingEngine (estimado con 2 o más discos).
    // El país que analiza la app: el mismo que usan las tarjetas (selector "buyer-country"; si no, el del estado).
    const appCountry = () => {
      const el = global.document && global.document.getElementById('buyer-country');
      return (el && el.value) || (typeof state !== 'undefined' && state.buyerCountry) || '';
    };
    if (global.CartExact) global.CartExact.configure({ buyerCountry: appCountry });
    // Disco de la lista por release id, para el peso del envío (sus formatos se leen en el momento: se completan
    // después de cargar la lista). El índice se rehace si cambia la lista.
    let wantIndex = { wants: null, map: new Map() };
    const mediaOfRelease = (releaseId) => {
      const wants = typeof state !== 'undefined' ? state.wants : null;
      if (wantIndex.wants !== wants || wantIndex.size !== (wants || []).length) {
        wantIndex = { wants, size: (wants || []).length, map: new Map((wants || []).map(w => [String(w.id), w])) };
      }
      const want = wantIndex.map.get(String(releaseId));
      return want && want.media ? global.ShippingTable.mediaOf(want.media) : { grams: null, units: null };
    };
    // La tabla de envío de la tienda para el país que se analiza (js/domain/shipping-table.js), también con un
    // solo disco: el envío que muestra la página de una oferta no es el que cobra el carrito (hhv: "+€30" en la
    // oferta; el carrito cobró €10,99 por un 12" de €12,99 y €59,99 por un 2×LP).
    // Estimado (el peso de cada disco no se publica); null si la tienda no tiene tabla cargada o no alcanza.
    // La política de envío de la tienda para el país que se analiza, o null.
    const countryPolicy = (seller) => {
      const policy = typeof global.resolveSellerShippingPolicy === 'function'
        ? global.resolveSellerShippingPolicy(seller, appCountry()) : seller.shippingPolicy;
      return policy && policy.status === 'success' && String(policy.country || '') === String(appCountry()) ? policy : null;
    };
    const pickupNames = (sellerName) => {
      const name = String(sellerName || '').toLowerCase();
      const seller = (state.groupedSellers || []).find(s => s.name && s.name.toLowerCase() === name);
      const policy = seller ? countryPolicy(seller) : null;
      return (policy && policy.pickups) || [];
    };
    if (global.CartExact) global.CartExact.configure({ pickupNames });
    const tableShipping = (seller, list) => {
      if (!global.ShippingTable || !seller || !list || list.length < 1) return null;
      const policy = countryPolicy(seller);
      if (!policy) return null;
      const rate = (code) => global.CurrencyService.getCurrencyRate(code);
      const toPolicy = (seller.currency && policy.currency && seller.currency !== policy.currency)
        ? rate(seller.currency) / rate(policy.currency) : 1;
      const subtotal = list.reduce((s, l) => s + (Number(l.priceVal) || 0), 0) * toPolicy;
      const result = global.ShippingTable.estimate(policy, list.map(l => mediaOfRelease(l.releaseId)), subtotal,
        global.ShippingTable.MAX_SHIPPING_USD / rate(policy.currency));
      return result ? result.amount / toPolicy : null;
    };
    global.calculateSellerShipping = (seller, listingsList) => {
      const exact = global.CartExact ? global.CartExact.shippingFor(seller, listingsList) : null;
      if (exact != null) return exact;
      let estimate = global.ShippingEngine.calculateSellerShipping(seller, listingsList);
      // El envío gratis (umbral de la tienda) es un dato; si no, la tabla de la tienda mejora el estimado.
      if (estimate > 0) {
        const table = tableShipping(seller, listingsList);
        if (table != null) estimate = table;
      }
      // Más discos que un pedido del carrito de esa tienda: el envío no puede ser menor que el de ese pedido.
      // No con envío gratis desde un monto en la política (con más discos puede pasar a 0): supermegarecords cobraba
      // €20 en el carrito por €114 y la app mostraba €20 para €349, aunque envía gratis desde €200 a Uruguay.
      // (CartExact.floorFor ya lo descarta con el umbral del banner, que se carga después de agrupar.)
      const policy = countryPolicy(seller);
      const freeFromAmount = Boolean(policy && policy.freeShipping && policy.freeShippingMinimum != null);
      const floor = global.CartExact && !freeFromAmount ? global.CartExact.floorFor(seller, listingsList) : null;
      return floor != null ? Math.max(estimate, floor) : estimate;
    };
    global.parseShippingPoliciesJson = (data, buyerCountryVal) =>
      global.ShippingEngine.parseShippingPoliciesJson(data, buyerCountryVal);
    global.parseFreeShippingThresholds = (fullRowText, currency, buyerCountryVal, sellerShipsFrom) =>
      global.ShippingEngine.parseFreeShippingThresholds(fullRowText, currency, null, buyerCountryVal, sellerShipsFrom);
    global.isCountryEU = (c) => global.ShippingEngine.isCountryEU(c);
    global.isDomesticSeller = (shipsFrom, buyer) => global.ShippingEngine.isDomesticSeller(shipsFrom, buyer);
  }
  if (global.discogsShippingService) {
    global.getSellerShippingPolicy = (sellerId, country) =>
      global.discogsShippingService.getSellerShippingPolicy(sellerId, country);
  }

  // 3. Filter & Ranking APIs
  if (global.FilterEngine) {
    global.getConditionRank = (cond) => global.FilterEngine.getConditionRank(cond);
    global.matchesConditionFilter = (itemCond, minCond) => global.FilterEngine.matchesConditionFilter(itemCond, minCond);
  }

  // 4. Optimizer APIs
  if (global.OptimizerService) {
    global.getSmartPurchaseCombo = (filteredSellers, targetReleases) =>
      global.OptimizerService.getSmartPurchaseCombo(filteredSellers, targetReleases);
    global.calculateWishlistCompletaStats = (filteredSellers, targetReleases) =>
      global.OptimizerService.calculateWishlistCompletaStats(filteredSellers, targetReleases);
  }

  // 5. Parser APIs
  if (global.DiscogsParser) {
    global.upgradeDiscogsImageUrl = (url) => global.DiscogsParser.upgradeDiscogsImageUrl(url);
    global.parseLocalePrice = (cleanPrice, currency) => global.DiscogsParser.parseLocalePrice(cleanPrice, currency);
    global.parseWantlistHTML = (html) => global.DiscogsParser.parseWantlistHTML(html);
    // parser.js ya define parseReleaseHTML con un 4º argumento (knownForSaleCount) que scanner.js usa: no pisarla.
    if (!global.parseReleaseHTML) {
      global.parseReleaseHTML = (...args) => global.DiscogsParser.parseReleaseHTML(...args);
    }
  }

  // 6. Local Matcher APIs
  if (global.LocalMatcher) {
    global.parseSheetText = (text) => global.LocalMatcher.parseSheetText(text);
    global.matchLocalCatalog = (wants, rows, mapping) => global.LocalMatcher.matchLocalCatalog(wants, rows, mapping);
  }

  console.log('[VinylManager] Facade: APIs de dominio expuestas en window.');
})(typeof window !== 'undefined' ? window : globalThis);
