/**
 * Vinyl Stock Manager • Scan Plan (js/domain/scan-plan.js)
 * Reglas puras del escaneo del marketplace: tamaño de lote con throttling, estimación del tiempo
 * restante y volcado del resultado de un disco en el want. Extraídas de scanner.js:startMarketplaceScan
 * en la etapa 3.2, sin cambios de comportamiento.
 */
(function(global) {
  'use strict';

  const DEFAULT_BATCH_SIZE = 3;
  const THROTTLED_BATCH_SIZE = 1;
  const COOLDOWN_ITEMS = 4;

  /**
   * Decide el tamaño del próximo lote. Si Discogs limitó la tasa, pasa a 1 disco por lote
   * durante ese lote y los COOLDOWN_ITEMS siguientes.
   * @returns {{batchSize:number, cooldownItemsLeft:number, throttleStarted:boolean}}
   */
  function nextBatchSize(rateLimitTriggered, cooldownItemsLeft) {
    if (rateLimitTriggered) {
      return { batchSize: THROTTLED_BATCH_SIZE, cooldownItemsLeft: COOLDOWN_ITEMS, throttleStarted: true };
    }
    if (cooldownItemsLeft > 0) {
      return { batchSize: THROTTLED_BATCH_SIZE, cooldownItemsLeft: cooldownItemsLeft - 1, throttleStarted: false };
    }
    return { batchSize: DEFAULT_BATCH_SIZE, cooldownItemsLeft, throttleStarted: false };
  }

  /** Texto " • ⏱️ Restan ~..." para la tarjeta de progreso ('' si no queda nada). */
  function estimateRemainingText(remainingCount, elapsedTimeSec, liveScannedCount) {
    if (remainingCount <= 0) return '';
    const avgSecPerItem = liveScannedCount > 0 ? (elapsedTimeSec / liveScannedCount) : 0.4;
    const estSecRemaining = Math.round(remainingCount * avgSecPerItem);
    if (estSecRemaining < 60) {
      return ` • ⏱️ Restan ~${Math.max(1, estSecRemaining)} seg`;
    }
    const mins = Math.floor(estSecRemaining / 60);
    const secs = estSecRemaining % 60;
    return ` • ⏱️ Restan ~${mins} min ${secs > 0 ? secs + ' seg' : ''}`;
  }

  const COMMUNITY_TRUTHY_FIELDS = ['lowPrice', 'highPrice', 'ratingValue', 'catalogNumber', 'recordLabel'];

  /**
   * Vuelca en el want (item) el resultado de scanSingleRelease: conteos de oferta mundial,
   * bloqueo por envío y estadísticas de comunidad. Muta item.
   */
  /**
   * Copias en el mundo para un disco tras escanearlo. Si la página dio su total exacto
   * (worldCountExact), manda ese número; si no, no se baja del contador previo del disco.
   */
  function effectiveWorldCount(item, result) {
    const listingsCount = result.listings ? result.listings.length : 0;
    const parsedWorld = typeof result.totalWorldListings === 'number' ? result.totalWorldListings : 0;
    if (result.worldCountExact) return Math.max(parsedWorld, listingsCount);
    const initialForSale = typeof item.forSaleCount === 'number' ? item.forSaleCount : 0;
    return Math.max(parsedWorld, initialForSale, listingsCount);
  }

  function applyScanResult(item, result) {
    const listings = result.listings;
    const effectiveWorld = effectiveWorldCount(item, result);
    const noneShippable = effectiveWorld > 0 && (!listings || listings.length === 0);

    item.totalWorldListings = effectiveWorld;
    item.unshippableCount = result.unshippableCount || (noneShippable ? effectiveWorld : 0);
    item.unshippableLocations = result.unshippableLocations || [];
    item.hasShippingBlockNotice = !!result.hasShippingBlockNotice;
    item.isBlockedByShipping = !!result.isBlockedByShipping || noneShippable;
    item.forSaleCount = effectiveWorld;
    // Si el escaneo falló, el disco queda "sin verificar" (no "agotado"); un escaneo correcto lo limpia.
    item.scanFailed = !!result.scanFailed;

    const stats = result.communityStats;
    if (stats) {
      // wantCount/haveCount aceptan 0; el resto solo se copia si tiene valor.
      if (stats.wantCount !== null && stats.wantCount !== undefined) item.wantCount = stats.wantCount;
      if (stats.haveCount !== null && stats.haveCount !== undefined) item.haveCount = stats.haveCount;
      COMMUNITY_TRUTHY_FIELDS.forEach(k => { if (stats[k]) item[k] = stats[k]; });
    }
    return item;
  }

  const ScanPlan = { DEFAULT_BATCH_SIZE, COOLDOWN_ITEMS, nextBatchSize, estimateRemainingText, effectiveWorldCount, applyScanResult };

  if (typeof global !== 'undefined') global.ScanPlan = ScanPlan;
  if (typeof module !== 'undefined' && module.exports) module.exports = ScanPlan;
})(typeof window !== 'undefined' ? window : globalThis);
