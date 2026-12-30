/**
 * Ajustar el carrito a un presupuesto (js/domain/cart-trim.js). Lógica pura.
 * Los pedidos son los que Discogs calculó en el carrito (CartOrders): lo que hoy cuesta es exacto. Al sacar discos, el
 * envío de esa tienda cambia (puede hasta subir, si se pierde el envío gratis) y pasa a ser un estimado (si no es gratis).
 *
 * quote(orders, removed, { rateOf, shippingOf }) → { totalUSD, count, exact, lostFree: [{ seller, currency, shipping }] }
 *   removed: Set de ids de oferta. shippingOf(order, items) → envío en la moneda del pedido, para lo que queda.
 * suggest(orders, budgetUSD, { rateOf, shippingOf, keep }) → ids de oferta a sacar para no pasarse ([] si ya entra).
 *   Saca la menor cantidad posible y lo más justo que alcance; keep(item) = true: solo si no queda otra.
 *   drop(item) = true: si hay que sacar algo, esos salen primero y todos (los que ya se descartaron).
 */
(function (global) {
  'use strict';

  const EPS = 1e-6;
  const idOf = (item) => String(item.listingId);

  function quoteOrder(order, items, shippingOf) {
    if (!items.length) return 0;
    if (items.length === order.items.length) return order.total;
    const subtotal = items.reduce((s, it) => s + it.price, 0);
    const tax = order.subtotal > 0 ? (order.tax || 0) * subtotal / order.subtotal : 0;
    return subtotal + shippingOf(order, items) + tax;
  }

  function quote(orders, removed, { rateOf, shippingOf }) {
    const out = { totalUSD: 0, count: 0, exact: true, lostFree: [] };
    (orders || []).forEach(order => {
      const items = order.items.filter(it => !removed.has(idOf(it)));
      out.totalUSD += quoteOrder(order, items, shippingOf) * rateOf(order.currency);
      out.count += items.length;
      if (!items.length || items.length === order.items.length) return;
      const shipping = shippingOf(order, items);
      if (shipping >= 0.005 || order.tax > 0) out.exact = false; // envío gratis y sin impuestos: solo cambian los precios
      if (order.shipping < 0.005 && shipping >= 0.005) out.lostFree.push({ seller: order.seller, currency: order.currency, shipping });
    });
    return out;
  }

  function suggest(orders, budgetUSD, opts) {
    const keep = opts.keep || (() => false);
    const total = (removed) => quote(orders, removed, opts).totalUSD;
    const fits = (removed) => total(removed) <= budgetUSD + EPS;
    const all = (orders || []).flatMap(o => o.items);
    const dropped = new Set(opts.drop && !fits(new Set()) ? all.filter(opts.drop).map(idOf) : []);
    const removed = new Set(dropped);
    let left = all.filter(it => !dropped.has(idOf(it)));
    while (left.length && !fits(removed)) {
      const tries = left.map(it => ({ it, kept: keep(it) ? 1 : 0, total: total(new Set([...removed, idOf(it)])) }));
      const enough = tries.filter(x => x.total <= budgetUSD + EPS);
      // Si con uno alcanza: el que deja el total más cerca del presupuesto. Si no, el que más lo baja.
      const pick = enough.length
        ? enough.sort((a, b) => a.kept - b.kept || b.total - a.total)[0]
        : tries.sort((a, b) => a.kept - b.kept || a.total - b.total)[0];
      removed.add(idOf(pick.it));
      left = left.filter(it => it !== pick.it);
    }
    // Lo último que se sacó puede haber hecho innecesario algo anterior: se devuelve lo que igual entra.
    [...removed].filter(id => !dropped.has(id)).forEach(id => {
      const without = new Set([...removed].filter(x => x !== id));
      if (fits(without)) removed.delete(id);
    });
    return [...removed];
  }

  const CartTrim = { quote, suggest };
  global.CartTrim = CartTrim;
  if (typeof module !== 'undefined' && module.exports) module.exports = CartTrim;
})(typeof window !== 'undefined' ? window : globalThis);
