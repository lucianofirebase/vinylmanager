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
      return t('eta.seconds', { s: Math.max(1, estSecRemaining) });
    }
    const mins = Math.floor(estSecRemaining / 60);
    const secs = estSecRemaining % 60;
    return secs > 0 ? t('eta.minSec', { m: mins, s: secs }) : t('eta.min', { m: mins });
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
    // Una lectura fallida no dice nada de los envíos: sin verificar, no "no envía".
    const noneShippable = !result.scanFailed && effectiveWorld > 0 && (!listings || listings.length === 0);

    item.totalWorldListings = effectiveWorld;
    item.unshippableCount = result.unshippableCount || (noneShippable ? effectiveWorld : 0);
    item.unshippableLocations = result.unshippableLocations || [];
    item.hasShippingBlockNotice = !!result.hasShippingBlockNotice;
    item.isBlockedByShipping = !!result.isBlockedByShipping || noneShippable;
    item.forSaleCount = effectiveWorld;
    // Si el escaneo falló, el disco queda "sin verificar" (no "agotado"); un escaneo correcto lo limpia.
    item.scanFailed = !!result.scanFailed;
    // true: faltó leer alguna página de copias (undefined en lo guardado antes de 1.2.0). Lo usa ScanChanges.
    if (result.partial !== undefined) item.scanPartial = result.partial;
    else delete item.scanPartial;

    const stats = result.communityStats;
    if (stats) {
      // wantCount/haveCount aceptan 0; el resto solo se copia si tiene valor.
      if (stats.wantCount !== null && stats.wantCount !== undefined) item.wantCount = stats.wantCount;
      if (stats.haveCount !== null && stats.haveCount !== undefined) item.haveCount = stats.haveCount;
      COMMUNITY_TRUTHY_FIELDS.forEach(k => { if (stats[k]) item[k] = stats[k]; });
    }
    return item;
  }

  const SCAN_RESULT_FIELDS = ['totalWorldListings', 'unshippableCount', 'unshippableLocations', 'hasShippingBlockNotice',
    'isBlockedByShipping', 'forSaleCount', 'scanFailed', 'scanPartial', 'lowPrice', 'highPrice', 'ratingValue'];

  /** El disco sin lo que le dejó un análisis (ver applyScanResult): queda "sin verificar". No toca lo que viene de la lista. */
  function withoutScanResult(item) {
    if (!item) return item;
    const clean = Object.assign({}, item);
    SCAN_RESULT_FIELDS.forEach(k => { delete clean[k]; });
    return clean;
  }

  /**
   * Ofertas después de volver a leer un disco: las nuevas en lugar de las que tenía. null si hay que dejar las que había:
   * no se pudo leer, o faltó una página y ya había ofertas (lo leído a medias no reemplaza a una lista completa).
   */
  function listingsAfterRescan(allListings, releaseId, result) {
    const own = (l) => String(l.releaseId) === String(releaseId);
    if (result.scanFailed || (result.pageFailed && allListings.some(own))) return null;
    return allListings.filter(l => !own(l)).concat(result.listings);
  }

  // Copias en venta de un disco: Discogs muestra hasta 250 por página (limit=250) y pagina con page=N.
  const RELEASE_PAGE_SIZE = 250;
  // Tope de páginas por disco (2000 copias), para no hacer decenas de pedidos con un disco masivo.
  const MAX_RELEASE_PAGES = 8;

  /** URL de la página `page` de copias en venta de un disco. */
  function releasePageUrl(releaseId, page = 1) {
    const base = `https://www.discogs.com/sell/release/${releaseId}?limit=${RELEASE_PAGE_SIZE}`;
    return page > 1 ? `${base}&page=${page}` : base;
  }

  /**
   * Páginas que faltan leer después de la primera (2, 3, …). Solo si la página informó su total
   * exacto y no entra en una; con el aviso "no se envía a tu país" no hay filas que leer.
   */
  function remainingReleasePages(firstResult) {
    if (!firstResult || !firstResult.worldCountExact || firstResult.hasShippingBlockNotice) return [];
    const total = firstResult.totalWorldListings || 0;
    const pages = Math.min(Math.ceil(total / RELEASE_PAGE_SIZE), MAX_RELEASE_PAGES);
    const out = [];
    for (let p = 2; p <= pages; p++) out.push(p);
    return out;
  }

  /**
   * Junta la primera página de un disco con las siguientes: todas las copias (sin repetir una
   * publicación que se corrió de página mientras se leía) y las que no se envían, sumadas.
   * El total, las estadísticas y el aviso de envío salen de la primera página.
   */
  function mergeReleasePages(first, rest) {
    const pages = [first].concat(rest || []);
    const seen = new Set();
    const listings = [];
    pages.forEach(r => (r.listings || []).forEach(l => {
      const id = l && l.listingId ? String(l.listingId) : '';
      if (id) {
        if (seen.has(id)) return;
        seen.add(id);
      }
      listings.push(l);
    }));
    const unshippableLocations = [];
    pages.forEach(r => (r.unshippableLocations || []).forEach(loc => {
      if (!unshippableLocations.includes(loc)) unshippableLocations.push(loc);
    }));
    const unshippableSum = pages.reduce((sum, r) => sum + (r.unshippableCount || 0), 0);
    return Object.assign({}, first, {
      listings,
      unshippableCount: Math.min(unshippableSum, first.totalWorldListings || unshippableSum),
      unshippableLocations,
      isBlockedByShipping: listings.length > 0 ? false : !!first.isBlockedByShipping
    });
  }

  const ScanPlan = {
    DEFAULT_BATCH_SIZE, COOLDOWN_ITEMS, RELEASE_PAGE_SIZE, MAX_RELEASE_PAGES,
    nextBatchSize, estimateRemainingText, effectiveWorldCount, applyScanResult, withoutScanResult, listingsAfterRescan,
    releasePageUrl, remainingReleasePages, mergeReleasePages
  };

  if (typeof global !== 'undefined') global.ScanPlan = ScanPlan;
  if (typeof module !== 'undefined' && module.exports) module.exports = ScanPlan;
})(typeof window !== 'undefined' ? window : globalThis);
