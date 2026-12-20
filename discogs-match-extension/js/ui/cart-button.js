/**
 * Vinyl Stock Manager • Botón "Agregar al carrito" (js/ui/cart-button.js)
 * En las opciones de compra (smart-purchase-renderer.js) y en cada vendedor (seller-card-renderer.js).
 * El botón lleva los discos del vendedor. Al tocarlo: si alguno no tiene id de oferta (leído antes de que se
 * reconocieran los enlaces "/es/sell/item/…"), primero lo vuelve a leer (rescanReleases); después agrega la copia
 * más barata de cada disco (DiscogsCart.pickListings) con la sesión de discogs.com. El progreso se ve en un panel
 * flotante (cart-progress-panel.js) que no bloquea la app; al terminar ofrece abrir el carrito en Discogs.
 */

// Discos de estas ofertas que ya están en el carrito (alguna oferta de ese disco en la tienda fue agregada).
function cartReleasesState(listings, releases) {
  const added = DiscogsCart.addedIds();
  const inCart = releases.filter(r => (listings || []).some(l => String(l.releaseId) === r && added.has(DiscogsCart.listingIdOf(l))));
  return { inCart, pending: releases.filter(r => !inCart.includes(r)) };
}

// variant: 'full' (botón con texto, opciones de compra) o 'icon' (cuadrado, tarjeta de vendedor).
// Si todos sus discos ya están en el carrito queda deshabilitado ("Ya en el carrito"); si están algunos, agrega
// solo los que faltan. data-cart-all guarda todos, para volver a calcularlo (refreshCartButtons).
function cartButtonHTML(listings, sellerName, variant = 'full') {
  const releases = DiscogsCart.releasesOf(listings);
  if (releases.length === 0) return '';
  syncCartOnce();
  const { inCart, pending } = cartReleasesState(listings, releases);
  const done = pending.length === 0;
  const label = done ? t('cart.inCart') : t('cart.add', { n: pending.length });
  const tip = done ? t('cart.inCartTip', { n: releases.length })
    : t('cart.tip', { n: pending.length }) + (inCart.length ? ' ' + t('cart.someInCart', { n: inCart.length }) : '');
  const icon = done ? 'shopping_cart_checkout' : 'add_shopping_cart';
  const attrs = `type="button" data-action="add-to-cart" data-cart-releases="${escapeHTML(pending.join(','))}" data-cart-all="${escapeHTML(releases.join(','))}" data-cart-variant="${variant}" data-seller="${escapeHTML(sellerName)}" data-tooltip="${escapeHTML(tip)}" data-tooltip-pos="top"${done ? ' disabled aria-disabled="true"' : ''}`;
  const stateClass = done ? ' is-in-cart' : '';
  if (variant === 'icon') {
    return `<button ${attrs} aria-label="${escapeHTML(label)}" class="btn-add-to-cart${stateClass} w-8 h-8 border border-hairline-light hover:border-pitch-black flex items-center justify-center text-pitch-black transition-colors cursor-pointer disabled:opacity-50">
          <span class="material-symbols-outlined text-[16px] pointer-events-none">${icon}</span>
        </button>`;
  }
  return `<button ${attrs} class="btn-add-to-cart${stateClass} border-2 border-pitch-black text-pitch-black hover:bg-surface-low px-4 py-3 text-xs font-mono uppercase tracking-wider transition-colors flex items-center gap-1.5 font-bold cursor-pointer shrink-0 disabled:opacity-50">
            <span class="material-symbols-outlined text-[15px] pointer-events-none">${icon}</span>
            <span class="btn-add-to-cart__label">${label}</span>
          </button>`;
}

// Vuelve a dibujar los botones de carrito que hay en pantalla con lo que hoy está en el carrito.
function refreshCartButtons() {
  document.querySelectorAll('[data-action="add-to-cart"][data-cart-all]').forEach(btn => {
    if (btn.getAttribute('aria-busy') === 'true') return;
    const all = new Set(btn.dataset.cartAll.split(','));
    const seller = (state.groupedSellers || []).find(s => s.name === btn.dataset.seller);
    if (!seller) return;
    const html = cartButtonHTML(seller.listings.filter(l => all.has(String(l.releaseId))), seller.name, btn.dataset.cartVariant || 'full');
    if (html) btn.outerHTML = html;
  });
}

// Una vez por sesión se lee el carrito real de Discogs: si sacaste algo allá, el botón vuelve a habilitarse.
// Solo en la extensión (en la web no hay sesión de discogs.com que usar). Si falla, queda lo recordado.
let cartSyncStarted = false;
function syncCartOnce() {
  if (cartSyncStarted || typeof chrome === 'undefined' || !chrome.tabs) return;
  cartSyncStarted = true;
  setTimeout(async () => {
    try {
      await applyCartFromDiscogs();
    } catch (e) { /* sin carrito leído: queda lo recordado */ }
  }, 0);
}

// Lee el carrito real: qué ofertas hay (botones "Ya en el carrito") y el envío exacto de cada pedido.
async function applyCartFromDiscogs() {
  const cart = await DiscogsCart.readCart();
  if (cart.status !== 'ok' || cartJobRunning) return false;
  DiscogsCart.replaceAdded(cart.ids);
  CartExact.setOrders(cart.orders, cart.country);
  refreshCartButtons();
  return true;
}

// Al lado de un envío: si es el exacto del carrito, o si es un estimado (2 o más discos que no son un pedido
// del carrito: Discogs no publica cuánto cobra cada tienda por enviarlos juntos). Con un disco, el envío es el
// que Discogs muestra en la oferta y no lleva nota.
// opts.estimateOnly: la cifra mezcla otros envíos que no son exactos (lo usa el ahorro de la compra inteligente).
function shippingNoteHTML(seller, listings, opts = {}) {
  const list = listings || [];
  const order = seller && list.length && !opts.estimateOnly ? CartExact.orderFor(seller.name, list) : null;
  if (order) {
    return `<span class="ship-note is-exact" data-tooltip="${escapeHTML(t('ship.exactTip', { method: order.method }) + (order.tax > 0 ? ' ' + t('ship.exactTax', { tax: formatPrice(order.tax, order.currency) }) : ''))}" data-tooltip-pos="top">✓ ${escapeHTML(t('ship.exact'))}</span>`;
  }
  const single = list.length === 1 && Number(list[0].shippingVal) > 0 && !opts.estimateOnly;
  if (single || !list.length) return '';
  return `<span class="ship-note is-est" data-tooltip="${escapeHTML(t('ship.estimateTip'))}" data-tooltip-pos="top">≈ ${escapeHTML(t('ship.estimate'))}</span>`;
}

// Al volver a la app (por ejemplo, después de cambiar el carrito en Discogs) se lee de nuevo, como mucho
// una vez por minuto: así "exacto" no queda con un carrito viejo.
let lastCartRead = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || typeof chrome === 'undefined' || !chrome.tabs || cartJobRunning) return;
  if (Date.now() - lastCartRead < 60000) return;
  lastCartRead = Date.now();
  applyCartFromDiscogs().catch(() => {});
});

// Cambió el carrito leído: los envíos y totales se vuelven a dibujar con los exactos.
window.addEventListener('vsm:cart-orders', () => {
  // Se reagrupa (totales de cada tienda) antes de dibujar: si no, el número sería el estimado viejo.
  if (typeof state !== 'undefined' && state.groupedSellers && state.groupedSellers.length && typeof renderResults === 'function') {
    if (typeof groupListingsBySeller === 'function') groupListingsBySeller();
    renderResults();
  }
});

function openDiscogsCart() {
  if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.create) chrome.tabs.create({ url: DiscogsCart.CART_URL });
  else window.open(DiscogsCart.CART_URL, '_blank');
}

let cartJobRunning = false;

// Título, artista y tapa de cada oferta, para el panel: vienen de la wantlist (por el disco de la oferta).
function cartItemInfo(listings) {
  const wants = new Map((state.wants || []).map(w => [String(w.id), w]));
  const byListing = new Map((listings || []).map(l => [DiscogsCart.listingIdOf(l), l]));
  return (id) => {
    const l = byListing.get(String(id)) || {};
    const w = wants.get(String(l.releaseId)) || {};
    return { id: l.releaseId || id, title: w.title || '', artist: w.artist || '', image: w.image || w.thumb || '' };
  };
}

async function addSellerToCart(btn) {
  if (cartJobRunning) { showToast(t('cart.busy'), 'info'); return; }
  const releases = (btn.dataset.cartReleases || '').split(',').filter(Boolean);
  if (releases.length === 0) return;
  if (state.isScanning) { showToast(t('rescan.busy'), 'info', 3000); return; }
  const sellerName = btn.dataset.seller;
  const sellerListings = () => ((state.groupedSellers || []).find(s => s.name === sellerName) || {}).listings || [];
  cartJobRunning = true;
  const labelEl = btn.querySelector('.btn-add-to-cart__label');
  const iconEl = btn.querySelector('.material-symbols-outlined');
  const original = labelEl ? labelEl.textContent : '';
  const originalIcon = iconEl ? iconEl.textContent : '';
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  if (iconEl) { iconEl.textContent = 'progress_activity'; iconEl.classList.add('is-spinning'); }
  const progress = CartProgressPanel.open({ seller: sellerName, total: releases.length });
  try {
    const missing = DiscogsCart.releasesWithoutId(sellerListings(), releases);
    if (missing.length) {
      progress.refresh(0, missing.length);
      const missingSet = new Set(missing);
      await rescanReleases((state.wants || []).filter(w => missingSet.has(String(w.id))), (d, total) => progress.refresh(d, total));
    }
    // Después de releer, un disco puede ya no estar en venta en esta tienda: se cuenta como no agregado.
    const ids = DiscogsCart.pickListings(sellerListings(), releases);
    const gone = releases.length - ids.length;
    const infoOf = cartItemInfo(sellerListings());
    progress.start(ids.length, Math.max(gone, 0), ids.map(infoOf));
    const result = ids.length ? await DiscogsCart.addListings(ids, {
      onProgress: (done, total) => {
        if (done < total) progress.item(done, infoOf(ids[done]));
        if (labelEl) labelEl.textContent = t('cart.progress', { done: Math.min(done + 1, total), total });
      },
      onItem: (id, ok) => { progress.result(ok); if (ok) DiscogsCart.rememberAdded([id]); }
    }) : { status: 'error', added: [], failed: [] };
    result.failed = result.failed.concat(Array(Math.max(gone, 0)).fill(null));
    if (result.status === 'login') {
      progress.close();
      showToast(t('cart.login'), 'warning', 8000);
    } else if (result.added.length === 0) {
      progress.close();
      showToast(t('cart.none'), 'error', 7000);
    } else {
      // Sin aviso aparte ni pestaña nueva: el panel queda con el resultado y el botón "Abrir carrito".
      const message = result.failed.length
        ? t('cart.partial', { added: result.added.length, failed: result.failed.length, seller: sellerName })
        : t('cart.done', { n: result.added.length, seller: sellerName });
      progress.finish({ added: result.added.length, failed: result.failed.length, message });
    }
  } catch (err) {
    progress.close();
    showToast(t('cart.none'), 'error', 7000);
  } finally {
    if (iconEl) { iconEl.textContent = originalIcon; iconEl.classList.remove('is-spinning'); }
    cartJobRunning = false;
    btn.disabled = false;
    btn.removeAttribute('aria-busy');
    if (labelEl) labelEl.textContent = original;
    refreshCartButtons(); // lo agregado pasa a "Ya en el carrito" en todos los botones
    // El carrito ya tiene el pedido: se lee el envío exacto que calculó Discogs.
    if (typeof chrome !== 'undefined' && chrome.tabs) applyCartFromDiscogs().catch(() => {});
  }
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action="add-to-cart"]');
  if (!btn || btn.disabled) return;
  e.preventDefault();
  e.stopPropagation();
  addSellerToCart(btn);
});
