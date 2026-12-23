/**
 * Con qué discos se llega al envío gratis (js/domain/free-shipping-fill.js). Lógica pura.
 * FreeShippingFill.pick(listings, excludeReleases, gap) → las ofertas que suman al menos `gap` gastando lo menos
 * posible (hasta MAX_RECORDS discos, la copia más barata de cada uno), o null si no se llega.
 *   gap y priceVal: en la moneda de la tienda. excludeReleases: discos que ya están en la compra.
 */
(function (global) {
  'use strict';

  const MAX_RECORDS = 3;
  const POOL = 40; // para combinar de a varios alcanzan los más baratos; de a uno se miran todos

  function pick(listings, excludeReleases, gap) {
    const taken = new Set([...excludeReleases].map(String));
    const cheapest = new Map();
    (listings || []).forEach(l => {
      const key = String(l.releaseId);
      if (!(l.priceVal > 0) || taken.has(key)) return;
      if (!cheapest.has(key) || l.priceVal < cheapest.get(key).priceVal) cheapest.set(key, l);
    });
    const items = [...cheapest.values()].sort((a, b) => a.priceVal - b.priceVal);
    let best = null;
    const consider = (chosen, sum) => {
      // 1e-6: que un redondeo de la conversión no deje afuera al que llega justo.
      if (sum >= gap - 1e-6 && (!best || sum < best.sum - 1e-9 || (sum < best.sum + 1e-9 && chosen.length < best.chosen.length))) best = { chosen, sum };
    };
    items.forEach(l => consider([l], l.priceVal));
    const pool = items.slice(0, POOL);
    const extend = (chosen, sum, from) => {
      for (let i = from; i < pool.length; i++) {
        const next = [...chosen, pool[i]];
        const total = sum + pool[i].priceVal;
        if (next.length > 1) consider(next, total);
        if (total < gap && next.length < MAX_RECORDS) extend(next, total, i + 1);
      }
    };
    extend([], 0, 0);
    return best && best.chosen;
  }

  const FreeShippingFill = { MAX_RECORDS, pick };
  global.FreeShippingFill = FreeShippingFill;
  if (typeof module !== 'undefined' && module.exports) module.exports = FreeShippingFill;
})(typeof window !== 'undefined' ? window : globalThis);
