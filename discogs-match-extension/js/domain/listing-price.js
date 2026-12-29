/**
 * Vinyl Stock Manager • Listing Price (js/domain/listing-price.js)
 * Precio utilizable (leído y en una moneda reconocida): el único criterio para decidir si una oferta se muestra en una tienda y entra en las cuentas.
 * Sin precio o sin moneda (null) la oferta sigue en state.allListings: se sabe que el disco está a la venta, pero no a cuánto.
 * Lo aplica groupListingsBySeller (parser.js), de donde salen tiendas, presupuesto, compra y carrito, y quienes leen
 * state.allListings directo: estadísticas, detalle del disco, "Qué cambió" y la exportación.
 */
(function(global) {
  'use strict';

  function isUsable(listing) {
    const price = Number(listing && listing.priceVal);
    return Number.isFinite(price) && price > 0 && Boolean(listing.currency);
  }

  const ListingPrice = { isUsable };
  global.ListingPrice = ListingPrice;
  if (typeof module !== 'undefined' && module.exports) module.exports = ListingPrice;
})(typeof window !== 'undefined' ? window : globalThis);
