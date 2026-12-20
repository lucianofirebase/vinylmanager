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
    global.getCountryFlag = (country) => global.CurrencyService.getCountryFlag(country);
    global.detectCurrencyInContext = (text, fallback) => global.CurrencyService.detectCurrencyInContext(text, fallback);
  }

  // 2. Shipping & ASP APIs
  if (global.ShippingEngine) {
    // Si esas ofertas son exactamente un pedido del carrito de Discogs, el envío es el exacto del carrito
    // (js/infrastructure/cart-exact.js); si no, el cálculo de ShippingEngine (estimado con 2 o más discos).
    if (global.CartExact) {
      // El mismo país que usan las tarjetas (el selector "buyer-country"; si no está, el del estado).
      global.CartExact.configure({
        buyerCountry: () => {
          const el = global.document && global.document.getElementById('buyer-country');
          return (el && el.value) || (typeof state !== 'undefined' && state.buyerCountry) || '';
        }
      });
    }
    global.calculateSellerShipping = (seller, listingsList) => {
      const exact = global.CartExact ? global.CartExact.shippingFor(seller, listingsList) : null;
      return exact != null ? exact : global.ShippingEngine.calculateSellerShipping(seller, listingsList);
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
