/**
 * Quién vende este disco (js/ui/inspector-sellers.js): sección del detalle con todas las copias del último análisis,
 * de la más barata a la más cara contando el envío de ese disco solo. Las tiendas que no envían a tu país van al final.
 * Cada copia se puede agregar al carrito, abrir en Discogs o ver con el resto de los discos de su tienda.
 */
const INSPECTOR_SELLERS_SHOWN = 5;

function inspectorCopies(releaseId) {
  const byName = new Map((state.groupedSellers || []).map(s => [s.name, s]));
  const country = resolveBuyerCountry();
  return (state.allListings || []).filter(l => l && l.sellerName && String(l.releaseId) === String(releaseId)).map(listing => {
    const seller = byName.get(listing.sellerName) || { name: listing.sellerName, currency: listing.currency, shipsFrom: listing.shipsFrom, listings: [listing] };
    const shipping = calculateSellerShipping(seller, [listing]);
    const policy = resolveSellerShippingPolicy(seller, country);
    return { listing, seller, shipping, noShips: Boolean(policy) && shippingPolicyState(policy, country) === 'no_ships',
      totalUSD: ((Number(listing.priceVal) || 0) + shipping) * CurrencyService.getCurrencyRate(listing.currency || seller.currency) };
  }).sort((a, b) => a.noShips - b.noShips || a.totalUSD - b.totalUSD);
}

function inspectorSellerRowHTML({ listing, seller, shipping, noShips, totalUSD }, currentId) {
  const name = escapeHTML(seller.name);
  const currency = listing.currency || seller.currency;
  const approx = shipping >= 0.005 && !isShippingExact(seller, [listing]) ? '≈ ' : '';
  const shipText = noShips ? t('ship.noShips', { country: escapeHTML(shippingCountryLabel(resolveBuyerCountry())) })
    : shipping < 0.005 ? t('budget.store.freeShipping') : approx + t('budget.store.shipping', { amount: formatPrice(shipping, currency) });
  const current = currentId && String(listing.listingId) === String(currentId);
  return `<li class="sellers-box__row${noShips ? ' is-off' : ''}">
      ${shopMarkHTML(seller.name)}
      <div class="sellers-box__who">
        <button type="button" data-inspector-shop="${name}" data-tooltip="${escapeHTML(t('inspector.goToShop'))}" data-tooltip-pos="top">${name}</button>${current ? `<span class="shop-tag">${t('inspector.thisCopy')}</span>` : ''}
        <span>${escapeHTML(I18n.countryName(listing.shipsFrom || seller.shipsFrom || ''))}</span>
        <span class="sellers-box__grades">${renderGoldmineTag((listing.mediaCondition || '').toUpperCase(), false)}${renderGoldmineTag((listing.sleeveCondition || '').toUpperCase(), true)}</span>
      </div>
      <div class="sellers-box__cost"><strong>${noShips ? formatPrice(listing.priceVal, currency) : approx + formatPrice(totalUSD, 'USD')}</strong>
        <span>${noShips ? shipText : `${formatPrice(listing.priceVal, currency)} + ${shipText}`}</span></div>
      <div class="sellers-box__acts">${noShips ? '' : cartButtonHTML([listing], seller.name, 'icon')}
        <a class="shop-act" href="${escapeHTML(discogsOfferUrl(listing))}" target="_blank" rel="noreferrer" aria-label="${escapeHTML(t('inspector.openOffer', { seller: seller.name }))}"><span class="material-symbols-outlined" aria-hidden="true">open_in_new</span></a></div>
    </li>`;
}

function showInspectorSellers(releaseId, listing) {
  const box = document.getElementById('inspector-sellers');
  box.hidden = !(state.allListings || []).length; // sin un análisis no se sabe quién lo vende
  if (box.hidden) return;
  const copies = inspectorCopies(releaseId);
  const rows = copies.map(c => inspectorSellerRowHTML(c, listing && listing.listingId));
  const rest = rows.length - INSPECTOR_SELLERS_SHOWN;
  box.querySelector('.sellers-box__count').textContent = copies.length
    ? t('inspector.sellersCount', { n: copies.length, shops: I18n.formatNumber(new Set(copies.map(c => c.seller.name)).size) }) : '';
  box.querySelector('.sellers-box__body').innerHTML = !rows.length ? `<p>${t('inspector.noSellers')}</p>`
    : `<ul>${rows.slice(0, INSPECTOR_SELLERS_SHOWN).join('')}</ul>${rest > 0
      ? `<details><summary>${t('inspector.moreSellers', { n: rest })}</summary><ul>${rows.slice(INSPECTOR_SELLERS_SHOWN).join('')}</ul></details>` : ''}`;
}

// "Ver la tienda": cierra el detalle y va a su tarjeta. Si tus filtros la esconden, se dice en vez de no hacer nada.
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-inspector-shop]');
  if (!btn) return;
  const name = btn.dataset.inspectorShop;
  if (!(state.visibleSellers || []).some(s => s.name === name)) { showToast(t('inspector.shopHidden', { seller: name }), 'info', 5000); return; }
  closeQuickInspector();
  if (currentAppView !== 'results-sellers') navigateToView('results-sellers');
  switchTab('sellers', true);
  scrollToSellerCard(name);
});
