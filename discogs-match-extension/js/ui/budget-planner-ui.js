/**
 * Vinyl Stock Manager • Presupuesto (js/ui/budget-planner-ui.js)
 * "¿Cuánto querés gastar?" en "Dónde te conviene comprar" (#budget-planner en dashboard.html), con dos selectores:
 * qué priorizar (más discos / favoritos ★ / mejores precios) y tiendas (una sola / combinar). Con un monto,
 * BudgetPlanner (js/domain/budget-planner.js) arma hasta 3 compras que entran con el envío incluido; cada una
 * muestra sus discos por tienda y "Al carrito". Con "Combinar" no hay tope de tiendas: de a muchas, se ven las
 * primeras BUDGET_STORES_SHOWN y el resto con "Ver las otras". renderSmartPurchase (optimizer.js) le pasa las tiendas que pasan
 * los filtros. Lo elegido se guarda en localStorage (monto con su moneda). Estilos: budget.css.
 * "Ver la tienda" abre la tienda en el listado con los discos de esa compra primero y resaltados.
 */

const BUDGET_STORAGE_KEY = 'vsm_budget';
const BUDGET_DEFAULTS = { amount: null, currency: null, priority: 'count', stores: 1, discarded: [], ignoreCart: false };
const budgetUI = { sellers: [], targetReleases: [], timer: null, plans: [] };
// Una compra con muchas tiendas muestra primero las que más discos ponen; el resto, con "Ver las otras".
const BUDGET_STORES_SHOWN = 5;

function budgetSettings() {
  try { return Object.assign({}, BUDGET_DEFAULTS, JSON.parse(localStorage.getItem(BUDGET_STORAGE_KEY) || '{}')); }
  catch (e) { return Object.assign({}, BUDGET_DEFAULTS); }
}

function saveBudgetSettings(patch) {
  const next = Object.assign(budgetSettings(), patch);
  try { localStorage.setItem(BUDGET_STORAGE_KEY, JSON.stringify(next)); } catch (e) {}
  return next;
}

// El presupuesto va en la moneda en que se muestran los precios ("original" no es una moneda: USD; sin
// cotización real de la moneda elegida tampoco, porque no se puede convertir sin inventar el valor).
function budgetCurrency() {
  const shown = (typeof appStore !== 'undefined' && appStore.get('displayCurrency')) || state.displayCurrency || 'USD';
  return shown !== 'original' && CURRENCY_MAP[shown] && currencyService.hasLiveRate(shown) ? shown : 'USD';
}

// El monto guardado, pasado a la moneda de ahora si cambió.
function budgetAmount(settings, currency) {
  if (!(settings.amount > 0)) return null;
  if (!settings.currency || settings.currency === currency) return settings.amount;
  return Math.round(CurrencyService.convertPrice(settings.amount, settings.currency, currency));
}

function budgetDealOf(listing, priceUSD) {
  const cmp = SalesHistory.compare(priceUSD, cachedSalesSummary(listing.releaseId));
  return cmp ? cmp.diff : null;
}

function budgetBarHTML(settings) {
  const currency = budgetCurrency();
  const amount = budgetAmount(settings, currency);
  const seg = (group, value, label, tip) => `
        <button type="button" class="budget-seg__btn" data-budget-${group}="${value}" aria-pressed="${String(settings[group]) === String(value)}" data-tooltip="${escapeHTML(tip)}" data-tooltip-pos="top">${label}</button>`;
  return `
    <div class="budget-bar">
      <label class="budget-bar__field" for="budget-amount">
        <span class="budget-bar__label">${t('budget.label')}</span>
        <span class="budget-bar__input">
          <span class="budget-bar__currency">${escapeHTML(CURRENCY_MAP[currency].symbol)}</span>
          <input id="budget-amount" type="text" inputmode="decimal" autocomplete="off" spellcheck="false"
            placeholder="${escapeHTML(t('budget.placeholder'))}" value="${amount ? escapeHTML(I18n.formatNumber(amount)) : ''}">
          <button type="button" class="budget-bar__clear" data-budget-clear aria-label="${escapeHTML(t('budget.clear'))}"${amount ? '' : ' hidden'}>
            <span class="material-symbols-outlined" aria-hidden="true">close</span>
          </button>
        </span>
      </label>
      <div class="budget-seg" role="group" aria-label="${escapeHTML(t('budget.priority'))}">
        <span class="budget-seg__title">${t('budget.priority')}</span>
        <div class="budget-seg__btns">${seg('priority', 'count', t('budget.p.count'), t('budget.p.countTip'))}${seg('priority', 'favorites', '★ ' + t('budget.p.favorites'), t('budget.p.favoritesTip'))}${seg('priority', 'deals', t('budget.p.deals'), t('budget.p.dealsTip'))}
        </div>
      </div>
      <div class="budget-seg" role="group" aria-label="${escapeHTML(t('budget.stores'))}">
        <span class="budget-seg__title">${t('budget.stores')}</span>
        <div class="budget-seg__btns">${seg('stores', 1, t('budget.s.one'), t('budget.s.oneTip'))}${seg('stores', 3, t('budget.s.combo'), t('budget.s.comboTip'))}
        </div>
      </div>
    </div>
    <div class="budget-results" aria-live="polite"></div>`;
}

// taken: los discos de toda la compra (para no proponer uno que ya viene de otra tienda).
const planReleases = (plan) => plan.stores.flatMap(s => s.listings.map(l => String(l.releaseId)));

function budgetStoreHTML(store, taken, plan = {}) {
  const seller = store.seller;
  const shipping = store.shippingUSD < 0.005 ? t('budget.store.freeShipping') : t('budget.store.shipping', { amount: formatPrice(store.shippingUSD, 'USD') });
  const gallery = buildSmartPurchaseGalleryHtml({ name: seller.name, listings: store.listings }, SMART_PURCHASE_GALLERY_THEMES.blue, 8);
  return `
        <div class="budget-store shop-tone-${shopTone(seller.name)}" data-seller="${escapeHTML(seller.name)}" data-picks="${escapeHTML(store.listings.map(l => l.listingId || '').join(','))}" data-releases="${escapeHTML(store.listings.map(l => l.releaseId).join(','))}">
          <div class="budget-store__top">
            <div class="budget-store__name">
              ${shopMarkHTML(seller.name)}<strong>${escapeHTML(seller.name)}</strong>
              <span class="budget-store__meta">${[t('budget.plan.records', { n: store.listings.length }), seller.shipsFrom && escapeHTML(I18n.countryName(seller.shipsFrom))].filter(Boolean).join(', ')}</span>
            </div>
            <div class="budget-store__sum">${formatPrice(store.subtotalUSD, 'USD')} + ${shipping}${store.taxUSD >= 0.005 ? ' + ' + t('budget.store.tax', { amount: formatPrice(store.taxUSD, 'USD') }) : ''} = <strong>${formatPrice(store.totalUSD, 'USD')}</strong>${store.shippingUSD < 0.005 ? '' : shippingNoteHTML(seller, store.listings)}${cartOrderLineHTML(seller, store.listings)}</div>
          </div>
          ${freeShippingGapHTML(seller, store.listings, taken)}
          <div class="budget-store__covers">${gallery}</div>
          ${budgetSwapListHTML(store, plan)}
          <div class="budget-store__actions smart-actions">
            ${budgetUI.sellers.some(s => s.name === seller.name) ? `<button type="button" class="budget-store__see" data-scroll-to="${escapeHTML(seller.name)}">
              <span class="material-symbols-outlined" aria-hidden="true">inventory_2</span>${t('budget.store.see')}
            </button>` : ''}
            ${cartButtonHTML(store.listings, seller.name)}
          </div>
        </div>`;
}

// Tiendas de una compra: las primeras, y las demás detrás de un botón (se dibujan al abrirlo).
function budgetPlanStoresHTML(plan, index) {
  const shown = plan.stores.slice(0, BUDGET_STORES_SHOWN).map(s => budgetStoreHTML(s, planReleases(plan), plan)).join('');
  const rest = plan.stores.length - BUDGET_STORES_SHOWN;
  if (rest <= 0) return shown;
  return shown + `
        <button type="button" class="budget-plan__more" data-budget-more="${index}">
          <span class="material-symbols-outlined" aria-hidden="true">expand_more</span>${t('budget.plan.moreStores', { n: rest })}
        </button>`;
}

function budgetPlanHTML(plan, index, budgetUSD, available) {
  const pct = Math.min(100, Math.round((plan.totalUSD / budgetUSD) * 100));
  // Si algún envío es estimado, lo que sobra también: no se afirma que entra (envío gratis o exacto = dato real).
  const estimated = plan.stores.some(s => s.shippingUSD >= 0.005 && !isShippingExact(s.seller, s.listings));
  const left = formatPrice(Math.max(budgetUSD - plan.totalUSD, 0), 'USD');
  // Si ya están todos los discos que se consiguen, lo que sobra no se puede gastar en más.
  const allIn = new Set(planReleases(plan).filter(id => available.has(id))).size >= available.size;
  const facts = [];
  if (plan.favorites) facts.push(t('budget.plan.favorites', { n: plan.favorites }));
  if (plan.savingsUSD >= 0.5) facts.push(t('budget.plan.savings', { amount: formatPrice(plan.savingsUSD, 'USD') }));
  if (plan.stores.length > 1) facts.push(t('budget.plan.stores', { n: plan.stores.length }));
  if (allIn) facts.push(t('budget.plan.allIn'));
  return `
      <article class="budget-plan${index === 0 ? ' is-best' : ''}" style="--i:${index}" data-plan="${index}"${estimated ? ' data-estimated' : ''}>
        <header class="budget-plan__head">
          <span class="budget-plan__rank">${index + 1}</span>
          <div class="budget-plan__headline">
            <strong>${t('budget.plan.records', { n: plan.count })}</strong>
            ${plan.adjusted || index === 0 ? `<span class="budget-plan__badge">${t(plan.adjusted ? 'swap.badge' : 'budget.plan.best')}</span>` : ''}
            ${plan.freeShipping ? `<span class="budget-plan__badge is-free">${t('budget.plan.freeShipping')}</span>` : ''}
            ${facts.length ? `<span class="budget-plan__facts">${facts.join(' · ')}</span>` : ''}
          </div>
          <div class="budget-plan__total">
            <strong>${estimated ? '≈ ' : ''}${formatPrice(plan.totalUSD, 'USD')}</strong>
            ${estimated
              ? `<span class="is-estimate" data-tooltip="${escapeHTML(t('budget.plan.estTip'))}" data-tooltip-pos="left">${t('budget.plan.leftEst', { amount: left })}</span>`
              : `<span>${t('budget.plan.left', { amount: left })}</span>`}
          </div>
        </header>
        <div class="budget-plan__meter" role="img" aria-label="${escapeHTML(t('budget.plan.meter', { pct }))}"><span style="width:${pct}%"></span></div>
        ${!allIn && (plan.adjusted ? !plan.fresh.size : !plan.added) ? `<p class="budget-note">${t('swap.none', { n: plan.searched || plan.stores.length })}</p>` : ''}
        <div class="budget-plan__stores">${budgetPlanStoresHTML(plan, index)}</div>
      </article>`;
}

function renderBudgetResults() {
  const root = document.getElementById('budget-planner');
  if (!root) return;
  const box = root.querySelector('.budget-results');
  const settings = budgetSettings();
  const currency = budgetCurrency();
  const amount = budgetAmount(settings, currency);
  const input = root.querySelector('#budget-amount');
  const invalid = input.value.trim() !== '' && BudgetPlanner.parseAmount(input.value) === null;
  input.setAttribute('aria-invalid', String(invalid));
  root.querySelector('[data-budget-clear]').hidden = !amount && !invalid;
  root.classList.toggle('has-budget', !!amount);
  if (invalid) { box.innerHTML = `<p class="budget-note is-error">${t('budget.invalid')}</p>`; return; }
  if (!amount) { box.innerHTML = `<p class="budget-note">${t('budget.hint')}</p>`; return; }

  const budgetUSD = amount * CurrencyService.getCurrencyRate(currency);
  const all = new Set(budgetUI.targetReleases.map(String));
  const discarded = new Set(settings.discarded.map(d => d.releaseId));
  const target = new Set([...all].filter(id => !discarded.has(id)));
  const sellers = budgetUI.sellers.map(s => ({ ...s, listings: (s.listings || []).filter(l => target.has(String(l.releaseId))) }));
  const favorites = (state.wants || []).filter(w => w.isPriority && target.has(String(w.id))).map(w => w.id);
  const cartOrders = budgetCartOrders(settings);
  const args = {
    sellers, held: budgetHeld(cartOrders, sellers), favorites, budgetUSD, priority: settings.priority, maxSellers: Number(settings.stores) || 1,
    shippingOf: budgetShippingOf(cartOrders),
    rateOf: (code) => CurrencyService.getCurrencyRate(code),
    dealOf: budgetDealOf
  };
  const plans = withBudgetPin(BudgetPlanner.plan(args), args, settings);

  const notes = [];
  if (settings.priority === 'favorites' && favorites.length === 0) notes.push(t('budget.noFavorites'));
  if (settings.priority === 'deals') {
    const withSales = [...target].filter(id => cachedSalesSummary(id)).length;
    if (withSales < target.size / 2) notes.push(t('budget.fewSales', { n: withSales, total: target.size }));
  }
  const trimHTML = cartTrimHTML(budgetUSD, settings.discarded);
  const notesHTML = budgetDiscardedHTML(settings.discarded, Boolean(trimHTML)) + trimHTML + budgetCartNoteHTML(settings, cartOrders) + notes.map(n => `<p class="budget-note">${escapeHTML(n)}</p>`).join('');

  if (!plans.length) {
    // Con el carrito contado, no hay compra solo si el carrito ya se pasa: lo dice cartTrimHTML.
    if (cartOrders.length) { box.innerHTML = notesHTML; return; }
    const min = BudgetPlanner.cheapestEntryUSD(args);
    box.innerHTML = notesHTML + `<p class="budget-note is-empty">${min ? t('budget.none', { amount: formatPrice(min, 'USD') }) : t('budget.noneAtAll')}</p>`;
    return;
  }
  const available = new Set(budgetUI.sellers.flatMap(s => (s.listings || []).map(l => String(l.releaseId))).filter(id => all.has(id)));
  budgetUI.plans = plans;
  // La mejor, abierta; las otras, plegadas (si las tenías abiertas, siguen así al redibujar).
  const [best, ...others] = plans.map((p, i) => budgetPlanHTML(p, i, budgetUSD, available));
  const open = box.querySelector('.budget-others')?.open ? ' open' : '';
  box.innerHTML = notesHTML + `<div class="budget-plans">${best}${others.length
    ? `<details class="budget-others"${open}><summary>${t('budget.others', { n: others.length })}</summary>${others.join('')}</details>` : ''}</div>`;
  // Las tiendas a la vista necesitan su tabla de envío (al llegar, se recalcula y se redibuja). Las que están
  // detrás de "Ver las otras" se piden al abrirlas: no se consulta por cientos de tiendas que nadie mira.
  requestSellerShippingPolicies(plans.flatMap(p => p.stores.slice(0, BUDGET_STORES_SHOWN).map(s => s.seller.name)));
}

function bindBudgetPlanner(root) {
  const apply = () => {
    const input = root.querySelector('#budget-amount');
    saveBudgetSettings({ amount: BudgetPlanner.parseAmount(input.value), currency: budgetCurrency() });
    renderBudgetResults();
  };
  root.addEventListener('input', (e) => {
    if (e.target.id !== 'budget-amount') return;
    clearTimeout(budgetUI.timer);
    budgetUI.timer = setTimeout(apply, 350);
  });
  root.addEventListener('keydown', (e) => {
    if (e.target.id === 'budget-amount' && e.key === 'Enter') { clearTimeout(budgetUI.timer); apply(); }
  });
  root.addEventListener('focusout', (e) => {
    if (e.target.id !== 'budget-amount') return;
    const n = BudgetPlanner.parseAmount(e.target.value);
    if (n) e.target.value = I18n.formatNumber(n);
  });
  root.addEventListener('click', (e) => {
    const seg = e.target.closest('[data-budget-priority], [data-budget-stores]');
    if (seg) {
      const group = seg.dataset.budgetPriority ? 'priority' : 'stores';
      const value = group === 'priority' ? seg.dataset.budgetPriority : Number(seg.dataset.budgetStores);
      saveBudgetSettings({ [group]: value });
      seg.parentElement.querySelectorAll('.budget-seg__btn').forEach(b => b.setAttribute('aria-pressed', String(b === seg)));
      renderBudgetResults();
      return;
    }
    const more = e.target.closest('[data-budget-more]');
    if (more) {
      const plan = budgetUI.plans[Number(more.dataset.budgetMore)];
      if (!plan) return;
      const rest = plan.stores.slice(BUDGET_STORES_SHOWN);
      more.insertAdjacentHTML('beforebegin', rest.map(s => budgetStoreHTML(s, planReleases(plan), plan)).join(''));
      more.remove();
      requestSellerShippingPolicies(rest.map(s => s.seller.name));
      return;
    }
    if (e.target.closest('[data-budget-clear]')) {
      clearTimeout(budgetUI.timer);
      const input = root.querySelector('#budget-amount');
      input.value = '';
      saveBudgetSettings({ amount: null });
      renderBudgetResults();
      input.focus();
      return;
    }
    const shop = e.target.closest('[data-scroll-to]');
    if (shop) {
      e.preventDefault();
      const store = shop.closest('.budget-store');
      if (store) budgetSwap.viewing = Number(store.closest('.budget-plan').dataset.plan);
      if (store) showBudgetPicks(store.dataset.seller, store.dataset.picks.split(','), store.dataset.releases.split(','), store.closest('[data-estimated]') !== null);
      else scrollToSellerCard(shop.dataset.scrollTo);
    }
  });
}

// Abre la tienda en el listado y pone primero, resaltados, los discos de la compra (para escucharlos rápido).
// Las filas van de a 10 por página (renderers.js): se reordenan, se renumeran las páginas y se vuelve a la 1.
// El resaltado dura hasta que el listado se vuelve a dibujar (otro filtro u orden).
// estimated: el plan tiene envíos estimados, así que "entra en tu presupuesto" tampoco es seguro.
function showBudgetPicks(sellerName, listingIds, releaseIds, estimated = false) {
  expandSellerCard(sellerName);
  const card = document.getElementById('seller-card-' + sellerName);
  if (!card) return;
  document.querySelectorAll('.seller-listing-row.is-budget-pick').forEach(r => r.classList.remove('is-budget-pick'));
  const rows = [...card.querySelectorAll(`.seller-listing-row[data-seller="${CSS.escape(sellerName)}"]`)];
  const byListing = new Set(listingIds.filter(Boolean));
  const byRelease = new Set(releaseIds.map(String));
  const isPick = (row) => {
    const ref = row.querySelector('[data-release-id]');
    if (!ref) return false;
    return byListing.size ? byListing.has(ref.dataset.listingId) : byRelease.has(ref.dataset.releaseId);
  };
  const picks = rows.filter(isPick);
  if (!picks.length) { scrollToSellerCard(sellerName); return; }
  const parent = rows[0].parentElement;
  const anchor = rows[0];
  picks.forEach(row => parent.insertBefore(row, anchor));
  [...card.querySelectorAll(`.seller-listing-row[data-seller="${CSS.escape(sellerName)}"]`)].forEach((row, i) => {
    const page = Math.floor(i / 10) + 1;
    row.setAttribute('data-page', page);
    row.style.display = page === 1 ? '' : 'none';
  });
  goToSellerPage(sellerName, 1);
  picks.forEach(row => {
    row.dataset.budgetLabel = t(estimated ? 'budget.pickTagEst' : 'budget.pickTag');
    row.classList.remove('is-budget-pick');
    void row.offsetWidth;
    row.classList.add('is-budget-pick');
  });
  picks[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// La barra se arma una vez (si no, se perdería lo que se está escribiendo); se rehace si cambia la moneda o el idioma.
function ensureBudgetBar(root) {
  const signature = `${budgetCurrency()}|${t('budget.label')}`;
  if (root.dataset.signature === signature) return;
  root.dataset.signature = signature;
  root.innerHTML = budgetBarHTML(budgetSettings());
  if (!root.dataset.bound) { bindBudgetPlanner(root); root.dataset.bound = '1'; }
}

// Lo llama renderSmartPurchase con las tiendas que pasan los filtros y los discos a considerar.
function updateBudgetPlanner(visibleSellers, targetReleases) {
  const root = document.getElementById('budget-planner');
  if (!root) return;
  budgetUI.sellers = visibleSellers || [];
  budgetUI.targetReleases = targetReleases || [];
  root.hidden = budgetUI.sellers.length === 0;
  if (root.hidden) return;
  ensureBudgetBar(root);
  renderBudgetResults();
}

document.addEventListener('vsm:language-change', () => {
  const root = document.getElementById('budget-planner');
  if (root && !root.hidden) updateBudgetPlanner(budgetUI.sellers, budgetUI.targetReleases);
});
