/**
 * Quién vende este disco (js/ui/inspector-sellers.js): sección del detalle con las copias con precio del último análisis,
 * de la más barata a la más cara contando el envío de ese disco solo. Las tiendas que no envían a tu país van al final.
 * Cada copia se puede agregar al carrito, abrir en Discogs o ver con el resto de los discos de su tienda.
 */
const INSPECTOR_SELLERS_SHOWN = 5;

function inspectorCopies(releaseId) {
  const byName = new Map((state.groupedSellers || []).map(s => [s.name, s]));
  const country = resolveBuyerCountry();
  return (state.allListings || []).filter(l => l && l.sellerName && ListingPrice.isUsable(l) && String(l.releaseId) === String(releaseId)).map(listing => {
    const seller = byName.get(listing.sellerName) || { name: listing.sellerName, currency: listing.currency, shipsFrom: listing.shipsFrom, rating: listing.rating, ratingCount: listing.ratingCount, listings: [listing] };
    const shipping = calculateSellerShipping(seller, [listing]);
    const policy = resolveSellerShippingPolicy(seller, country);
    return { listing, seller, shipping, noShips: Boolean(policy) && shippingPolicyState(policy, country) === 'no_ships',
      totalUSD: ((Number(listing.priceVal) || 0) + shipping) * CurrencyService.getCurrencyRate(listing.currency || seller.currency) };
  }).sort((a, b) => a.noShips - b.noShips || a.totalUSD - b.totalUSD);
}

// Cuánto sale mandar esa copia sola: "≈ $5 de envío", "envío gratis" o "No envía a Uruguay".
function inspectorShipping({ listing, seller, shipping, noShips }) {
  const estimated = isShippingEstimated(seller, [listing], shipping);
  const text = noShips ? t('ship.noShips', { country: shippingCountryLabel(resolveBuyerCountry()) })
    : shipping < 0.005 ? t('budget.store.freeShipping') : t('budget.store.shipping', { amount: costText(shipping, listing.currency || seller.currency, estimated) });
  return { estimated, text };
}

function inspectorSellerRowHTML(copy, currentId) {
  const { listing, seller, noShips, totalUSD } = copy;
  const name = escapeHTML(seller.name);
  const currency = listing.currency || seller.currency;
  const { estimated, text } = inspectorShipping(copy);
  const shipText = escapeHTML(text);
  const current = currentId && String(listing.listingId) === String(currentId);
  return `<li class="sellers-box__row${noShips ? ' is-off' : ''}">
      ${shopMarkHTML(seller.name)}
      <div class="sellers-box__who">
        <button type="button" data-inspector-shop="${name}" data-tooltip="${escapeHTML(t('inspector.goToShop'))}" data-tooltip-pos="top">${name}</button>${current ? `<span class="shop-tag">${t('inspector.thisCopy')}</span>` : ''}
        <span>${escapeHTML(I18n.countryName(listing.shipsFrom || seller.shipsFrom || ''))}</span>
        <span class="sellers-box__grades">${renderGoldmineTag((listing.mediaCondition || '').toUpperCase(), false)}${renderGoldmineTag((listing.sleeveCondition || '').toUpperCase(), true)}</span>
      </div>
      <div class="sellers-box__cost"><strong>${noShips ? formatPrice(listing.priceVal, currency) : costText(totalUSD, 'USD', estimated)}</strong>
        <span>${noShips ? shipText : `${formatPrice(listing.priceVal, currency)} + ${shipText}`}</span></div>
      <div class="sellers-box__acts">${noShips ? '' : cartButtonHTML([listing], seller.name, 'one-icon')}
        <a class="shop-act" href="${escapeHTML(discogsOfferUrl(listing))}" target="_blank" rel="noreferrer" aria-label="${escapeHTML(t('inspector.openOffer', { seller: seller.name }))}"><span class="material-symbols-outlined" aria-hidden="true">open_in_new</span></a></div>
    </li>`;
}

function showInspectorSellers(releaseId, listing) {
  const box = document.getElementById('inspector-sellers');
  box.hidden = !listing; // si nadie lo vende, lo dice inspector-copy.js
  if (box.hidden) return;
  const copies = inspectorCopies(releaseId);
  const rows = copies.map(c => inspectorSellerRowHTML(c, listing && listing.listingId));
  const rest = rows.length - INSPECTOR_SELLERS_SHOWN;
  const unread = state.allListings.filter(l => l && String(l.releaseId) === String(releaseId) && !ListingPrice.isUsable(l)).length;
  box.querySelector('.sellers-box__count').textContent = t('inspector.sellersCount', { n: copies.length, shops: I18n.formatNumber(new Set(copies.map(c => c.seller.name)).size) })
    + (unread ? t('inspector.sellersUnread', { n: unread }) : '');
  box.querySelector('.sellers-box__body').innerHTML = `<ul>${rows.slice(0, INSPECTOR_SELLERS_SHOWN).join('')}</ul>${rest > 0
      ? `<details><summary>${t('inspector.moreSellers', { n: rest })}</summary><ul>${rows.slice(INSPECTOR_SELLERS_SHOWN).join('')}</ul></details>` : ''}`;
}

// "Ver la tienda": cierra el detalle y va a su tarjeta. Si tus filtros la esconden, se dice en vez de no hacer nada.
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-inspector-shop]');
  if (!btn) return;
  const name = btn.dataset.inspectorShop;
  if (isShopListed(name)) closeQuickInspector({ point: false });
  goToShop(name);
});
