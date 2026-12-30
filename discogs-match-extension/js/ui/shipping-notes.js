/**
 * Vinyl Stock Manager • Notas de envío (js/ui/shipping-notes.js)
 * Discogs publica el envío de un disco (en la oferta) pero no cuánto cobra cada tienda por varios juntos: ese
 * número solo existe en el carrito (js/infrastructure/cart-exact.js). Estas notas dicen, al lado de cada envío,
 * si es exacto o estimado, y muestran el pedido real del carrito de esa tienda cuando no coincide.
 *
 * isShippingExact(seller, listings) → true si el envío de esas ofertas es un dato de Discogs: un pedido del
 *                                     carrito con esas ofertas, o un solo disco cuando el envío que se muestra es el
 *                                     publicado (con la tabla de la tienda cargada se muestra el de la tabla, estimado).
 * isShippingEstimated(seller, listings, shipping) → true si ese envío es estimado (0 es gratis: no se estima). Sin
 *                                     shipping, el que cobra la tienda por esas ofertas.
 * costText(amount, currency, estimated) → un monto que incluye envío: "≈ $72" si es estimado, "$71.85" si es exacto.
 * shopWontShip(seller, listings) → true si la tienda no envía al país elegido.
 * shippingNoteHTML(seller, listings, { estimateOnly }) → "✓ exacto, de tu carrito" / "estimado" / ''.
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
  const published = list.length === 1 ? knownListingShipping(list[0]) : null;
  return published !== null && Math.abs(calculateSellerShipping(seller, list) - published) < 0.005;
}

function isShippingEstimated(seller, listings, shipping = listings.length ? calculateSellerShipping(seller, listings) : 0) {
  return shipping >= 0.005 && !isShippingExact(seller, listings);
}

function costText(amount, currency, estimated) {
  return estimated ? CurrencyService.formatEstimate(amount, currency) : formatPrice(amount, currency);
}

// La tienda no envía al país elegido, así que no hay un total con envío que mostrar; salvo que Discogs ya haya
// calculado en el carrito el pedido de esas ofertas.
function shopWontShip(seller, listings) {
  const country = resolveBuyerCountry();
  return !CartExact.orderFor(seller.name, listings) && shippingPolicyState(resolveSellerShippingPolicy(seller, country), country) === 'no_ships';
}

function shippingNoteHTML(seller, listings, opts = {}) {
  const list = listings || [];
  const order = seller && list.length && !opts.estimateOnly ? CartExact.orderFor(seller.name, list) : null;
  if (order) {
    const tip = t('ship.exactTip', { method: order.method }) + (order.tax > 0 ? ' ' + t('ship.exactTax', { tax: formatPrice(order.tax, order.currency) }) : '');
    return `<span class="ship-note is-exact" data-tooltip="${escapeHTML(tip)}" data-tooltip-pos="top">✓ ${escapeHTML(t('ship.exact'))}</span>`;
  }
  if (!list.length || (!opts.estimateOnly && !isShippingEstimated(seller, list))) return '';
  return `<span class="ship-note is-est" data-tooltip="${escapeHTML(t('ship.estimateTip'))}" data-tooltip-pos="top">${escapeHTML(t('ship.estimate'))}</span>`;
}

function cartOrderLineHTML(seller, listings) {
  const order = seller && CartExact.cartOrderOf(seller.name);
  if (!order || CartExact.orderFor(seller.name, listings || []) || CartExact.pickedUpAbroad(order, seller)) return '';
  const tip = t('ship.inCartTip', { method: order.method });
  // Lo que ya está en el carrito también puede estar cerca del envío gratis.
  const items = order.items.map(it => ({ priceVal: Number(it.price) || 0 }));
  const gapUSD = order.shipping >= 0.005 ? FilterEngine.freeShippingGapUSD({ ...seller, currency: order.currency || seller.currency }, CURRENCY_MAP, items) : 0;
  const gap = gapUSD > 0 && gapUSD < Infinity ? ' ' + t('ship.inCartGap', { gap: formatPrice(gapUSD, 'USD') }) : '';
  return `<span class="ship-cart" data-tooltip="${escapeHTML(tip)}" data-tooltip-pos="top">${escapeHTML(t('ship.inCart', { n: order.items.length, amount: formatPrice(order.shipping, order.currency) }) + gap)}</span>`;
}

// La cuenta entera (desde cuánto es gratis, cuánto llevás en discos y cuánto falta), porque el total de la compra
// incluye el envío y no se puede comparar con ese monto. taken: discos de toda la compra; con él, dice además con qué
// discos de tu lista se llega y cuánto cambia el total. Se resalta si llegar cuesta menos que el envío que se paga.
function freeShippingGapHTML(seller, listings, taken = null) {
  const list = listings || [];
  const shipping = list.length ? calculateSellerShipping(seller, list) : 0;
  const gapUSD = shipping >= 0.005 ? FilterEngine.freeShippingGapUSD(seller, CURRENCY_MAP, list) : 0;
  if (!(gapUSD > 0 && gapUSD < Infinity)) return '';
  const rate = CurrencyService.getCurrencyRate(seller.currency);
  const estimated = !isShippingExact(seller, list);
  const sum = (ls) => ls.reduce((s, l) => s + (Number(l.priceVal) || 0), 0);
  const subtotal = sum(list);
  const from = seller.freeShippingThreshold;
  const base = t('ship.gap', { from: formatPrice(from.amount, from.currency || seller.currency), have: formatPrice(subtotal, seller.currency), gap: `<b>${formatPrice(gapUSD, 'USD')}</b>` });

  const fill = taken ? FreeShippingFill.pick(seller.listings, taken, gapUSD / rate) : null;
  let worth = gapUSD < shipping * rate;
  let how = worth ? t('ship.gapWorth', { shipping: costText(shipping, seller.currency, estimated) }) : '';
  if (fill && calculateSellerShipping(seller, [...list, ...fill]) < 0.005) {
    const extra = sum(fill) - shipping; // lo que cambia el total: los discos nuevos menos el envío que ya no se paga
    const names = fill.map(l => `<b>${escapeHTML((state.wants || []).find(w => String(w.id) === String(l.releaseId))?.title || l.title || '')}</b>`);
    worth = extra <= 0;
    how = t('ship.gapFill', { names: new Intl.ListFormat(I18n.lang).format(names), n: list.length + fill.length, total: formatPrice(subtotal + sum(fill), seller.currency),
      extra: costText(Math.abs(extra), seller.currency, estimated), dir: t(worth ? 'ship.gapLess' : 'ship.gapMore') });
  }
  return `<p class="ship-gap${worth ? ' is-worth' : ''}">${base}${how ? ' ' + how : ''} <a href="https://www.discogs.com/seller/${encodeURIComponent(seller.name)}/profile" target="_blank" rel="noreferrer">${t('ship.gapSee')}</a></p>`;
}
