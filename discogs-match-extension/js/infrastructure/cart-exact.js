/**
 * Vinyl Stock Manager • Envío exacto del carrito (js/infrastructure/cart-exact.js)
 * Guarda los pedidos que Discogs calculó en el carrito (CartOrders.parseCartOrders, leídos por
 * DiscogsCart.readCart) y responde, para una tienda y un grupo de ofertas, el envío EXACTO del método elegido
 * en el carrito, solo cuando ese grupo es exactamente el pedido del carrito (mismas ofertas). Si no, null: el
 * envío de varios discos es un estimado (Discogs no publica las tarifas por peso).
 * facade.js lo usa en calculateSellerShipping, así todo lo que muestra envío usa el exacto cuando lo hay.
 *
 * Es exacto solo si: son exactamente las ofertas del pedido, cada una con el mismo precio que en el carrito
 * (misma moneda), y el país que analiza la app es el de la cuenta de Discogs (el carrito se calcula para la
 * dirección de la cuenta). Si no se sabe el país de la cuenta, no es exacto. Tampoco si el método elegido es pasar a
 * buscar el pedido y la tienda está en otro país: ese €0 no es un envío.
 *
 * configure({ buyerCountry, pickupNames })  funciones que pone facade.js: el país que usa la app, y cómo llama una tienda
 *                                   al retiro en persona en su política (ShippingTable.forBuyer)
 * setOrders(orders, country)        guarda (memoria + localStorage, MAX_AGE_MS) y avisa 'vsm:cart-orders'
 * cartOrderOf(sellerName)           → el pedido de esa tienda en el carrito (cualquier disco), o null
 * orderFor(sellerName, listings)    → pedido del carrito con exactamente esas ofertas, o null
 * shippingFor(seller, listings)     → envío exacto en la moneda de la tienda, o null
 * floorFor(seller, listings)        → envío MÍNIMO seguro, o null: si esas ofertas incluyen todas las del pedido
 *                                     del carrito (y alguna más), el envío no puede ser menor que el método más
 *                                     barato de ese pedido. No se usa si la tienda tiene envío gratis desde un
 *                                     monto (con más discos puede pasar a 0) ni si las monedas difieren.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'vsm_cart_orders';
  const MAX_AGE_MS = 6 * 3600 * 1000; // el carrito puede cambiar en Discogs; se vuelve a leer al volver a la app
  let orders = null;
  let cartCountry = '';
  let buyerCountry = () => '';
  let pickupNames = () => [];

  const storage = () => (typeof global.localStorage !== 'undefined' ? global.localStorage : null);

  function load() {
    if (orders) return orders;
    try {
      const saved = JSON.parse((storage() && storage().getItem(STORAGE_KEY)) || 'null');
      const fresh = saved && Date.now() - saved.at < MAX_AGE_MS && Array.isArray(saved.orders);
      orders = fresh ? saved.orders : [];
      cartCountry = fresh ? String(saved.country || '') : '';
    } catch (e) { orders = []; cartCountry = ''; }
    return orders;
  }

  function configure(opts = {}) {
    if (typeof opts.buyerCountry === 'function') buyerCountry = opts.buyerCountry;
    if (typeof opts.pickupNames === 'function') pickupNames = opts.pickupNames;
  }

  function setOrders(list, country) {
    orders = Array.isArray(list) ? list : [];
    cartCountry = String(country || '');
    try { if (storage()) storage().setItem(STORAGE_KEY, JSON.stringify({ at: Date.now(), orders, country: cartCountry })); } catch (e) {}
    if (typeof global.dispatchEvent === 'function' && typeof global.CustomEvent === 'function') {
      global.dispatchEvent(new global.CustomEvent('vsm:cart-orders'));
    }
  }

  // El carrito se calcula para el país de la cuenta: solo sirve si la app analiza ese mismo país.
  const sameCountry = () => {
    const here = String(buyerCountry() || '').trim().toLowerCase();
    return Boolean(cartCountry && here && cartCountry.trim().toLowerCase() === here);
  };

  function cartOrderOf(sellerName) {
    const name = String(sellerName || '').toLowerCase();
    if (!name || !sameCountry()) return null;
    return load().find(o => o.seller.toLowerCase() === name) || null;
  }

  function orderFor(sellerName, listings) {
    const ids = (listings || []).map(l => global.DiscogsCart.listingIdOf(l));
    if (!ids.length || ids.some(id => !id)) return null;
    const order = global.CartOrders.orderFor(load(), sellerName, ids);
    if (!order || !sameCountry()) return null;
    // Mismo precio que en el carrito: si la tienda lo cambió, el total de la app ya no sería el del carrito.
    const priceOf = new Map(order.items.map(it => [String(it.listingId), it.price]));
    const samePrices = listings.every(l => {
      if (l.currency && order.currency && l.currency !== order.currency) return false;
      return Math.abs((Number(l.priceVal) || 0) - priceOf.get(global.DiscogsCart.listingIdOf(l))) < 0.005;
    });
    return samePrices && !pickedUpAbroad(order, listings[0]) ? order : null;
  }

  // shop: la tienda o una de sus ofertas (shipsFrom).
  const pickedUpAbroad = (order, shop, method = order.method, amount = order.shipping) => !(amount > 0) &&
    !global.ShippingEngine.isDomesticSeller(shop && shop.shipsFrom, buyerCountry()) &&
    (global.ShippingTable.isPickup(method) || pickupNames(order.seller).includes(method));

  // En la moneda de la tienda. El carrito y la tienda usan la misma moneda (la de la oferta); si no, se convierte.
  function inSellerCurrency(order, seller) {
    const from = order.currency || seller.currency;
    if (!seller.currency || from === seller.currency) return order.shipping;
    const rate = (code) => global.CurrencyService.getCurrencyRate(code);
    return order.shipping * rate(from) / rate(seller.currency);
  }

  function shippingFor(seller, listings) {
    const order = seller && orderFor(seller.name, listings);
    return order ? inSellerCurrency(order, seller) : null;
  }

  function floorFor(seller, listings) {
    const order = seller && cartOrderOf(seller.name);
    if (!order) return null;
    const ids = new Set((listings || []).map(l => global.DiscogsCart.listingIdOf(l)).filter(Boolean));
    if (ids.size <= order.items.length || !order.items.every(it => ids.has(String(it.listingId)))) return null;
    const threshold = seller.freeShippingThreshold;
    if (seller.hasFreeShippingUnlocked || (threshold && Number(threshold.amount) > 0)) return null;
    if ((listings || []).some(l => l.currency && order.currency && l.currency !== order.currency)) return null;
    const amounts = (order.methods || []).filter(m => !pickedUpAbroad(order, seller, m.label, m.amount)).map(m => m.amount).filter(a => Number.isFinite(a));
    if (!amounts.length) return null;
    return inSellerCurrency({ ...order, shipping: Math.min(...amounts) }, seller);
  }

  const CartExact = { STORAGE_KEY, configure, setOrders, cartOrderOf, orderFor, pickedUpAbroad, shippingFor, floorFor, get orders() { return load(); } };
  global.CartExact = CartExact;
  if (typeof module !== 'undefined' && module.exports) module.exports = CartExact;
})(typeof window !== 'undefined' ? window : globalThis);
