/**
 * Vinyl Stock Manager • Los discos de tu presupuesto en el listado (js/ui/budget-picks.js)
 * "Ver la tienda" (budget-planner-ui.js) abre la tienda y pone primero, marcados "En tu presupuesto", los discos de esa
 * compra ("En tu carrito" el que ya agregaste). La marca sigue a la compra: queda al redibujar el listado (llegan envíos,
 * cotización o carrito), cambia si la compra cambia y se va cuando esos discos ya no entran. Las filas las dibuja
 * shop-rows.js con budgetPicksFirst y budgetPickMark. Estilos: budget.css.
 */

// keys: publicaciones marcadas. estimated: la compra tiene envíos estimados, así que "entra" tampoco es seguro.
// first: van primero (hasta que ordenás una columna). settings: el último presupuesto con el que entraban.
const budgetPicks = { seller: null, keys: new Set(), estimated: false, first: true, settings: '' };

const budgetPickKey = (listingId, releaseId) => String(listingId || 'r' + releaseId);
const isBudgetPick = (sellerName, listing) => budgetPicks.seller === sellerName && budgetPicks.keys.has(budgetPickKey(listing.listingId, listing.releaseId));
// Si esa copia ya está en tu carrito de Discogs, lo dice (inCart: DiscogsCart.addedIds()).
const budgetPickLabel = (listing, inCart) => t(inCart.has(DiscogsCart.listingIdOf(listing)) ? 'budget.pickTagCart' : budgetPicks.estimated ? 'budget.pickTagEst' : 'budget.pickTag');

function setBudgetPicks(store, plan) {
  budgetPicks.keys = new Set(store.listings.map(l => budgetPickKey(l.listingId, l.releaseId)));
  budgetPicks.estimated = isBudgetPlanEstimated(plan);
  budgetPicks.settings = swapPinKey(budgetSettings());
}

function budgetPicksFirst(sellerName, listings) {
  if (budgetPicks.seller !== sellerName || !budgetPicks.first) return listings;
  const picked = (l) => isBudgetPick(sellerName, l);
  return [...listings.filter(picked), ...listings.filter(l => !picked(l))];
}

// Clase y rótulo de la fila de un disco de la compra.
const budgetPickMark = (sellerName, listing) => isBudgetPick(sellerName, listing)
  ? { className: ' is-budget-pick', attrs: ` data-budget-label="${escapeHTML(budgetPickLabel(listing, DiscogsCart.addedIds()))}"` } : { className: '', attrs: '' };

const sellerRows = (sellerName) => [...document.querySelectorAll(`.seller-listing-row[data-seller="${CSS.escape(sellerName)}"]`)];

// Pone al día la marca en las filas ya dibujadas, sin moverlas. Devuelve las marcadas.
function paintBudgetPicks() {
  document.querySelectorAll('.seller-listing-row.is-budget-pick').forEach(row => row.classList.remove('is-budget-pick'));
  if (!budgetPicks.seller) return [];
  const inCart = DiscogsCart.addedIds();
  const rows = sellerRows(budgetPicks.seller).filter(row => {
    const ref = row.querySelector('[data-release-id]');
    return ref && budgetPicks.keys.has(budgetPickKey(ref.dataset.listingId, ref.dataset.releaseId));
  });
  rows.forEach(row => { row.dataset.budgetLabel = budgetPickLabel(row.querySelector('[data-release-id]').dataset, inCart); row.classList.add('is-budget-pick'); });
  return rows;
}

// Abre la tienda en el listado con los discos de esa compra primero y marcados (para escucharlos rápido).
// Las filas van de a 10 por página (renderers.js): se reordenan, se renumeran las páginas y se vuelve a la 1.
function showBudgetPicks(sellerName, planIndex) {
  const plan = budgetUI.plans[planIndex];
  budgetSwap.viewing = planIndex;
  Object.assign(budgetPicks, { seller: sellerName, first: true });
  setBudgetPicks(plan.stores.find(s => s.seller.name === sellerName), plan);
  expandSellerCard(sellerName);
  const picks = paintBudgetPicks();
  if (!picks.length) { scrollToSellerCard(sellerName); return; }
  picks[0].parentElement.prepend(...picks);
  sellerRows(sellerName).forEach((row, i) => row.setAttribute('data-page', Math.floor(i / 10) + 1));
  goToSellerPage(sellerName, 1);
  picks.forEach(row => {
    row.classList.remove('is-arriving');
    void row.offsetWidth;
    row.classList.add('is-arriving');
  });
  picks[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// Se volvieron a calcular las compras (sin argumentos: no hay ninguna). La marca pasa a la compra de ahora; si esa tienda ya
// no está entre las opciones, queda mientras esos discos sigan entrando.
function followBudgetPicks(plans = [], args = null) {
  const { seller } = budgetPicks;
  if (!seller) return;
  const storeIn = (plan) => plan && plan.stores.find(s => s.seller.name === seller);
  const index = storeIn(plans[budgetSwap.viewing]) ? budgetSwap.viewing : plans.findIndex(storeIn);
  if (index >= 0) {
    budgetSwap.viewing = index;
    setBudgetPicks(storeIn(plans[index]), plans[index]);
  } else if (args) {
    if (!isShopListed(seller)) return; // tus filtros la esconden: no hay filas que marcar
    budgetSwap.viewing = -1; // no es ninguna de las opciones: desmarcar un disco no busca reemplazo
    const sellers = args.sellers.filter(s => s.name === seller);
    const listings = sellers.flatMap(s => s.listings).filter(l => isBudgetPick(seller, l)); // sin los que sacaste vos
    const alone = listings.length ? BudgetPlanner.refill({ ...args, sellers, keep: listings.map(l => ({ seller, releaseId: l.releaseId })) }) : null;
    if (alone) setBudgetPicks({ listings }, alone);
    else forgetBudgetPicks(listings.length > 0);
  } else {
    forgetBudgetPicks(true);
  }
  paintBudgetPicks();
}

// Si el presupuesto es el mismo y no los sacaste vos, cambió el envío, la cotización o el carrito: se avisa.
function forgetBudgetPicks(notChosen) {
  if (notChosen && budgetPicks.settings === swapPinKey(budgetSettings())) showToast(t('budget.picksGone', { seller: budgetPicks.seller }), 'info', 7000);
  budgetPicks.seller = null;
}
