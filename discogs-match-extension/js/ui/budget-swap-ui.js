/**
 * Cambiar un disco de la compra del presupuesto (js/ui/budget-swap-ui.js): en cada tienda se escuchan sus discos y,
 * con "No lo quiero", sale ese y entra otro que alcance con lo que sobra. El resto de la compra queda igual (pin).
 * Los descartados se recuerdan (vsm_budget) y se pueden volver a incluir; si uno ya está en el carrito, ofrece sacarlo.
 * Desmarcar la casilla de un disco resaltado en el listado ("Ver la tienda") también busca reemplazo.
 * El cálculo es BudgetPlanner.refill. Estilos: budget.css.
 */
// pin: la compra que se está ajustando. keep: discos que quedan; stores: dónde buscar (null = todas las tiendas).
const budgetSwap = { pin: null, open: new Set(), viewing: 0 };

const swapWant = (releaseId) => (state.wants || []).find(w => String(w.id) === String(releaseId)) || {};
const swapPinKey = (s) => [s.amount, s.currency, s.priority, s.stores, s.ignoreCart].join('|');

function pinBudgetPlan(index, releaseId) {
  const plan = budgetUI.plans[index];
  if (!plan) return;
  budgetSwap.pin = {
    key: swapPinKey(budgetSettings()), index,
    stores: plan.allStores ? null : plan.pinStores || plan.stores.map(s => s.seller.name),
    keep: plan.stores.flatMap(s => s.listings.map(l => ({ seller: s.seller.name, releaseId: String(l.releaseId) }))).filter(k => k.releaseId !== String(releaseId))
  };
}

// Las opciones, con la que se está ajustando en su lugar. Si cambió el presupuesto o ya no entra, son las de siempre.
function withBudgetPin(plans, args, settings) {
  const pin = budgetSwap.pin;
  if (pin && pin.key !== swapPinKey(settings)) budgetSwap.pin = null;
  if (!budgetSwap.pin) return plans;
  const sellers = pin.stores ? args.sellers.filter(s => pin.stores.includes(s.name)) : args.sellers;
  const plan = BudgetPlanner.refill({ ...args, sellers, keep: pin.keep });
  if (!plan) return plans;
  const kept = new Set(pin.keep.map(k => k.releaseId));
  Object.assign(plan, { adjusted: true, allStores: !pin.stores, pinStores: pin.stores, searched: sellers.length, fresh: new Set(planReleases(plan).filter(id => !kept.has(id))) });
  const signature = (p) => p.stores.map(s => s.seller.name + ':' + s.listings.map(l => l.releaseId).sort()).sort().join('|');
  const others = plans.filter(p => signature(p) !== signature(plan)).slice(0, 2);
  others.splice(pin.index, 0, plan);
  return others;
}

function budgetSwapListHTML(store, plan) {
  const seller = store.seller.name;
  const fresh = plan.fresh || new Set();
  const inCart = DiscogsCart.addedIds();
  const isFresh = (l) => fresh.has(String(l.releaseId));
  // El que entró va primero: al final de la lista no se veía.
  const rows = [...store.listings].sort((a, b) => isFresh(b) - isFresh(a)).map(l => {
    const id = escapeHTML(String(l.releaseId));
    const want = swapWant(l.releaseId);
    const title = escapeHTML(want.title || l.title || t('trim.other'));
    return `<li${isFresh(l) ? ' class="is-fresh"' : ''}>
        <button type="button" class="preview-btn" data-preview-release="${id}" data-preview-listing="${escapeHTML(String(l.listingId || ''))}" data-preview-title="${title}" data-preview-artist="${escapeHTML(want.artist || '')}" data-preview-cover="${escapeHTML(want.image || want.thumb || '')}" aria-label="${escapeHTML(t('row.listenAria', { title: want.title || '' }))}"><span class="material-symbols-outlined" aria-hidden="true">play_arrow</span></button>
        <span class="budget-swap__what"><b>${want.isPriority ? '★ ' : ''}${title}</b><span>${escapeHTML(want.artist || '')}</span>${isFresh(l) || inCart.has(DiscogsCart.listingIdOf(l)) ? `<em>${t(inCart.has(DiscogsCart.listingIdOf(l)) ? 'swap.have' : 'swap.fresh')}</em>` : ''}</span>
        <span>${formatPrice(l.priceVal, l.currency || store.seller.currency)}</span>
        ${want.id == null ? '' : `<button type="button" class="budget-swap__no" data-swap-out="${id}" data-swap-seller="${escapeHTML(seller)}" aria-label="${escapeHTML(t('swap.outAria', { title: want.title || '' }))}">${t('swap.out')}</button>`}</li>`;
  }).join('');
  return `<details class="budget-swap" data-swap-store="${escapeHTML(seller)}"${budgetSwap.open.has(seller) ? ' open' : ''}><summary>${t('swap.title')}</summary><ul>${rows}</ul></details>`;
}

// Las ofertas de ese disco que están en el carrito de Discogs.
function discardedInCart(releaseId) {
  const inCart = DiscogsCart.addedIds();
  return (state.allListings || []).filter(l => l && String(l.releaseId) === releaseId).map(DiscogsCart.listingIdOf).filter(id => id && inCart.has(id));
}

// trimming: el aviso de "tu carrito se pasa" ya propone sacarlos.
function budgetDiscardedHTML(discarded, trimming) {
  if (!discarded.length) return '';
  const title = (d) => `<b>${escapeHTML(swapWant(d.releaseId).title || '')}</b>`;
  const listed = discarded.filter(d => swapWant(d.releaseId).title);
  const inCart = trimming ? '' : listed.filter(d => discardedInCart(d.releaseId).length).map(d => `<p>${t('swap.inCart', { title: title(d) })}
      <button type="button" data-swap-uncart="${escapeHTML(d.releaseId)}"${cartTrim.progress ? ' disabled' : ''}>${t('trim.go', { n: 1 })}</button></p>`).join('');
  if (!listed.length) return '';
  return `<section class="budget-out">${inCart}
      <details data-swap-store=""${budgetSwap.open.has('') ? ' open' : ''}><summary>${t('swap.discarded', { n: listed.length })}</summary>
        <ul>${listed.map(d => `<li><span>${title(d)}</span><button type="button" data-swap-back="${escapeHTML(d.releaseId)}">${t('swap.back')}</button></li>`).join('')}</ul></details></section>`;
}

function discardFromBudget(btn) {
  const { swapOut: releaseId, swapSeller: seller } = btn.dataset;
  const index = Number(btn.closest('.budget-plan').dataset.plan);
  const row = [...btn.closest('ul').children].indexOf(btn.closest('li'));
  pinBudgetPlan(index, releaseId);
  saveBudgetSettings({ discarded: [...budgetSettings().discarded.filter(d => d.releaseId !== releaseId), { releaseId, seller }] });
  budgetSwap.open.add(seller);
  renderBudgetResults();
  // El foco va al que entró, o al mismo lugar de la lista: se puede seguir con el teclado.
  const buttons = document.querySelectorAll(`.budget-plan[data-plan="${index}"] [data-swap-seller="${CSS.escape(seller)}"]`);
  (document.querySelector(`.budget-plan[data-plan="${index}"] .is-fresh [data-swap-out]`) || buttons[Math.min(row, buttons.length - 1)])?.focus();
}

function restoreToBudget(releaseId) {
  const { discarded } = budgetSettings();
  const back = discarded.find(d => d.releaseId === releaseId);
  if (budgetSwap.pin && back) budgetSwap.pin.keep.push(back);
  const rest = discarded.filter(d => d !== back);
  if (!rest.length) budgetSwap.pin = null; // sin descartados vuelve la compra original
  saveBudgetSettings({ discarded: rest });
  renderBudgetResults();
}

document.addEventListener('click', (e) => {
  const out = e.target.closest('[data-swap-out]');
  if (out) { discardFromBudget(out); return; }
  const back = e.target.closest('[data-swap-back]');
  if (back) { restoreToBudget(back.dataset.swapBack); return; }
  const uncart = e.target.closest('[data-swap-uncart]');
  if (uncart) removeFromCart(discardedInCart(uncart.dataset.swapUncart));
});

// Antes de que record-choice.js redibuje: la compra que se está mirando queda fija, sin ese disco.
document.addEventListener('change', (e) => {
  const box = e.target.closest('.is-budget-pick [data-include-record]');
  if (!box || box.checked) return;
  pinBudgetPlan(budgetSwap.viewing, box.dataset.includeRecord);
  setTimeout(() => {
    const plan = budgetUI.plans[budgetSwap.viewing];
    if (!plan || !plan.adjusted) return;
    const names = [...plan.fresh].map(id => swapWant(id).title).filter(Boolean);
    showToast(names.length ? t('swap.toast', { names: new Intl.ListFormat(I18n.lang).format(names) }) : t('swap.none', { n: plan.searched }), 'info', 7000);
  }, 0);
}, true);

// Qué listas dejó abiertas, para que sigan así al redibujar ("toggle" no sube: se escucha en captura).
document.addEventListener('toggle', (e) => {
  if (!e.target.matches || !e.target.matches('[data-swap-store]') || !e.target.isConnected) return;
  budgetSwap.open[e.target.open ? 'add' : 'delete'](e.target.dataset.swapStore);
}, true);
