/**
 * Vinyl Stock Manager • Pestañas de orden (js/ui/sort-tabs.js)
 * "Más discos / Más barato por disco / Mejor calificación" arriba del listado, cada una con el mejor valor que vas a
 * encontrar; con el filtro Envío gratis, también ese orden. Guardan lo elegido en #sort-by, que no se ve.
 */

function sortTabsHTML(sellers) {
  const countOf = s => FilterEngine.buyable(s).length;
  const cost = (s, amount) => costText(amount, s.currency, isShippingEstimated(s, FilterEngine.buyable(s)));
  const best = (criteria) => FilterEngine.sortSellers(sellers, criteria, CURRENCY_MAP)[0];
  const count = best('matches-desc'), cheap = best('price-asc'), rating = best('rating-desc');
  const tab = (value, label, detail) => `
      <button type="button" class="sort-tab" data-sort-tab="${value}" aria-pressed="${sortBy.value === value}">
        <span>${label}</span><strong>${detail}</strong>
      </button>`;
  return tab('matches-desc', t('sort.count'), t('sort.countBest', { n: countOf(count), amount: cost(count, count.totalPrice) }))
    + tab('price-asc', t('sort.cheap'), t('sort.cheapBest', { amount: cost(cheap, cheap.totalPrice / Math.max(countOf(cheap), 1)) }))
    + tab('rating-desc', t('sort.rating'), rating.rating == null ? shopRatingText(rating) : `${rating.rating}%`)
    + (sortBy.querySelector('option[value="free-unlocked"]').hidden ? '' : tab('free-unlocked', t('sort.free'),
      t('sort.freeBest', { n: sellers.filter(s => FilterEngine.freeShippingGapUSD(s, CURRENCY_MAP) === 0).length })));
}

// Buscando un disco o con "Gangas", "Lote" puede esconder tiendas que lo tienen: se dice cuántas y se ofrecen.
function renderLotNotice(hidden, lot, bargains) {
  const root = document.getElementById('lot-notice');
  root.hidden = hidden === 0;
  root.innerHTML = hidden ? `${t(bargains ? 'results.lotHiddenBargains' : 'results.lotHidden', { n: hidden, lot })} <button type="button" data-show-lot>${t('results.lotShow', { n: hidden })}</button>` : '';
}

// Tiendas que quedan afuera solo porque no se sabe su calificación: se dice cuántas y se ofrecen.
function renderRatingNotice(hidden) {
  const root = document.getElementById('rating-notice');
  root.hidden = hidden === 0;
  root.innerHTML = hidden ? `${t('results.ratingHidden', { n: hidden })} <button type="button" data-show-any-rating>${t('results.ratingShow')}</button>` : '';
}

function renderSortTabs(sellers) {
  const root = document.getElementById('sort-tabs');
  if (root) root.innerHTML = sellers.length ? sortTabsHTML(sellers) : '';
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-show-lot]')) {
    filterMinMatches.value = '1';
    filterMinMatches.dispatchEvent(new Event('change', { bubbles: true }));
    return;
  }
  if (e.target.closest('[data-show-any-rating]')) {
    filterRating.value = '0';
    filterRating.dispatchEvent(new Event('change', { bubbles: true }));
    return;
  }
  const btn = e.target.closest('[data-sort-tab]');
  if (!btn || sortBy.value === btn.dataset.sortTab) return;
  const value = btn.dataset.sortTab;
  sortBy.value = value;
  sortBy.dispatchEvent(new Event('change', { bubbles: true }));
  const again = document.querySelector(`[data-sort-tab="${value}"]`);
  if (again) again.focus({ preventScroll: true });
});
