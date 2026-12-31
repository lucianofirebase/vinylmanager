/**
 * Vinyl Stock Manager • Tu compra (js/ui/purchase-panel.js)
 * Panel "Tu compra" (#purchase-panel): las tiendas que elegiste con "Sumar a mi compra", los discos que aporta cada
 * una (sin repetir, PurchasePicks) y el total con envío, comparado con el presupuesto si escribiste uno.
 * Lo elegido vale para esta sesión y no cambia al tocar los filtros: lo que ya no los pasa queda, avisado, y se puede
 * pasar a los filtros de ahora. Solo sale lo que otro análisis ya no encuentra.
 *
 * wantsBarHTML(listings) → barra con qué parte de tu lista cubren esas ofertas (cuadraditos; con listas largas, barra).
 * pickButtonHTML(sellerName) → botón "Sumar a mi compra" de cada tienda.
 * updatePurchasePanel() → lo llaman renderSmartPurchase cuando cambian las tiendas visibles y el presupuesto al cambiar.
 */

const purchasePicked = new Map(); // tienda → sus discos (PurchasePicks.remember), en el orden en que se eligieron
const PURCHASE_UNDO_MS = 10000;
let purchaseUndo = null;          // botón "Deshacer" (Fuse) después de vaciar, mientras no vence
let purchaseTotalShown = '';       // último total dibujado: desde ahí giran las cifras
const WANTS_BAR_SQUARES = 40;     // hasta acá se ve disco por disco

// Qué discos de tu lista cubren esas ofertas y cuántos son favoritos.
function wantsCovered(listings) {
  const have = new Set([...(listings || [])].map(l => String(l.releaseId)));
  const owned = (state.wants || []).filter(w => have.has(String(w.id)));
  return { have, owned, favorites: owned.filter(w => w.isPriority).length };
}

function wantsSolidMarks(owned, favorites, max) {
  const pct = (n) => (n / Math.max(max, 1) * 100).toFixed(2);
  return `<i class="is-fav" style="flex:0 0 ${pct(favorites)}%"></i><i class="is-in" style="flex:0 0 ${pct(owned - favorites)}%"></i>`;
}

function wantsBarHTML(listings) {
  const wants = state.wants || [];
  const { have, owned, favorites } = wantsCovered(listings);
  const label = t('shop.ofYours', { n: owned.length, total: wants.length }) + (favorites ? ', ' + t('shop.favorites', { n: favorites }) : '');
  let marks;
  if (wants.length <= WANTS_BAR_SQUARES) {
    marks = wants.map(w => `<i class="${have.has(String(w.id)) ? (w.isPriority ? 'is-fav' : 'is-in') : ''}"></i>`).join('');
  } else {
    marks = wantsSolidMarks(owned.length, favorites, wants.length);
  }
  return `<div class="wants-bar${wants.length > WANTS_BAR_SQUARES ? ' is-solid' : ''}" role="img" aria-label="${escapeHTML(label)}">${marks}</div><span class="wants-bar__label">${escapeHTML(label)}</span>`;
}

function pickButtonHTML(sellerName) {
  const on = purchasePicked.has(sellerName);
  return `<button type="button" class="shop-pick" data-pick-shop="${escapeHTML(sellerName)}" aria-pressed="${on}">
          <span class="material-symbols-outlined pointer-events-none" aria-hidden="true">${on ? 'check' : 'add'}</span>
          <span class="shop-pick__label pointer-events-none">${on ? t('buy.picked') : t('buy.pick')}</span>
        </button>`;
}

// Lo elegido que no pasa los filtros de ahora, o lo que sumarían: se avisa, no se cambia solo.
function purchaseFilterNoteHTML(line) {
  const { outside, extra, hidden } = line.seller.picks;
  if (!outside && !extra && !hidden) return '';
  const country = resolveBuyerCountry();
  const noShips = hidden && shippingPolicyState(resolveSellerShippingPolicy(line.seller, country), country) === 'no_ships';
  const text = noShips ? escapeHTML(t('ship.noShips', { country: shippingCountryLabel(country) })) + '.' : hidden ? t('buy.shopOutside') : outside ? t('buy.outside', { n: outside }) : t('buy.extra', { n: extra });
  return `<span class="buy-line__note">${text}${hidden ? '' : ` <button type="button" data-buy-refilter="${escapeHTML(line.seller.name)}">${t('buy.refilter')}</button>`}</span>`;
}

const isPurchaseLineEstimated = (line) => isShippingEstimated(line.seller, line.listings, line.shippingUSD);

function purchaseLineHTML(line) {
  const cost = (amount) => costText(amount, 'USD', isPurchaseLineEstimated(line));
  const name = escapeHTML(line.seller.name);
  const detail = line.listings.length
    ? t('budget.plan.records', { n: line.listings.length }) + ', ' + (line.shippingUSD < 0.005 ? t('budget.store.freeShipping') : t('budget.store.shipping', { amount: cost(line.shippingUSD) }))
    : t('buy.nothingNew');
  return `<li class="buy-line${line.listings.length ? '' : ' is-empty'} shop-tone-${shopTone(line.seller.name)}">
      ${shopMarkHTML(line.seller.name)}
      <div class="buy-line__who"><button type="button" class="buy-line__name" data-buy-see="${name}">${name}</button>
        <span>${detail}${line.listings.length && line.shippingUSD >= 0.005 ? ' ' + shippingNoteHTML(line.seller, line.listings) : ''}</span>${cartOrderLineHTML(line.seller, line.listings)}${freeShippingGapHTML(line.seller, line.listings)}${purchaseFilterNoteHTML(line)}</div>
      <strong>${cost(line.totalUSD)}</strong>
      ${cartButtonHTML(line.listings, line.seller.name, 'icon')}
      <button type="button" class="buy-line__out" data-buy-out="${name}" aria-label="${escapeHTML(t('buy.remove', { seller: line.seller.name }))}"><span class="material-symbols-outlined" aria-hidden="true">close</span></button>
    </li>`;
}

function purchaseBudgetHTML(totalUSD, estimated) {
  const currency = budgetCurrency();
  const amount = budgetAmount(budgetSettings(), currency);
  if (!amount) return '';
  const left = amount * CurrencyService.getCurrencyRate(currency) - totalUSD;
  return `<span class="buy-total__left${left < 0 ? ' is-over' : ''}">${t(left < 0 ? 'buy.over' : 'buy.left', { amount: costText(Math.abs(left), 'USD', estimated) })}</span>`;
}

// El título, con tu carrito siempre a mano (haya o no tiendas elegidas) y "Vaciar" si hay qué vaciar. El enlace no lleva
// target="_blank": app.js abriría esa pestaña además de la que busca openDiscogsCart.
function purchaseHeadHTML(any) {
  return `<div class="buy-head"><h2 class="buy-title">${t('buy.title')}</h2><a class="buy-cart" href="${DiscogsCart.CART_URL}" data-open-cart>${t('buy.openCart')}</a>${any ? `<button type="button" class="buy-clear" data-buy-clear>${t('buy.clear')}</button>` : ''}</div>`;
}

// El botón principal: todos los discos que faltan, de todas las tiendas elegidas. Si ya están todos, abre el carrito.
// Sin ningún disco marcado no hay nada que agregar.
function purchaseAllHTML(lines) {
  const pending = lines.reduce((n, l) => n + cartReleasesState(l.listings, DiscogsCart.releasesOf(l.listings)).pending.length, 0);
  const any = lines.some(l => l.listings.length);
  if (any && !pending) return `<button type="button" class="buy-all is-in-cart" data-open-cart>${t('cart.inCart')}</button>`;
  return `<button type="button" class="buy-all" data-buy-all${any ? '' : ' disabled'}>${t('buy.all', { n: pending })}</button>`;
}

function purchaseSellers() {
  const shown = new Set((state.visibleSellers || []).map(s => s.name));
  return [...purchasePicked].map(([name, picked]) => {
    const s = (state.groupedSellers || []).find(x => x.name === name);
    if (!s) return null;
    const hidden = !shown.has(name);
    const picks = PurchasePicks.resolve(picked, s, hidden ? [] : (s.displayListings || s.listings));
    return { ...s, picks: { ...picks, hidden }, listings: picks.listings.filter(l => !isRecordExcluded(s, l)) };
  }).filter(s => s && s.picks.listings.length);
}

function updatePurchasePanel() {
  const root = document.getElementById('purchase-panel');
  const bar = document.getElementById('purchase-bar');
  if (!root) return;
  const sellers = purchaseSellers();
  if (!sellers.length) {
    root.innerHTML = `${purchaseHeadHTML(false)}<p class="buy-hint">${t('buy.hint')}</p>`;
    if (purchaseUndo) root.querySelector('.buy-head').append(purchaseUndo);
    if (bar) bar.hidden = true;
    purchaseTotalShown = '';
    return;
  }
  const buy = PurchasePicks.build({
    sellers, shippingOf: (seller, listings) => calculateSellerShipping(seller, listings), rateOf: (code) => CurrencyService.getCurrencyRate(code)
  });
  const estimated = buy.lines.some(isPurchaseLineEstimated);
  const total = costText(buy.totalUSD, 'USD', estimated);
  const all = buy.lines.flatMap(l => l.listings);
  root.innerHTML = `
    ${purchaseHeadHTML(true)}
    ${wantsBarHTML(all)}
    <ul class="buy-lines">${buy.lines.map(purchaseLineHTML).join('')}</ul>
    <div class="buy-total">
      <div>${purchaseBudgetHTML(buy.totalUSD, estimated)}<strong>${total}</strong></div>
      <span>${t('shop.perRecord', { amount: costText(buy.totalUSD / Math.max(all.length, 1), 'USD', estimated) })}</span>
    </div>
    ${purchaseAllHTML(buy.lines)}`;
  MotionPolish.rollNumber(root.querySelector('.buy-total strong'), purchaseTotalShown);
  purchaseTotalShown = total;
  if (bar) {
    bar.hidden = false;
    bar.innerHTML = `<span>${t('budget.plan.records', { n: all.length })}</span><strong>${total}</strong><span class="purchase-bar__go">${t('buy.see')}</span>`;
  }
  requestSellerShippingPolicies(sellers.map(s => s.name));
}

// Guarda (o vuelve a guardar) los discos de la tienda que se ven ahora.
function rememberShopPicks(name) {
  const seller = (state.visibleSellers || []).find(s => s.name === name);
  if (seller) purchasePicked.set(name, PurchasePicks.remember(seller.displayListings || seller.listings));
}

// "Llevar todo al carrito": tienda por tienda; si falta la sesión de Discogs, no sigue con las demás.
async function addPurchaseToCart() {
  const names = purchaseSellers().map(s => s.name);
  const button = (name) => document.querySelector(`#purchase-panel .buy-line [data-action="add-to-cart"][data-seller="${CSS.escape(name)}"]:not(:disabled, .is-in-cart)`);
  const todo = names.filter(button);
  let added = 0, failed = 0;
  for (const [i, name] of todo.entries()) {
    const btn = button(name);
    if (!btn) continue;
    const result = await addSellerToCart(btn, { more: i < todo.length - 1 });
    if (!result || result.status === 'login') return;
    added += result.added;
    failed += result.failed;
  }
  if (todo.length > 1) showToast(t(failed ? 'buy.allPartial' : 'buy.allDone', { n: added, failed }), failed ? 'warning' : 'success', 7000);
}

function togglePurchaseShop(name) {
  if (purchasePicked.has(name)) purchasePicked.delete(name); else rememberShopPicks(name);
  if (purchaseUndo && purchasePicked.size) purchaseUndo.cancelUndo(); // ya se está armando otra compra
  paintShopPick(name);
  updatePurchasePanel();
}

function paintShopPick(name) {
  document.querySelectorAll('[data-pick-shop]').forEach(btn => {
    if (btn.dataset.pickShop !== name) return;
    const slot = btn.parentElement;
    btn.outerHTML = pickButtonHTML(name);
    slot.querySelector('.shop-pick').classList.toggle('is-fresh', purchasePicked.has(name)); // el tilde se dibuja al elegir
  });
  const card = document.getElementById('seller-card-' + name);
  if (card) card.classList.toggle('is-picked', purchasePicked.has(name));
}

// "Vaciar": saca todas las tiendas y deja "Deshacer" en su lugar por unos segundos.
function clearPurchase() {
  const before = [...purchasePicked];
  purchasePicked.clear();
  if (purchaseUndo) purchaseUndo.cancelUndo();
  purchaseUndo = Fuse.undoButton(PURCHASE_UNDO_MS, () => {
    before.forEach(([name, picked]) => { purchasePicked.set(name, picked); paintShopPick(name); });
    updatePurchasePanel();
  }, () => { purchaseUndo = null; });
  before.forEach(([name]) => paintShopPick(name));
  updatePurchasePanel();
  if (purchaseUndo.isConnected) purchaseUndo.focus({ preventScroll: true });
}

// En pantallas angostas la columna de la compra va plegada: así el listado queda arriba.
function setPurchaseOpen(open) {
  document.querySelector('.buy-col').classList.toggle('is-open', open);
  document.getElementById('buy-toggle').setAttribute('aria-expanded', String(open));
}

document.addEventListener('click', (e) => {
  const pick = e.target.closest('[data-pick-shop]');
  if (pick) {
    const name = pick.dataset.pickShop;
    togglePurchaseShop(name);
    const again = document.querySelector(`[data-pick-shop="${CSS.escape(name)}"]`);
    if (again) again.focus({ preventScroll: true }); // el botón se redibujó: el foco del teclado sigue ahí
    return;
  }
  const out = e.target.closest('[data-buy-out]');
  if (out) {
    const line = out.closest('.buy-line');
    const index = [...line.parentElement.children].indexOf(line);
    togglePurchaseShop(out.dataset.buyOut);
    MotionPolish.foldAway(line, document.querySelector('#purchase-panel .buy-lines'), index);
    return;
  }
  const see = e.target.closest('[data-buy-see]');
  if (see) { scrollToSellerCard(see.dataset.buySee); return; }
  if (e.target.closest('[data-buy-clear]')) { clearPurchase(); return; }
  if (e.target.closest('[data-buy-all]')) { addPurchaseToCart(); return; }
  const cart = e.target.closest('[data-open-cart]');
  if (cart) {
    if (cart.href && (e.ctrlKey || e.metaKey || e.shiftKey)) return; // como cualquier enlace
    e.preventDefault();
    openDiscogsCart();
    return;
  }
  const refilter = e.target.closest('[data-buy-refilter]');
  if (refilter) { rememberShopPicks(refilter.dataset.buyRefilter); updatePurchasePanel(); return; }
  if (e.target.closest('#buy-toggle')) { setPurchaseOpen(!document.querySelector('.buy-col').classList.contains('is-open')); return; }
  if (e.target.closest('#purchase-bar')) {
    if (currentAppView !== 'results-sellers') navigateToView('results-sellers');
    setPurchaseOpen(true);
    document.querySelector('.buy-col').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
});

// La barra con el total es para cuando "Tu compra" no se ve: con el panel en pantalla repetiría lo mismo.
new IntersectionObserver(([entry]) => {
  document.getElementById('purchase-bar').classList.toggle('is-redundant', entry.isIntersecting);
}).observe(document.getElementById('purchase-panel'));
