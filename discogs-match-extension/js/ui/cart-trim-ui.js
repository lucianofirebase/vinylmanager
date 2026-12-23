/**
 * "Tu carrito se pasa de tu presupuesto" (js/ui/cart-trim-ui.js): arriba de las opciones del presupuesto, propone qué
 * discos sacar del carrito de Discogs para no pasarse y los saca al tocar el botón. Se pueden elegir otros.
 * Usa los pedidos reales del carrito (CartExact.orders); si no se leyó entero, no se muestra: el total no sería cierto.
 * El cálculo está en js/domain/cart-trim.js. Estilos: budget.css.
 */
const cartTrim = { key: '', discarded: new Set(), removed: null, budgetUSD: 0, open: false, progress: '' };

const cartTrimWant = (item) => (state.wants || []).find(w => String(w.id) === String(item.releaseId));

const CART_TRIM_MATH = {
  rateOf: (code) => CurrencyService.getCurrencyRate(code),
  // Con menos discos el envío no puede ser mayor que el que cobra hoy el carrito, salvo que hoy sea gratis.
  shippingOf: (order, items) => {
    const known = (state.groupedSellers || []).find(s => s.name.toLowerCase() === order.seller.toLowerCase());
    if (!known && order.shipping >= 0.005) return order.shipping;
    const seller = { ...(known || { name: order.seller }), currency: order.currency };
    const estimate = calculateSellerShipping(seller, items.map(it => ({ listingId: it.listingId, releaseId: it.releaseId, priceVal: it.price, currency: order.currency })));
    return order.shipping >= 0.005 ? Math.min(estimate, order.shipping) : estimate;
  },
  // Los favoritos y los que no están en tu lista (los pusiste a mano) se proponen solo si no alcanza con otros.
  keep: (item) => { const want = cartTrimWant(item); return !want || Boolean(want.isPriority); }
};

function cartTrimOrders() {
  const orders = CartExact.orders;
  const read = new Set(orders.flatMap(o => o.items.map(it => String(it.listingId))));
  const complete = [...DiscogsCart.addedIds()].every(id => read.has(id));
  return complete ? orders : [];
}

function cartTrimRowHTML({ order, item }) {
  const id = escapeHTML(String(item.listingId));
  const want = cartTrimWant(item);
  const title = want ? escapeHTML(want.title) : t('trim.other');
  return `<li><label><input type="checkbox" data-trim-item="${id}"${cartTrim.removed.has(String(item.listingId)) ? ' checked' : ''}${cartTrim.progress ? ' disabled' : ''}>
      <span class="cart-trim__what"><b>${want && want.isPriority ? '★ ' : ''}${title}</b><span>${escapeHTML(order.seller)}${cartTrim.discarded.has(String(item.releaseId)) ? `, ${t('trim.discarded')}` : ''}</span></span>
      <span>${formatPrice(item.price, order.currency)}</span></label></li>`;
}

// '' si no hay carrito leído o si ya entra en el presupuesto.
function cartTrimHTML(budgetUSD, discarded = []) {
  const orders = cartTrimOrders();
  const now = CartTrim.quote(orders, new Set(), CART_TRIM_MATH);
  if (!now.count || now.totalUSD <= budgetUSD + 0.005) { cartTrim.key = ''; return ''; }
  const all = orders.flatMap(order => order.items.map(item => ({ order, item })));
  cartTrim.discarded = new Set(discarded.map(d => d.releaseId));
  const math = { ...CART_TRIM_MATH, drop: (item) => cartTrim.discarded.has(String(item.releaseId)) };
  const key = budgetUSD.toFixed(2) + '|' + [...cartTrim.discarded].join(',') + '|' + all.map(x => x.item.listingId).join(',');
  if (key !== cartTrim.key) Object.assign(cartTrim, { key, open: false, budgetUSD, removed: new Set(CartTrim.suggest(orders, budgetUSD, math)), suggested: null });
  if (!cartTrim.suggested) cartTrim.suggested = new Set(cartTrim.removed);

  const after = CartTrim.quote(orders, cartTrim.removed, CART_TRIM_MATH);
  const approx = after.exact ? '' : '≈ ';
  const left = budgetUSD - after.totalUSD;
  const first = all.filter(x => cartTrim.suggested.has(String(x.item.listingId)));
  const others = all.filter(x => !cartTrim.suggested.has(String(x.item.listingId)));
  const n = cartTrim.removed.size;
  const lost = after.lostFree.map(l => `<p class="cart-trim__warn">${t('trim.lostFree', { seller: escapeHTML(l.seller), amount: '≈ ' + formatPrice(l.shipping, l.currency) })}</p>`).join('');
  return `<section class="cart-trim" aria-label="${escapeHTML(t('cart.panel.eyebrow'))}">
      <h4>${t('trim.title', { over: formatPrice(now.totalUSD - budgetUSD, 'USD') })}</h4>
      <p>${t('trim.now', { n: now.count, total: formatPrice(now.totalUSD, 'USD') })}</p>
      <ul>${first.map(cartTrimRowHTML).join('')}</ul>
      ${others.length ? `<details${cartTrim.open ? ' open' : ''}><summary>${t('trim.others')}</summary><ul>${others.map(cartTrimRowHTML).join('')}</ul></details>` : ''}
      ${n ? `<p class="cart-trim__after">${after.count ? t('trim.after', { n: after.count, total: `<b>${approx}${formatPrice(after.totalUSD, 'USD')}</b>` }) : t('trim.empty')}
        <span${left < -0.005 ? ' class="is-over"' : ''}>${approx}${t(left < -0.005 ? 'buy.over' : 'buy.left', { amount: formatPrice(Math.abs(left), 'USD') })}</span></p>${lost}` : ''}
      <button type="button" class="cart-full" data-trim-go${n && !cartTrim.progress ? '' : ' disabled'}>${cartTrim.progress || t('trim.go', { n })}</button>
    </section>`;
}

// Se vuelve a leer el carrito: lo que hay de verdad es lo que se informa. Si no se puede leer, vale lo que contestó
// Discogs a cada pedido (stays) y los pedidos guardados ya no sirven. Devuelve los ids que están en el carrito.
async function cartAfterChange(ids, stays) {
  if (!await applyCartFromDiscogs().catch(() => false)) {
    const others = [...DiscogsCart.addedIds()].filter(id => !ids.includes(id));
    DiscogsCart.replaceAdded(others.concat(ids.filter(stays)));
    CartExact.setOrders([], '');
    refreshCartButtons();
  }
  return DiscogsCart.addedIds();
}

// "Deshacer": vuelve a agregar lo que se sacó. Una copia que se vendió en el medio no vuelve, y se avisa.
async function undoTrim(ids) {
  if (cartJobRunning) { showToast(t('cart.busy'), 'info'); return; }
  cartJobRunning = true;
  let result = { status: 'error', added: [] };
  showToast(t('trim.undoing'), 'info', 3000);
  try { result = await DiscogsCart.addListings(ids); } finally { cartJobRunning = false; }
  const inCart = await cartAfterChange(ids, id => result.added.includes(id));
  const missing = ids.filter(id => !inCart.has(id)).length;
  if (result.status === 'login') showToast(t('cart.login'), 'warning', 8000);
  else if (missing) showToast(t('trim.undoFailed', { n: missing }), 'error', 7000);
  else showToast(t('trim.undone', { n: ids.length }), 'success', 4000);
  renderBudgetResults();
}

// ids: ofertas a sacar del carrito de Discogs. También lo usa budget-swap-ui.js (un disco descartado).
async function removeFromCart(ids) {
  if (cartJobRunning) { showToast(t('cart.busy'), 'info'); return; }
  if (!ids.length) return;
  cartJobRunning = true;
  const paint = (text) => { cartTrim.progress = text; renderBudgetResults(); };
  let result = { status: 'error', removed: [], failed: ids };
  try {
    paint(t('trim.progress', { i: 1, n: ids.length }));
    result = await DiscogsCart.removeListings(ids, { onProgress: (i, n) => { if (i < n) paint(t('trim.progress', { i: i + 1, n })); } });
  } finally {
    cartJobRunning = false;
    cartTrim.progress = '';
    cartTrim.key = '';
  }
  const inCart = await cartAfterChange(ids, id => !result.removed.includes(id));
  const gone = ids.filter(id => !inCart.has(id));
  if (result.status === 'login') showToast(t('cart.login'), 'warning', 8000);
  else if (gone.length < ids.length) showToast(t('trim.failed', { n: ids.length - gone.length }), 'error', 7000);
  else showToast(t('trim.done', { n: gone.length }), 'success', 10000, { label: t('trim.undo'), run: () => undoTrim(gone) });
  renderBudgetResults();
}

document.addEventListener('change', (e) => {
  const box = e.target.closest('[data-trim-item]');
  if (!box) return;
  const id = box.dataset.trimItem;
  if (box.checked) cartTrim.removed.add(id); else cartTrim.removed.delete(id);
  cartTrim.open = Boolean(document.querySelector('.cart-trim details')?.open);
  renderBudgetResults();
  document.querySelector(`[data-trim-item="${CSS.escape(id)}"]`)?.focus();
});

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-trim-go]')) removeFromCart([...cartTrim.removed]);
});
