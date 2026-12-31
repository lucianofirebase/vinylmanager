/**
 * Vinyl Stock Manager • Botón ⚠ del envío estimado (js/ui/shipping-check.js)
 * Consulta en Discogs la política de envío de esa tienda para tu país y dice lo que encontró. Si no se pudo leer, lo dice:
 * no es lo mismo que una tienda que no envía o que no informa cuánto cobra.
 * El clic lo recibe js/ui/shipping-policy-renderer.js, que también dibuja el resultado en la tarjeta.
 */

// Qué decir según la política leída: { key, type, price }.
function shippingCheckMessage(policy, country) {
  const shipState = shippingPolicyState(policy, country);
  if (shipState === 'no_ships') return { key: 'rate.notShips', type: 'warning' };
  if (policy.pickupOnly) return { key: 'rate.pickupOnly', type: 'warning' };
  if (shipState !== 'ships') return { key: policy.httpStatus === 401 ? 'rate.needAccount' : 'rate.failed', type: 'warning' };
  const priced = (policy.methods || []).filter(m => m && Number.isFinite(m.price) && m.price >= 0);
  if (!priced.length) return { key: 'rate.shipsNoCost', type: 'info' };
  // El más barato que vale para cualquier pedido. Si no hay, si hay otro más barato pero solo para algunos pedidos, o
  // si es gratis solo hasta cierto peso, no hay un "desde" cierto para decir.
  const cheapest = cheapestShippingMethod(policy);
  const freeForSome = cheapest && cheapest.price === 0 && (cheapest.ranges || []).some(r => r.price !== 0);
  if (!cheapest || freeForSome || priced.some(m => m.price < cheapest.price)) return { key: 'rate.shipsDepends', type: 'success' };
  if (cheapest.price === 0) return { key: 'rate.shipsFree', type: 'success' };
  return { key: 'rate.shipsFrom', type: 'success', price: formatPrice(cheapest.price, cheapest.currency || policy.currency) };
}

async function checkManualSellerShipping(sellerName, sellerId = null) {
  const name = String(sellerName || '').trim().toLowerCase();
  const find = () => (state.groupedSellers || []).find(s => s && s.name && s.name.toLowerCase() === name);
  const country = resolveBuyerCountry();
  let seller = find();
  if (!seller || !country) return;
  if (country === 'Other') return showToast(t('ship.pickCountry'), 'warning', 7500);
  showToast(t('rate.checking', { seller: seller.name }), 'info', 2500);

  const service = getShippingPolicyService();
  if (DiscogsOAuth.isConnected()) service.resetAuthorization(); // un clic es un solo pedido
  const id = sellerId || await ensureSellerId(seller);
  let policy = id ? await service.getSellerShippingPolicy(id, country, { fresh: true }) : { sellerId: null, country, status: 'error', error: t('ship.noSellerId') };
  if (resolveBuyerCountry() !== country) return; // cambiaste de país: esta respuesta ya no va
  seller = find(); // las tiendas pudieron volver a armarse mientras tanto
  if (!seller) return;

  policy = buyerShippingPolicy(policy, seller, country);
  seller.shippingPolicy = policy;
  if (policy.status === 'error' || state.isScanning || state.resultsOnHold) {
    updateSellerShippingBadgeInDOM(seller.name, policy, country);
  } else {
    groupListingsBySeller();
    renderResults();
    seller = find() || seller;
  }
  const { key, type, price } = shippingCheckMessage(policy, country);
  // El mismo cálculo que muestra la tarjeta (seller-card-renderer.js); si es el exacto del carrito, no hay nada que aclarar.
  const list = FilterEngine.buyable(seller);
  const shipping = calculateSellerShipping(seller, list);
  const estimate = isShippingEstimated(seller, list, shipping) ? ' ' + t('rate.estimate', { estimate: costText(shipping, seller.currency, true) }) : '';
  showToast(t(key, { seller: seller.name, country: shippingCountryLabel(country), price, estimate }), type, 7500);
}
window.checkManualSellerShipping = checkManualSellerShipping;
