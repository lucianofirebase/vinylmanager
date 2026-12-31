/**
 * Vinyl Stock Manager • Tu compra (js/domain/purchase-picks.js)
 * Suma las tiendas que elegiste sin contar dos veces un disco: de la primera se compran todos los suyos y de cada
 * una de las siguientes solo los que faltan. Lógica pura (sin DOM); la interfaz está en js/ui/purchase-panel.js.
 *
 * PurchasePicks.remember(listings) → lo que se guarda de una tienda al elegirla: [{ releaseId, listingId }]
 * PurchasePicks.resolve(picked, seller, shown) → { listings, outside, extra }: esas mismas copias (si una ya no está, la
 *   más barata que quede de ese disco), cuántas no pasan los filtros de ahora (shown) y cuántos discos sumarían.
 *
 * PurchasePicks.build({ sellers, shippingOf, rateOf })
 *   sellers  tiendas elegidas, en el orden en que se eligieron: [{ name, currency, listings }]
 *   shippingOf(seller, listings) → envío en la moneda del vendedor
 *   rateOf(code) → USD por unidad de esa moneda
 * → { lines: [{ seller, listings, subtotalUSD, shippingUSD, totalUSD }], releases: Set, totalUSD }
 *   Una tienda que no aporta discos nuevos queda con listings vacío y total 0 (no se le compra nada).
 */
(function (global) {
  'use strict';

  // La copia más barata de cada disco que todavía no está en la compra.
  function newCopies(seller, taken, rateOf) {
    const best = new Map();
    (seller.listings || []).forEach(l => {
      const id = String(l.releaseId);
      if (taken.has(id)) return;
      const priceUSD = (Number(l.priceVal) || 0) * (rateOf(l.currency || seller.currency) || 1);
      const prev = best.get(id);
      if (!prev || priceUSD < prev.priceUSD) best.set(id, { listing: l, priceUSD });
    });
    return [...best.values()];
  }

  function build({ sellers, shippingOf, rateOf }) {
    const releases = new Set();
    let totalUSD = 0;
    const lines = (sellers || []).map(seller => {
      const copies = newCopies(seller, releases, rateOf);
      const listings = copies.map(c => c.listing);
      listings.forEach(l => releases.add(String(l.releaseId)));
      const subtotalUSD = copies.reduce((s, c) => s + c.priceUSD, 0);
      const shippingUSD = listings.length ? (Number(shippingOf(seller, listings)) || 0) * (rateOf(seller.currency) || 1) : 0;
      totalUSD += subtotalUSD + shippingUSD;
      return { seller, listings, subtotalUSD, shippingUSD, totalUSD: subtotalUSD + shippingUSD };
    });
    return { lines, releases, totalUSD };
  }

  const idOf = l => String(l.listingId || '');
  const remember = (listings) => (listings || []).map(l => ({ releaseId: String(l.releaseId), listingId: idOf(l) }));

  function resolve(picked, seller, shown) {
    const pool = seller.allCopies || seller.listings || [];
    const listings = (picked || []).map(p => {
      const same = pool.filter(l => String(l.releaseId) === p.releaseId);
      return (p.listingId && same.find(l => idOf(l) === p.listingId))
        || same.sort((a, b) => (Number(a.priceVal) || 0) - (Number(b.priceVal) || 0))[0];
    }).filter(Boolean);
    const visible = new Set(shown || []);
    const have = new Set((picked || []).map(p => p.releaseId));
    return { listings, outside: listings.filter(l => !visible.has(l)).length, extra: (shown || []).filter(l => !have.has(String(l.releaseId))).length };
  }

  const PurchasePicks = { build, remember, resolve };
  if (typeof global !== 'undefined') global.PurchasePicks = PurchasePicks;
  if (typeof module !== 'undefined' && module.exports) module.exports = PurchasePicks;
})(typeof window !== 'undefined' ? window : globalThis);
