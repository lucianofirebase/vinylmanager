/**
 * Vinyl Stock Manager • Botón "Agregar al carrito" (js/ui/cart-button.js)
 * En las opciones de compra (smart-purchase-renderer.js) y en cada vendedor (seller-card-renderer.js).
 * El botón lleva los discos del vendedor. Al tocarlo: si alguno no tiene id de oferta (leído antes de que se
 * reconocieran los enlaces "/es/sell/item/…"), primero lo vuelve a leer (rescanReleases); después agrega la copia
 * más barata de cada disco (DiscogsCart.pickListings) con la sesión de discogs.com y abre el carrito en Discogs.
 */

// variant: 'full' (botón con texto, opciones de compra) o 'icon' (cuadrado, tarjeta de vendedor).
function cartButtonHTML(listings, sellerName, variant = 'full') {
  const releases = DiscogsCart.releasesOf(listings);
  if (releases.length === 0) return '';
  const label = t('cart.add', { n: releases.length });
  const attrs = `type="button" data-action="add-to-cart" data-cart-releases="${escapeHTML(releases.join(','))}" data-seller="${escapeHTML(sellerName)}" data-tooltip="${escapeHTML(t('cart.tip', { n: releases.length }))}" data-tooltip-pos="top"`;
  if (variant === 'icon') {
    return `<button ${attrs} aria-label="${escapeHTML(label)}" class="btn-add-to-cart w-8 h-8 border border-hairline-light hover:border-pitch-black flex items-center justify-center text-pitch-black transition-colors cursor-pointer disabled:opacity-50">
          <span class="material-symbols-outlined text-[16px] pointer-events-none">add_shopping_cart</span>
        </button>`;
  }
  return `<button ${attrs} class="btn-add-to-cart border-2 border-pitch-black text-pitch-black hover:bg-surface-low px-4 py-3 text-xs font-mono uppercase tracking-wider transition-colors flex items-center gap-1.5 font-bold cursor-pointer shrink-0 disabled:opacity-50">
            <span class="material-symbols-outlined text-[15px] pointer-events-none">add_shopping_cart</span>
            <span class="btn-add-to-cart__label">${label}</span>
          </button>`;
}

function openDiscogsCart() {
  if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.create) chrome.tabs.create({ url: DiscogsCart.CART_URL });
  else window.open(DiscogsCart.CART_URL, '_blank');
}

let cartJobRunning = false;

// Tarjeta fija de progreso (con el estilo de los avisos, controls.css): cada disco tarda uno o dos segundos y
// sin esto no se ve que esté pasando algo. update(done, total) mueve la barra; close() la saca.
function showCartProgress(sellerName, total) {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  const card = document.createElement('div');
  card.className = 'toast-item cart-progress';
  card.setAttribute('role', 'status');
  card.innerHTML = `
    <span class="material-symbols-outlined cart-progress__icon is-spinning" aria-hidden="true">progress_activity</span>
    <div class="cart-progress__body">
      <span class="cart-progress__title">${escapeHTML(t('cart.progressTitle', { seller: sellerName }))}</span>
      <span class="cart-progress__count"></span>
      <span class="cart-progress__track"><span class="cart-progress__bar"></span></span>
    </div>`;
  container.appendChild(card);
  requestAnimationFrame(() => card.classList.add('show'));
  const count = card.querySelector('.cart-progress__count');
  const bar = card.querySelector('.cart-progress__bar');
  const title = card.querySelector('.cart-progress__title');
  // mode 'refresh': volviendo a leer ofertas sin id antes de agregar.
  const update = (done, all, mode = 'add') => {
    title.textContent = mode === 'refresh' ? t('cart.refreshTitle', { n: all }) : t('cart.progressTitle', { seller: sellerName });
    if (mode === 'refresh') count.textContent = t('cart.refreshCount', { n: Math.min(done, all), total: all });
    else count.textContent = done < all ? t('cart.progressCount', { n: done + 1, total: all }) : t('cart.progressOpening');
    bar.style.width = `${Math.round((done / Math.max(all, 1)) * 100)}%`;
  };
  update(0, total);
  return {
    update,
    close() {
      card.classList.remove('show');
      setTimeout(() => card.remove(), 300);
    }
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
  const progress = showCartProgress(sellerName, releases.length);
  try {
    const missing = DiscogsCart.releasesWithoutId(sellerListings(), releases);
    if (missing.length) {
      progress.update(0, missing.length, 'refresh');
      const missingSet = new Set(missing);
      await rescanReleases((state.wants || []).filter(w => missingSet.has(String(w.id))), (d, total) => progress.update(d, total, 'refresh'));
    }
    // Después de releer, un disco puede ya no estar en venta en esta tienda: se cuenta como no agregado.
    const ids = DiscogsCart.pickListings(sellerListings(), releases);
    const gone = releases.length - ids.length;
    const result = ids.length ? await DiscogsCart.addListings(ids, {
      onProgress: (done, total) => {
        progress.update(done, total);
        if (labelEl) labelEl.textContent = t('cart.progress', { done: Math.min(done + 1, total), total });
      }
    }) : { status: 'error', added: [], failed: [] };
    result.failed = result.failed.concat(Array(Math.max(gone, 0)).fill(null));
    progress.close();
    if (result.status === 'login') {
      showToast(t('cart.login'), 'warning', 8000);
    } else if (result.added.length === 0) {
      showToast(t('cart.none'), 'error', 7000);
    } else {
      const msg = result.failed.length
        ? t('cart.partial', { added: result.added.length, failed: result.failed.length, seller: btn.dataset.seller })
        : t('cart.done', { n: result.added.length, seller: btn.dataset.seller });
      showToast(msg, result.failed.length ? 'warning' : 'success', 8000);
      openDiscogsCart();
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
  }
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action="add-to-cart"]');
  if (!btn || btn.disabled) return;
  e.preventDefault();
  e.stopPropagation();
  addSellerToCart(btn);
});
