/**
 * Vinyl Stock Manager • Notas de envío (js/ui/shipping-notes.js)
 * Discogs publica el envío de un disco (en la oferta) pero no cuánto cobra cada tienda por varios juntos: ese
 * número solo existe en el carrito (js/infrastructure/cart-exact.js). Estas notas dicen, al lado de cada envío,
 * si es exacto o estimado, y muestran el pedido real del carrito de esa tienda cuando no coincide.
 *
 * isShippingExact(seller, listings) → true si el envío de esas ofertas es un dato de Discogs: un pedido del
 *                                     carrito con esas ofertas, o un solo disco con su envío publicado.
 * shippingNoteHTML(seller, listings, { estimateOnly }) → "✓ exacto, de tu carrito" / "≈ estimado" / ''.
 *                                     estimateOnly: la cifra mezcla otros envíos no exactos (el ahorro).
 * cartOrderLineHTML(seller, listings) → "En tu carrito: N discos de esta tienda, envío X" si el carrito tiene
 *                                     un pedido de esa tienda que no es exactamente esas ofertas; si no, ''.
 * freeShippingGapHTML(seller, listings) → cuánto falta en discos para el envío gratis de la tienda; '' si no ofrece
 *                                     (o no se sabe), si ya se llegó o si el envío ya es 0.
 */

function isShippingExact(seller, listings) {
  const list = listings || [];
  if (!seller || !list.length) return false;
  if (CartExact.orderFor(seller.name, list)) return true;
  return list.length === 1 && knownListingShipping(list[0]) !== null;
}

function shippingNoteHTML(seller, listings, opts = {}) {
  const list = listings || [];
  const order = seller && list.length && !opts.estimateOnly ? CartExact.orderFor(seller.name, list) : null;
  if (order) {
    const tip = t('ship.exactTip', { method: order.method }) + (order.tax > 0 ? ' ' + t('ship.exactTax', { tax: formatPrice(order.tax, order.currency) }) : '');
    return `<span class="ship-note is-exact" data-tooltip="${escapeHTML(tip)}" data-tooltip-pos="top">✓ ${escapeHTML(t('ship.exact'))}</span>`;
  }
  const single = list.length === 1 && Number(list[0].shippingVal) > 0 && !opts.estimateOnly;
  if (single || !list.length) return '';
  return `<span class="ship-note is-est" data-tooltip="${escapeHTML(t('ship.estimateTip'))}" data-tooltip-pos="top">≈ ${escapeHTML(t('ship.estimate'))}</span>`;
}

function cartOrderLineHTML(seller, listings) {
  const order = seller && CartExact.cartOrderOf(seller.name);
  if (!order || CartExact.orderFor(seller.name, listings || [])) return '';
  const tip = t('ship.inCartTip', { method: order.method });
  // Lo que ya está en el carrito también puede estar cerca del envío gratis.
  const items = order.items.map(it => ({ priceVal: Number(it.price) || 0 }));
  const gapUSD = order.shipping >= 0.005 ? FilterEngine.freeShippingGapUSD({ ...seller, currency: order.currency || seller.currency }, CURRENCY_MAP, items) : 0;
  const gap = gapUSD > 0 && gapUSD < Infinity ? ' ' + t('ship.inCartGap', { gap: formatPrice(gapUSD, 'USD') }) : '';
  return `<span class="ship-cart" data-tooltip="${escapeHTML(tip)}" data-tooltip-pos="top">${escapeHTML(t('ship.inCart', { n: order.items.length, amount: formatPrice(order.shipping, order.currency) }) + gap)}</span>`;
}

// Si lo que falta es menos que el envío que se paga, conviene sumar un disco más: se dice y se resalta.
function freeShippingGapHTML(seller, listings) {
  const list = listings || [];
  const shipping = list.length ? calculateSellerShipping(seller, list) : 0;
  const gapUSD = shipping >= 0.005 ? FilterEngine.freeShippingGapUSD(seller, CURRENCY_MAP, list) : 0;
  if (!(gapUSD > 0 && gapUSD < Infinity)) return '';
  const worth = gapUSD < shipping * CurrencyService.getCurrencyRate(seller.currency);
  const text = t(worth ? 'ship.gapWorth' : 'ship.gap', {
    gap: `<b>${formatPrice(gapUSD, 'USD')}</b>`, shipping: (isShippingExact(seller, list) ? '' : '≈ ') + formatPrice(shipping, seller.currency) });
  return `<p class="ship-gap${worth ? ' is-worth' : ''}">${text} <a href="https://www.discogs.com/seller/${encodeURIComponent(seller.name)}/profile" target="_blank" rel="noreferrer">${t('ship.gapSee')}</a></p>`;
}
