/**
 * Vinyl Stock Manager • Pestañas de orden (js/ui/sort-tabs.js)
 * "Más discos / Más barato por disco / Mejor calificación" arriba del listado, cada una con el mejor valor que vas a
 * encontrar. Son otra forma de elegir #sort-by, que sigue siendo quien manda (y tiene además "Envío gratis").
 */

function sortTabsHTML(sellers) {
  const listingsOf = s => s.displayListings || s.listings || [];
  const best = (criteria) => FilterEngine.sortSellers(sellers, criteria, CURRENCY_MAP)[0];
  const count = best('matches-desc'), cheap = best('price-asc'), rating = best('rating-desc');
  const tab = (value, label, detail) => `
      <button type="button" class="sort-tab" data-sort-tab="${value}" aria-pressed="${sortBy.value === value}">
        <span>${label}</span><strong>${detail}</strong>
      </button>`;
  return tab('matches-desc', t('sort.count'), t('sort.countBest', { n: listingsOf(count).length, amount: formatPrice(count.totalPrice, count.currency) }))
    + tab('price-asc', t('sort.cheap'), t('sort.cheapBest', { amount: formatPrice(cheap.totalPrice / Math.max(listingsOf(cheap).length, 1), cheap.currency) }))
    + tab('rating-desc', t('sort.rating'), `${escapeHTML(String(rating.rating))}%`);
}

function renderSortTabs(sellers) {
  const root = document.getElementById('sort-tabs');
  if (root) root.innerHTML = sellers.length ? sortTabsHTML(sellers) : '';
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-sort-tab]');
  if (!btn || sortBy.value === btn.dataset.sortTab) return;
  const value = btn.dataset.sortTab;
  sortBy.value = value;
  sortBy.dispatchEvent(new Event('change', { bubbles: true }));
  const again = document.querySelector(`[data-sort-tab="${value}"]`);
  if (again) again.focus({ preventScroll: true });
});
