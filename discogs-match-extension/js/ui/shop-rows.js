/**
 * Vinyl Stock Manager • Los discos de una tienda abierta (js/ui/shop-rows.js)
 * Una fila por disco (la tapa se toca para escuchar; el título, entero, abre el detalle), los títulos de columna que
 * ordenan, las páginas y el pie con la cuenta: discos, envío y total. El envío se dice una sola vez, ahí, con si es
 * estimado o exacto. Lo que se hace con un disco solo (volver a leerlo, abrirlo en Discogs) está en su detalle.
 * La tarjeta la arma seller-card-renderer.js; el orden y las páginas, renderers.js. Estilos: shops.css.
 */
const SHOP_ROWS_COLUMNS = [['title', 'card.colRecord', 'card.sortTitleTip'], ['condition', 'card.colCond', 'card.sortCondTip'], ['price', 'card.colPrice', 'card.sortPriceTip']];

function shopRowsHeadHTML(seller) {
  const sort = state.sellerSort?.get(seller.name) || {};
  const name = escapeHTML(seller.name);
  const all = shownRecords(seller).length < 2 ? '' : `<label class="shop-rows__all" data-tooltip="${t('row.includeAllTip')}" data-tooltip-pos="top"><input type="checkbox" data-include-all data-seller="${name}" aria-label="${t('row.includeAllAria')}"/>${t('row.includeAll')}</label>`;
  return `<div class="shop-rows__head">${all}${SHOP_ROWS_COLUMNS.map(([col, label, tip]) => {
    const on = sort.col === col;
    return `<button type="button" class="btn-sort-col" data-seller="${name}" data-col="${col}" aria-pressed="${on}" data-tooltip="${t(tip)}" data-tooltip-pos="top">${t(label)}${on
      ? `<span class="material-symbols-outlined" aria-hidden="true">${sort.dir === 'asc' ? 'expand_less' : 'expand_more'}</span>` : ''}</button>`;
  }).join('')}</div>`;
}

function shopGradeHTML(cond, isSleeve) {
  const tip = cond ? goldmineDescription(cond, isSleeve) : t(isSleeve ? 'grade.noDataSleeve' : 'grade.noDataMedia');
  return `<span data-tooltip="${escapeHTML(tip)}" data-tooltip-pos="top">${t(isSleeve ? 'inspector.sleeve' : 'inspector.media')} ${cond
    ? `<b>${escapeHTML(goldmineShort(cond))}</b>` : t('common.noData').toLowerCase()}</span>`;
}

// Lo que hay de la tienda en tu carrito: disco → sus ofertas agregadas.
function shopCartCopies(seller) {
  const inCart = DiscogsCart.addedIds(), copies = new Map();
  if (!inCart.size) return copies;
  (seller.allCopies || seller.listings || []).forEach(l => {
    const id = DiscogsCart.listingIdOf(l), release = String(l.releaseId);
    if (inCart.has(id)) copies.set(release, [...(copies.get(release) || []), id]);
  });
  return copies;
}

// "En tu carrito" en la fila de esa copia; si lo que agregaste es otra copia del mismo disco, lo dice.
function rowCartTagHTML(copies, listing) {
  const ids = copies.get(String(listing.releaseId));
  if (!ids) return '';
  const same = ids.includes(DiscogsCart.listingIdOf(listing));
  return `<span class="shop-row__cart${same ? ' is-same' : ''}">${t(same ? 'budget.pickTagCart' : 'row.inCartOther')}</span>`;
}

// Cambió el carrito: pone al día la marca en las filas ya dibujadas.
function refreshRowCartTags() {
  const byName = new Map((state.groupedSellers || []).map(s => [s.name, s]));
  document.querySelectorAll('.shop-rows').forEach(shop => {
    const rows = [...shop.querySelectorAll('.seller-listing-row')], seller = rows.length && byName.get(rows[0].dataset.seller);
    if (!seller) return;
    const copies = shopCartCopies(seller);
    shop.querySelectorAll('.shop-row__cart').forEach(tag => tag.remove());
    if (copies.size) rows.forEach(row => row.querySelector('.shop-row__tags').insertAdjacentHTML('afterbegin', rowCartTagHTML(copies, row.querySelector('[data-action="inspect"]').dataset)));
  });
}

function shopRowHTML(listing, index, seller, priorityIds, searchQuery, cartCopies) {
  const want = (state.wants || []).find(w => String(w.id) === String(listing.releaseId)) || {};
  const artist = want.artist || listing.releaseArtist || listing.artist || t('wants.unknownArtist');
  const title = want.title || listing.releaseTitle || listing.title || t('wants.recordN', { id: listing.releaseId });
  const cover = escapeHTML(upgradeDiscogsImageUrl(want.image || want.cover || want.thumb || want.coverImage || want.cover_image || listing.image || '') || '');
  const isHit = Boolean(searchQuery && FilterEngine.listingMatchesSearch(listing, want, searchQuery));
  const text = (value) => isHit ? highlightQueryText(value, searchQuery) : escapeHTML(value);
  // El sello y el número de catálogo están en el detalle; acá, solo si son lo que se buscó.
  const label = isHit ? [want.label, want.catno].filter(Boolean).join(' ') : '';
  const byLine = [artist, want.year || listing.year, FilterEngine.splitByMatch(label, searchQuery).some(p => p.hit) && label].filter(Boolean).join(', ');
  const out = isRecordExcluded(seller, listing);
  const pick = budgetPickMark(seller.name, listing);
  const page = Math.floor(index / 10) + 1;
  const name = escapeHTML(seller.name), release = escapeHTML(String(listing.releaseId));
  return `
      <div class="seller-listing-row${isHit ? ' is-search-hit' : ''}${out ? ' is-out' : ''}${pick.className}" data-seller="${name}"${pick.attrs} data-page="${page}"${page > 1 ? ' style="display: none;"' : ''}>
        <input type="checkbox" ${out ? '' : 'checked=""'} data-include-record="${release}" aria-label="${escapeHTML(t('row.includeAria', { title }))}" data-tooltip="${t('row.includeTip')}" data-tooltip-pos="top"/>
        <button type="button" class="preview-btn shop-row__cover" data-preview-release="${release}" data-preview-title="${escapeHTML(title)}" data-preview-artist="${escapeHTML(artist)}" data-preview-cover="${cover}"
          aria-label="${escapeHTML(t('row.listenAria', { title }))}" data-tooltip="${t('row.listenTip')}" data-tooltip-pos="top">
          <span class="material-symbols-outlined shop-row__play">play_arrow</span>
          ${cover ? `<img alt="" referrerpolicy="no-referrer" src="${cover}" loading="lazy"/>` : ''}<span class="shop-row__blank"${cover ? ' style="display: none;"' : ''}><span class="material-symbols-outlined">album</span></span>
        </button>
        <div class="shop-row__what">
          <button type="button" class="shop-row__title" data-action="inspect" data-seller="${name}" data-release-id="${release}" data-listing-id="${escapeHTML(String(listing.listingId || ''))}" data-tooltip="${t('row.inspectTip')}" data-tooltip-pos="top">${priorityIds.some(id => String(id) === String(listing.releaseId))
            ? `<span class="shop-row__fav" role="img" aria-label="${t('row.favorite')}">★</span>` : ''}${text(title)}</button>
          <p class="shop-row__by">${text(byLine)}</p>
          <div class="shop-row__tags">${rowCartTagHTML(cartCopies, listing)}${scanChangeTagHTML(listing)}${salesBadgeSlot(listing)}</div>
        </div>
        <div class="shop-row__grades">${shopGradeHTML(listing.mediaCondition, false)} ${shopGradeHTML(listing.sleeveCondition, true)}</div>
        <div class="shop-row__price"><b>${formatPrice(listing.priceVal, listing.currency)}</b></div>
      </div>`;
}

function buildSellerListingRowsHtml(listings, seller, priorityIds, searchQuery) {
  // Buscando, primero lo que coincide; si no, los discos de tu presupuesto.
  const ordered = searchQuery ? listings : budgetPicksFirst(seller.name, listings);
  const cartCopies = shopCartCopies(seller);
  return ordered.map((listing, i) => shopRowHTML(listing, i, seller, priorityIds, searchQuery, cartCopies)).join('');
}

function shopPagesHTML(seller, count) {
  const pages = Math.ceil(count / 10);
  if (pages < 2) return '';
  const step = (cls, icon, label, off) => `<button type="button" class="${cls}" aria-label="${t(label)}"${off ? ' disabled' : ''}><span class="material-symbols-outlined">${icon}</span></button>`;
  return `<div class="seller-pagination" data-seller="${escapeHTML(seller.name)}" data-current-page="1" data-total-pages="${pages}">
        <p>${t('page.range', { from: '<span class="seller-page-range">1–10</span>', total: count })}</p>
        <div>${step('btn-seller-prev', 'chevron_left', 'page.prev', true)}<span class="seller-page-btn-group">${buildSellerPageButtonsHtml(seller.name, 1, pages)}</span>${step('btn-seller-next', 'chevron_right', 'page.next', false)}</div>
      </div>`;
}

// Por qué ese envío: el pedido de tu carrito, gratis (por el monto, por la oferta o por la tabla), lo que publica la oferta, o una estimación.
function shopShippingWhy(seller, listings, shipping) {
  const order = CartExact.orderFor(seller.name, listings);
  if (order) return t('ship.exactTip', { method: escapeHTML(order.method) }) + (order.tax > 0 ? ' ' + t('ship.exactTax', { tax: formatPrice(order.tax, order.currency) }) : '');
  if (shipping === 0) {
    if (seller.freeShippingThreshold && FilterEngine.freeShippingGapUSD(seller, CURRENCY_MAP, listings) === 0) return t('ship.footFreeFrom');
    return t(listings.every(l => l.isDirectFree) ? 'ship.footFree' : 'ship.footFreeTable');
  }
  return t(isShippingExact(seller, listings) ? 'ship.footSingle' : 'ship.footEstimate');
}

// El pie: la cuenta de los discos marcados. warning: el ⚠ que consulta el envío de la tienda (seller-card-renderer.js).
function shopFootHTML(seller, listings, { subtotal, shipping, warning, unchecked }) {
  if (!listings.length) return `<div class="shop-foot"><span class="shop-foot__wide">${excludedCountHTML(unchecked)}</span></div>`;
  const country = escapeHTML(shippingCountryLabel(resolveBuyerCountry()));
  const discs = `<span>${t('ticker.records', { n: listings.length })} ${excludedCountHTML(unchecked)}</span><b>${formatPrice(subtotal, seller.currency)}</b>`;
  if (shopWontShip(seller, listings)) {
    return `<div class="shop-foot">${discs}<span class="shop-foot__wide"><b>${t('ship.noShips', { country })}</b>${warning}</span></div>`;
  }
  const cost = (amount) => costText(amount, seller.currency, isShippingEstimated(seller, listings, shipping));
  const line = cartOrderLineHTML(seller, listings);
  return `<div class="shop-foot">
        ${discs}
        <span>${t('shop.shippingTogether', { n: listings.length, country })}${shipping === 0 ? '' : warning}</span><b>${shipping === 0 ? t('card.free') : cost(shipping)}</b>
        <strong>${t('smart.total')}</strong><strong>${cost(subtotal + shipping)}</strong>
        <p class="shop-foot__wide">${shopShippingWhy(seller, listings, shipping)}</p>${line ? `<p class="shop-foot__wide">${line}</p>` : ''}
      </div>`;
}

// Una fila entera abre el detalle (menos la casilla y la tapa, que tienen lo suyo); un título de columna ordena.
document.addEventListener('click', (e) => {
  const sort = e.target.closest('.btn-sort-col');
  if (sort) {
    const { seller, col } = sort.dataset;
    handleSellerColumnSort(seller, col);
    document.querySelector(`.btn-sort-col[data-seller="${CSS.escape(seller)}"][data-col="${col}"]`)?.focus({ preventScroll: true });
    return;
  }
  const row = e.target.closest('.seller-listing-row');
  if (!row || e.target.closest('input, a, .preview-btn')) return;
  const title = row.querySelector('[data-action="inspect"]');
  title.focus({ preventScroll: true }); // ahí se vuelve al cerrar el detalle
  const { releaseId, listingId } = title.dataset;
  openQuickInspector(row.dataset.seller, releaseId, listingId);
});
