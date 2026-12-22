/**
 * Vinyl Stock Manager • Tu compra (js/ui/purchase-panel.js)
 * Panel "Tu compra" (#purchase-panel): las tiendas que elegiste con "Sumar a mi compra", los discos que aporta cada
 * una (sin repetir, PurchasePicks) y el total con envío, comparado con el presupuesto si escribiste uno.
 * Lo elegido vale para esta sesión: con otro análisis o al sacar una tienda con los filtros, sale de la suma.
 *
 * wantsBarHTML(listings) → barra con qué parte de tu lista cubren esas ofertas (cuadraditos; con listas largas, barra).
 * pickButtonHTML(sellerName) → botón "Sumar a mi compra" de cada tienda.
 * updatePurchasePanel() → lo llama renderSmartPurchase cuando cambian las tiendas visibles.
 */

const purchasePicked = new Set(); // nombres, en el orden en que se eligieron
let purchaseTotalShown = '';       // último total dibujado: desde ahí giran las cifras
const WANTS_BAR_SQUARES = 40;     // hasta acá se ve disco por disco

function wantsBarHTML(listings) {
  const wants = state.wants || [];
  const have = new Set([...(listings || [])].map(l => String(l.releaseId)));
  const owned = wants.filter(w => have.has(String(w.id)));
  const favorites = owned.filter(w => w.isPriority).length;
  const label = t('shop.ofYours', { n: owned.length, total: wants.length }) + (favorites ? ', ' + t('shop.favorites', { n: favorites }) : '');
  let marks;
  if (wants.length <= WANTS_BAR_SQUARES) {
    marks = wants.map(w => `<i class="${have.has(String(w.id)) ? (w.isPriority ? 'is-fav' : 'is-in') : ''}"></i>`).join('');
  } else {
    const pct = (n) => (n / wants.length * 100).toFixed(2);
    marks = `<i class="is-fav" style="flex:0 0 ${pct(favorites)}%"></i><i class="is-in" style="flex:0 0 ${pct(owned.length - favorites)}%"></i>`;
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

function purchaseLineHTML(line) {
  const name = escapeHTML(line.seller.name);
  const detail = line.listings.length
    ? t('budget.plan.records', { n: line.listings.length }) + ', ' + (line.shippingUSD < 0.005 ? t('budget.store.freeShipping') : t('budget.store.shipping', { amount: formatPrice(line.shippingUSD, 'USD') }))
    : t('buy.nothingNew');
  return `<li class="buy-line${line.listings.length ? '' : ' is-empty'}">
      <div class="buy-line__who"><button type="button" class="buy-line__name" data-buy-see="${name}">${name}</button>
        <span>${detail}</span>${line.listings.length && line.shippingUSD >= 0.005 ? shippingNoteHTML(line.seller, line.listings) : ''}${cartOrderLineHTML(line.seller, line.listings)}</div>
      <strong>${formatPrice(line.totalUSD, 'USD')}</strong>
      <button type="button" class="buy-line__out" data-buy-out="${name}" aria-label="${escapeHTML(t('buy.remove', { seller: line.seller.name }))}"><span class="material-symbols-outlined" aria-hidden="true">close</span></button>
      ${cartButtonHTML(line.listings, line.seller.name)}
    </li>`;
}

function purchaseBudgetHTML(totalUSD, estimated) {
  const currency = budgetCurrency();
  const amount = budgetAmount(budgetSettings(), currency);
  if (!amount) return '';
  const left = amount * CurrencyService.getCurrencyRate(currency) - totalUSD;
  const approx = estimated ? '≈ ' : '';
  return `<span class="buy-total__left${left < 0 ? ' is-over' : ''}">${approx}${t(left < 0 ? 'buy.over' : 'buy.left', { amount: formatPrice(Math.abs(left), 'USD') })}</span>`;
}

function updatePurchasePanel() {
  const root = document.getElementById('purchase-panel');
  const bar = document.getElementById('purchase-bar');
  if (!root) return;
  const visible = new Map((state.visibleSellers || []).map(s => [s.name, s]));
  const sellers = [...purchasePicked].filter(n => visible.has(n)).map(n => {
    const s = visible.get(n);
    return s.displayListings ? { ...s, listings: s.displayListings } : s;
  });
  if (!sellers.length) {
    root.innerHTML = `<h2 class="buy-title">${t('buy.title')}</h2><p class="buy-hint">${t('buy.hint')}</p>`;
    if (bar) bar.hidden = true;
    purchaseTotalShown = '';
    return;
  }
  const buy = PurchasePicks.build({
    sellers, shippingOf: (seller, listings) => calculateSellerShipping(seller, listings), rateOf: (code) => CurrencyService.getCurrencyRate(code)
  });
  const estimated = buy.lines.some(l => l.shippingUSD >= 0.005 && !isShippingExact(l.seller, l.listings));
  const total = (estimated ? '≈ ' : '') + formatPrice(buy.totalUSD, 'USD');
  const all = buy.lines.flatMap(l => l.listings);
  root.innerHTML = `
    <div class="buy-head"><h2 class="buy-title">${t('buy.title')}</h2><button type="button" class="buy-clear" data-buy-clear>${t('buy.clear')}</button></div>
    ${wantsBarHTML(all)}
    <ul class="buy-lines">${buy.lines.map(purchaseLineHTML).join('')}</ul>
    <div class="buy-total">
      <div>${purchaseBudgetHTML(buy.totalUSD, estimated)}<strong>${total}</strong></div>
      <span>${t('shop.perRecord', { amount: formatPrice(buy.totalUSD / Math.max(all.length, 1), 'USD') })}</span>
    </div>`;
  MotionPolish.rollNumber(root.querySelector('.buy-total strong'), purchaseTotalShown);
  purchaseTotalShown = total;
  if (bar) {
    bar.hidden = false;
    bar.innerHTML = `<span>${t('budget.plan.records', { n: all.length })}</span><strong>${total}</strong><span class="purchase-bar__go">${t('buy.see')}</span>`;
  }
  requestSellerShippingPolicies(sellers.map(s => s.name));
}

function togglePurchaseShop(name) {
  if (purchasePicked.has(name)) purchasePicked.delete(name); else purchasePicked.add(name);
  document.querySelectorAll('[data-pick-shop]').forEach(btn => {
    if (btn.dataset.pickShop !== name) return;
    const slot = btn.parentElement;
    btn.outerHTML = pickButtonHTML(name);
    slot.querySelector('.shop-pick').classList.toggle('is-fresh', purchasePicked.has(name)); // el tilde se dibuja al elegir
  });
  const card = document.getElementById('seller-card-' + name);
  if (card) card.classList.toggle('is-picked', purchasePicked.has(name));
  updatePurchasePanel();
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
  if (e.target.closest('[data-buy-clear]')) { [...purchasePicked].forEach(togglePurchaseShop); return; }
  if (e.target.closest('#purchase-bar')) document.getElementById('purchase-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

// La barra con el total es para cuando "Tu compra" no se ve: con el panel en pantalla repetiría lo mismo.
new IntersectionObserver(([entry]) => {
  document.getElementById('purchase-bar').classList.toggle('is-redundant', entry.isIntersecting);
}).observe(document.getElementById('purchase-panel'));
