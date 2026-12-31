/**
 * Vinyl Stock Manager • Botón "Agregar al carrito" (js/ui/cart-button.js)
 * En las opciones de compra (smart-purchase-renderer.js) y en cada vendedor (seller-card-renderer.js).
 * El botón lleva los discos del vendedor y qué copia de cada uno se muestra (data-cart-ids): se agrega esa, no otra más
 * barata que no cumple el estado elegido. Al tocarlo: si alguno no tiene id de oferta (leído antes de que se
 * reconocieran los enlaces "/es/sell/item/…"), primero lo vuelve a leer (rescanReleases); después agrega cada copia
 * con la sesión de discogs.com. El progreso se ve en un panel
 * flotante (cart-progress-panel.js) que no bloquea la app; al terminar ofrece abrir el carrito en Discogs.
 */

// Discos de estas ofertas que ya están en el carrito (alguna oferta de ese disco en la tienda fue agregada).
function cartReleasesState(listings, releases) {
  const added = DiscogsCart.addedIds();
  const inCart = releases.filter(r => (listings || []).some(l => String(l.releaseId) === r && added.has(DiscogsCart.listingIdOf(l))));
  return { inCart, pending: releases.filter(r => !inCart.includes(r)) };
}

// La copia de cada disco que ofrece el botón: la que se mostró; si no tenía id o ya no está, la que se ve ahora.
// Un botón de una sola copia ('one') lleva esa o ninguna: al lado están su precio y su estado.
function cartCopies(seller, btn, releases) {
  const ids = new Map((btn.dataset.cartIds || '').split(',').filter(Boolean).map(pair => pair.split(':')));
  const pool = seller.allCopies || seller.listings || [];
  const shown = isOneCopy(btn.dataset.cartVariant) ? [] : seller.displayListings || seller.listings || [];
  return releases.map(r => (ids.has(r) && pool.find(l => String(l.releaseId) === r && DiscogsCart.listingIdOf(l) === ids.get(r)))
    || shown.find(l => String(l.releaseId) === r)).filter(Boolean);
}

const isOneCopy = (variant) => /^one/.test(variant || '');

// variant: 'full' (botón con texto, opciones de compra), 'text' (tienda abierta), 'icon' (cuadrado, "Tu compra"), 'one' (la copia del
// detalle) u 'one-icon' (cada copia de "Quién lo vende"). Una copia sin número de oferta no se puede agregar: sin botón.
// Si todos sus discos ya están en el carrito dice "Ya en el carrito" y lo abre en Discogs; si están algunos, agrega
// solo los que faltan. data-cart-all guarda todos, para volver a calcularlo (refreshCartButtons).
function cartButtonHTML(listings, sellerName, variant = 'full') {
  const releases = DiscogsCart.releasesOf(listings);
  if (releases.length === 0 || (isOneCopy(variant) && !DiscogsCart.listingIdOf(listings[0]))) return '';
  syncCartOnce();
  const { inCart, pending } = cartReleasesState(listings, releases);
  const done = pending.length === 0;
  // Con parte ya en el carrito se dice cuántos: "Al carrito (2)" solo no dejaba ver que los otros 8 ya estaban.
  const label = done ? t('cart.inCart')
    : variant === 'one' ? t('cart.addThis')
    : inCart.length ? t(variant === 'text' ? 'cart.addMissing' : 'cart.addRest', { n: pending.length, inCart: inCart.length })
    : variant === 'text' ? t('cart.addThis')
    : t('cart.add', { n: pending.length });
  const tip = done ? t('cart.inCartTip', { n: releases.length })
    : t('cart.tip', { n: pending.length }) + (inCart.length ? ' ' + t('cart.someInCart', { n: inCart.length }) : '');
  const icon = done ? 'shopping_cart_checkout' : 'add_shopping_cart';
  const ids = DiscogsCart.bestCopies(listings, releases).map(l => `${l.releaseId}:${DiscogsCart.listingIdOf(l)}`).join(',');
  const attrs = `data-cart-ids="${escapeHTML(ids)}" type="button" data-action="add-to-cart" data-cart-releases="${escapeHTML(pending.join(','))}" data-cart-all="${escapeHTML(releases.join(','))}" data-cart-variant="${variant}" data-seller="${escapeHTML(sellerName)}" data-tooltip="${escapeHTML(tip)}" data-tooltip-pos="top"`;
  const stateClass = done ? ' is-in-cart' : '';
  if (/icon$/.test(variant)) {
    return `<button ${attrs} aria-label="${escapeHTML(label)}" class="btn-add-to-cart${stateClass} shop-act">
          <span class="material-symbols-outlined text-[16px] pointer-events-none">${icon}</span>
        </button>`;
  }
  return `<button ${attrs} class="btn-add-to-cart${stateClass} ${{ one: 'record__cart', text: 'shop-link' }[variant] || 'cart-full'}">
            <span class="material-symbols-outlined text-[15px] pointer-events-none">${icon}</span>
            <span class="btn-add-to-cart__label">${label}</span>
          </button>`;
}

// Vuelve a dibujar los botones de carrito y las marcas de los discos (shop-rows.js y budget-picks.js) con lo que hoy está en el carrito.
function refreshCartButtons() {
  document.querySelectorAll('[data-action="add-to-cart"][data-cart-all]').forEach(btn => {
    if (btn.getAttribute('aria-busy') === 'true') return;
    const seller = (state.groupedSellers || []).find(s => s.name === btn.dataset.seller);
    if (!seller) return;
    const html = cartButtonHTML(cartCopies(seller, btn, btn.dataset.cartAll.split(',')), seller.name, btn.dataset.cartVariant || 'full');
    if (!html) return;
    const focused = document.activeElement === btn, slot = document.createElement('template');
    slot.innerHTML = html;
    const next = slot.content.firstElementChild;
    btn.replaceWith(next);
    if (focused) next.focus({ preventScroll: true });
  });
  refreshShopCartNotes();
  refreshRowCartTags();
  paintBudgetPicks();
  updatePurchasePanel();
}

// Una vez por sesión se lee el carrito real de Discogs: si sacaste algo allá, el botón vuelve a ofrecer agregarlo.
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
  return (await syncCartFromDiscogs()) === 'ok';
}

// → 'ok' | 'login' | 'error' | 'busy' (se está agregando o sacando algo: lo leído ya sería viejo).
async function syncCartFromDiscogs() {
  lastCartRead = Date.now();
  const cart = await DiscogsCart.readCart();
  if (cart.status !== 'ok') return cart.status;
  if (cartJobRunning) return 'busy';
  DiscogsCart.replaceAdded(cart.ids);
  CartExact.setOrders(cart.orders, cart.country);
  refreshCartButtons();
  return 'ok';
}

// Al volver a la app (por ejemplo, después de cambiar el carrito en Discogs) se lee de nuevo: al cambiar de pestaña o,
// con las dos ventanas a la vista, al volver a esta. Si se leyó hace menos de CART_READ_GAP_MS, se espera y se lee
// igual: saltearlo dejaba en pantalla un carrito que ya no era.
const CART_READ_GAP_MS = 8000;
let lastCartRead = 0, cartReadTimer = null;
function rereadCartOnReturn() {
  if (document.visibilityState !== 'visible' || typeof chrome === 'undefined' || !chrome.tabs || cartJobRunning || cartReadTimer) return;
  cartReadTimer = setTimeout(() => {
    cartReadTimer = null;
    if (!cartJobRunning) applyCartFromDiscogs().catch(() => {});
  }, Math.max(0, lastCartRead + CART_READ_GAP_MS - Date.now()));
}
document.addEventListener('visibilitychange', rereadCartOnReturn);
window.addEventListener('focus', rereadCartOnReturn);

// "Actualizar carrito", al lado de "Dónde te conviene comprar": lo lee ya y dice qué encontró.
async function refreshCartNow(btn) {
  if (cartJobRunning) { showToast(t('cart.busy'), 'info'); return; }
  const icon = btn.querySelector('.material-symbols-outlined');
  btn.disabled = true;
  icon.classList.add('is-spinning');
  const status = await syncCartFromDiscogs().catch(() => 'error');
  btn.disabled = false;
  icon.classList.remove('is-spinning');
  const n = DiscogsCart.addedIds().size;
  if (status === 'ok') showToast(n ? t('cart.refreshed', { n }) : t('cart.refreshedEmpty'), 'success', 4000);
  else if (status === 'login') showToast(t('cart.login'), 'warning', 8000);
  else showToast(t(status === 'busy' ? 'cart.busy' : 'cart.refreshFailed'), status === 'busy' ? 'info' : 'error', 6000);
}

// Cambió el carrito leído: los envíos y totales se vuelven a dibujar con los exactos.
window.addEventListener('vsm:cart-orders', () => {
  // Se reagrupa (totales de cada tienda) antes de dibujar: si no, el número sería el estimado viejo.
  if (typeof state !== 'undefined' && state.groupedSellers && state.groupedSellers.length && typeof renderResults === 'function') {
    if (typeof groupListingsBySeller === 'function') groupListingsBySeller();
    renderResults();
  }
});

// Si el carrito ya está abierto en una pestaña, va a esa y la vuelve a cargar; si no, abre una. Se carga la dirección
// sin parámetros: una pestaña que quedó en "?add=…" volvería a agregar ese disco con solo recargarla.
async function openDiscogsCart() {
  if (typeof chrome === 'undefined' || !chrome.tabs || !chrome.tabs.create) { window.open(DiscogsCart.CART_URL, '_blank'); return; }
  let open = null;
  try {
    const tabs = await chrome.tabs.query({ url: ['https://www.discogs.com/sell/cart*', 'https://www.discogs.com/*/sell/cart*'] });
    // Solo el carrito en sí: una pestaña en otro paso de la compra no se toca.
    open = tabs.filter(tab => /\/sell\/cart\/?$/.test(new URL(tab.url).pathname)).sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
  } catch (e) { /* no se pudo mirar las pestañas: se abre una nueva */ }
  if (!open) { chrome.tabs.create({ url: DiscogsCart.CART_URL }); return; }
  const { origin, pathname } = new URL(open.url);
  await chrome.tabs.update(open.id, { active: true, url: origin + pathname });
  if (chrome.windows) chrome.windows.update(open.windowId, { focused: true });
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

// more: vienen más tiendas atrás ("Llevar todo al carrito"): el carrito de Discogs se lee recién con la última.
// Devuelve { status, added, failed } (cantidades), o null si no empezó.
async function addSellerToCart(btn, { more = false } = {}) {
  if (cartJobRunning) { showToast(t('cart.busy'), 'info'); return null; }
  const releases = (btn.dataset.cartReleases || '').split(',').filter(Boolean);
  if (releases.length === 0) return null;
  if (state.isScanning) { showToast(t('rescan.busy'), 'info', 3000); return null; }
  if (isWantlistLoading()) return null; // puede tener que releer discos, y la lista nueva reemplaza las ofertas
  const sellerName = btn.dataset.seller;
  const copies = () => cartCopies((state.groupedSellers || []).find(s => s.name === sellerName) || {}, btn, releases);
  let outcome = { status: 'error', added: 0, failed: releases.length };
  cartJobRunning = true;
  const labelEl = btn.querySelector('.btn-add-to-cart__label');
  const iconEl = btn.querySelector('.material-symbols-outlined');
  const original = labelEl ? labelEl.textContent : '';
  const originalIcon = iconEl ? iconEl.textContent : '';
  const focused = document.activeElement === btn; // al desactivarlo, el navegador le saca el foco
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  if (iconEl) { iconEl.textContent = 'progress_activity'; iconEl.classList.add('is-spinning'); }
  const progress = CartProgressPanel.open({ seller: sellerName, total: releases.length });
  try {
    const missing = DiscogsCart.releasesWithoutId(copies(), releases);
    if (missing.length) {
      progress.refresh(0, missing.length);
      const missingSet = new Set(missing);
      await rescanReleases((state.wants || []).filter(w => missingSet.has(String(w.id))), (d, total) => progress.refresh(d, total));
    }
    // Después de releer, un disco puede ya no estar en venta en esta tienda: se cuenta como no agregado.
    const chosen = copies();
    const ids = DiscogsCart.pickListings(chosen, releases);
    const gone = releases.length - ids.length;
    const infoOf = cartItemInfo(chosen);
    progress.start(ids.length, Math.max(gone, 0), ids.map(infoOf));
    const result = ids.length ? await DiscogsCart.addListings(ids, {
      onProgress: (done, total) => {
        if (done < total) progress.item(done, infoOf(ids[done]));
        if (labelEl) labelEl.textContent = t('cart.progress', { done: Math.min(done + 1, total), total });
      },
      onItem: (id, ok) => { progress.result(ok); if (ok) DiscogsCart.rememberAdded([id]); }
    }) : { status: 'error', added: [], failed: [] };
    result.failed = result.failed.concat(Array(Math.max(gone, 0)).fill(null));
    outcome = { status: result.status, added: result.added.length, failed: result.failed.length };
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
    if (focused && document.activeElement === document.body) btn.focus({ preventScroll: true });
    refreshCartButtons(); // lo agregado pasa a "Ya en el carrito" en todos los botones
    // El carrito ya tiene el pedido: se lee el envío exacto que calculó Discogs.
    if (!more && typeof chrome !== 'undefined' && chrome.tabs) applyCartFromDiscogs().catch(() => {});
  }
  return outcome;
}

document.addEventListener('click', (e) => {
  const refresh = e.target.closest('[data-refresh-cart]');
  if (refresh) { refreshCartNow(refresh); return; }
  const btn = e.target.closest('[data-action="add-to-cart"]');
  if (!btn || btn.disabled) return;
  e.preventDefault();
  e.stopPropagation();
  if (btn.classList.contains('is-in-cart')) openDiscogsCart();
  else addSellerToCart(btn);
});
