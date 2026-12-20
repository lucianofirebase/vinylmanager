/**
 * Vinyl Stock Manager • Pedidos del carrito de Discogs (js/domain/cart-orders.js)
 * Lee de la página del carrito (/sell/cart/) lo que Discogs calcula para cada tienda: qué ofertas hay, el
 * precio de cada una, y el envío EXACTO de cada método de envío para ese pedido. Es la única fuente exacta
 * del envío de varios discos: Discogs no publica las tarifas por peso de las tiendas.
 * Estructura verificada en 2026-12-19 con un carrito real (un <form> por tienda):
 *   <a href="/es/seller/<nombre>/profile">                           tienda
 *   <tr class="order_row" data-item-id="<oferta>" data-release-id="<disco>">
 *     <td class="price" data-price-value=4.50> €4,50 <span class="currency_abbr">EUR</span>
 *   <select name="shipping_method"><option value data-amount="30.32" data-delivery-label="3 - 15 business days">
 *     Standard - Registered Slim - €30,32</option>…   (el elegido: atributo selected, o el primero)
 *   <td class="order_summary_value order_tax_amount" data-taxtotal="0">
 * Se usan solo los atributos data-* (números con punto), nunca el texto con formato local.
 *
 * parseCartOrders(html) → [{ seller, currency, items: [{ listingId, releaseId, price }], subtotal,
 *                            methods: [{ id, label, amount, delivery, selected }], shipping, method, tax, total }]
 *   shipping/method: los del método elegido; total = subtotal + shipping + tax (como el resumen de Discogs).
 *   Si el método elegido no trae monto, o no se ve la moneda, esa tienda no se devuelve (no hay exacto).
 * orderFor(orders, sellerName, listingIds) → el pedido de esa tienda si tiene exactamente esas ofertas, o null.
 */
(function (global) {
  'use strict';

  // Discogs no siempre pone comillas (data-price-value=9.40): se aceptan "…", '…' o sin comillas.
  const attr = (tag, name) => {
    const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
    return m ? (m[1] ?? m[2] ?? m[3]) : null;
  };
  const hasAttr = (tag, name) => new RegExp(`\\s${name}(\\s|=|>|/)`, 'i').test(tag);
  const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const round2 = (n) => Math.round(n * 100) / 100;
  const decode = (s) => String(s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();

  function parseOrder(form) {
    const seller = (form.match(/user_thumbnail_with_username[\s\S]{0,200}?href="[^"]*\/seller\/([^/"]+)\/profile"/) ||
      form.match(/href="[^"]*\/seller\/([^/"]+)\/profile"/) || [])[1];
    const select = (form.match(/<select\b[^>]*name="shipping_method"[^>]*>([\s\S]*?)<\/select>/i) || [])[1];
    if (!seller || select == null) return null;

    const rowStarts = [...form.matchAll(/<tr\b[^>]*class="[^"]*\border_row\b[^"]*"[^>]*>/gi)];
    const items = rowStarts.map((m, i) => {
      const end = i + 1 < rowStarts.length ? rowStarts[i + 1].index : form.length;
      const body = form.slice(m.index, end);
      const priceTag = (body.match(/<td\b[^>]*data-price-value=[^>]*>/i) || [])[0] || '';
      return { listingId: attr(m[0], 'data-item-id'), releaseId: attr(m[0], 'data-release-id'), price: num(attr(priceTag, 'data-price-value')) };
    });
    if (!items.length || items.some(it => !it.listingId || it.price == null)) return null;

    const methods = [...select.matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/gi)].map(m => ({
      id: attr(m[0], 'value'),
      label: decode(m[2]).replace(/\s+-\s+[^\d-]*[\d.,]+\s*$/, ''), // "Standard - Registered Slim - €30,32" → sin el precio
      amount: num(attr(m[0], 'data-amount')),
      delivery: attr(m[0], 'data-delivery-label') || '',
      selected: hasAttr(`<option ${m[1]}>`, 'selected')
    }));
    if (!methods.length) return null;
    const chosen = methods.find(o => o.selected) || methods[0];
    methods.forEach(o => { o.selected = o === chosen; });
    // Sin el monto del método que eligió Discogs no hay envío exacto (no se toma otro método en su lugar).
    if (chosen.amount == null) return null;

    const currency = (form.match(/<td\b[^>]*data-price-value[\s\S]*?class="[^"]*\bcurrency_abbr\b[^"]*">\s*([A-Z]{3})\s*</i) || [])[1] || null;
    if (!currency) return null; // sin moneda no se puede comparar con la tienda
    const taxTag = (form.match(/<td\b[^>]*\border_tax_amount\b[^>]*>/i) || [])[0] || '';
    const tax = num(attr(taxTag, 'data-taxtotal')) || 0;
    const subtotal = round2(items.reduce((s, it) => s + it.price, 0));
    return {
      seller: decodeURIComponent(seller), currency, items, subtotal, methods,
      shipping: chosen.amount, method: chosen.label, tax, total: round2(subtotal + chosen.amount + tax)
    };
  }

  function parseCartOrders(html) {
    return [...String(html || '').matchAll(/<form\b[\s\S]*?<\/form>/gi)]
      .map(m => parseOrder(m[0]))
      .filter(Boolean);
  }

  function orderFor(orders, sellerName, listingIds) {
    const want = [...new Set((listingIds || []).filter(Boolean).map(String))].sort();
    if (!want.length) return null;
    const order = (orders || []).find(o => o.seller.toLowerCase() === String(sellerName || '').toLowerCase());
    if (!order) return null;
    const have = order.items.map(it => String(it.listingId)).sort();
    return have.length === want.length && have.every((id, i) => id === want[i]) ? order : null;
  }

  const CartOrders = { parseCartOrders, orderFor };
  global.CartOrders = CartOrders;
  if (typeof module !== 'undefined' && module.exports) module.exports = CartOrders;
})(typeof window !== 'undefined' ? window : globalThis);
