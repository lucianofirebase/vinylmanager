/**
 * El carrito dentro del presupuesto (js/ui/budget-cart.js): lo que ya está en el carrito de Discogs es parte de la
 * compra. Cuenta en el total y no se vuelve a proponer; las opciones suman lo que falta hasta el monto.
 * Usa los pedidos reales (cartTrimOrders): si no se leyeron todos, no se cuenta ninguno y se avisa.
 * Lo descartado con "No lo quiero" no cuenta: la app ya propone sacarlo.
 */

function budgetCartOrders(settings) {
  if (settings.ignoreCart) return [];
  const discarded = new Set(settings.discarded.map(d => d.releaseId));
  return cartTrimOrders().map(order => ({ order, items: order.items.filter(it => !discarded.has(String(it.releaseId))) })).filter(o => o.items.length);
}

// Lo que BudgetPlanner recibe en held: cada pedido con sus ofertas al precio del carrito.
function budgetHeld(orders, sellers) {
  const byId = new Map((state.allListings || []).map(l => [DiscogsCart.listingIdOf(l), l]));
  const named = (list, name) => (list || []).find(s => s.name.toLowerCase() === name.toLowerCase());
  return orders.map(({ order, items }) => {
    const known = named(sellers, order.seller) || named(state.groupedSellers, order.seller);
    return {
      seller: known ? { ...known, listings: [] } : { name: order.seller, currency: order.currency, shipsFrom: '', listings: [] },
      listings: items.map(it => ({ ...(byId.get(String(it.listingId)) || { listingId: String(it.listingId), releaseId: it.releaseId, sellerName: order.seller }), priceVal: it.price, currency: order.currency })),
      taxUSD: order.subtotal > 0 ? (order.tax || 0) * items.reduce((s, it) => s + it.price, 0) / order.subtotal * CurrencyService.getCurrencyRate(order.currency) : 0
    };
  });
}

// El envío de un pedido tal como está en el carrito es el que cobra Discogs; con otros discos, el de siempre.
function budgetShippingOf(orders) {
  const byName = new Map(orders.map(({ order }) => [order.seller.toLowerCase(), order]));
  return (seller, listings) => {
    const order = byName.get(seller.name.toLowerCase());
    const items = order ? listings.map(l => order.items.find(it => String(it.listingId) === DiscogsCart.listingIdOf(l))) : [];
    if (!order || !items.length || items.some(it => !it)) return calculateSellerShipping(seller, listings);
    const shipping = items.length === order.items.length ? order.shipping : CART_TRIM_MATH.shippingOf(order, items);
    return shipping * CurrencyService.getCurrencyRate(order.currency) / CurrencyService.getCurrencyRate(seller.currency);
  };
}

function budgetCartNoteHTML(settings, orders) {
  if (!DiscogsCart.addedIds().size) return '';
  if (!settings.ignoreCart && !cartTrimOrders().length) return `<p class="budget-note">${t('budget.cartUnread')}</p>`;
  if (!settings.ignoreCart && !orders.length) return '';
  const n = orders.reduce((sum, o) => sum + o.items.length, 0);
  return `<p class="budget-note budget-cart">${settings.ignoreCart ? t('budget.cartIgnored') : t('budget.cartCounted', { n })}
      <button type="button" data-budget-cart>${t(settings.ignoreCart ? 'budget.cartCount' : 'budget.cartIgnore')}</button></p>`;
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('[data-budget-cart]')) return;
  saveBudgetSettings({ ignoreCart: !budgetSettings().ignoreCart });
  renderBudgetResults();
  document.querySelector('[data-budget-cart]')?.focus();
});
