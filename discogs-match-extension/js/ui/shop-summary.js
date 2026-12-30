/**
 * Vinyl Stock Manager • El renglón de una tienda (js/ui/shop-summary.js)
 * Siempre a la vista: quién es, cuántos discos de tu lista tiene y el total con envío. Debajo, solo lo que cambia la
 * decisión (no te envía, envío gratis, lo que tenés en el carrito, novedades). Lo que se hace con la tienda (.shop-acts)
 * y si te envía se ven al abrirla. Un clic en cualquier parte libre la abre (renderers.js: bindResultsGridEvents).
 * La tarjeta la arma seller-card-renderer.js; sus discos y la cuenta, shop-rows.js. Estilos: shops.css.
 *
 * shopAccount(seller) → { listings, subtotal, shipping }: los discos marcados (los que se compran) y su cuenta.
 * shopSummaryHTML(seller, cuenta, { shown, expanded, unchecked }) → el renglón.
 *     shown: los discos en los que mirar novedades; unchecked: cuántos quedaron sin marcar; live: sin acciones (todavía
 *     se está analizando, y el botón del carrito lo lee de Discogs).
 * refreshShopCartNotes() → vuelve a decir cuántos de tus discos de cada tienda están en el carrito.
 */

// "Alemania, 99.5% (1.210)". Entre paréntesis, cuántas calificaciones; el texto entero va en la ayuda.
function shopMetaHTML(seller) {
  const { rating, ratingCount } = seller;
  const short = rating == null ? shopRatingText(seller).toLowerCase() : `${rating}%${ratingCount > 0 ? ` (${I18n.formatNumber(ratingCount)})` : ''}`;
  const country = seller.shipsFrom ? `<span data-tooltip="${t('card.originTip')}" data-tooltip-pos="top">${escapeHTML(I18n.countryName(seller.shipsFrom))}</span>, ` : '';
  return `${country}<span data-tooltip="${escapeHTML(`${shopRatingText(seller)}. ${t('card.ratingTip')}`)}" data-tooltip-pos="top">${escapeHTML(short)}</span>`;
}

function shopHaveHTML(listings) {
  const { owned, favorites } = wantsCovered(listings);
  const text = t('ticker.records', { n: owned.length }).replace(/^\S+/, '<b>$&</b>') + (favorites ? ', ' + t('shop.favorites', { n: favorites }) : '');
  return `<span>${text}</span><div class="wants-bar is-solid" aria-hidden="true">${wantsSolidMarks(owned.length, favorites, Math.max(mostRecordsInAShop(), owned.length))}</div>`;
}

function shopCostHTML(seller, listings, subtotal, shipping) {
  if (!listings.length) return '';
  if (shopWontShip(seller, listings)) return `<strong>${t('shop.wontShip')}</strong><span>${t('shop.inRecords', { amount: formatPrice(subtotal, seller.currency) })}</span>`;
  const cost = (amount) => costText(amount, seller.currency, isShippingEstimated(seller, listings, shipping));
  return `<strong>${cost(subtotal + shipping)}</strong><span>${t('shop.perRecord', { amount: cost((subtotal + shipping) / listings.length) })}</span>`;
}

// "Envío gratis" solo si el envío que se cobra es 0; si falta para llegar, cuánto.
function shopFreeNoteHTML(seller, listings, shipping) {
  if (!listings.length || shopWontShip(seller, listings)) return '';
  const from = seller.freeShippingThreshold, gapUSD = FilterEngine.freeShippingGapUSD(seller, CURRENCY_MAP, listings);
  const amount = from ? formatPrice(from.amount, from.currency || seller.currency) : '';
  if (shipping === 0) return `<span class="shop-note is-ok shop-note--free">${from && gapUSD === 0 ? t('shop.freeReached', { from: amount }) : t('shop.free')}</span>`;
  return from && gapUSD > 0 && gapUSD < Infinity ? `<span class="shop-note is-info shop-note--free">${t('shop.freeGap', { from: amount, gap: formatPrice(gapUSD, 'USD') })}</span>` : '';
}

function shopCartNoteHTML(seller) {
  const listings = seller.allCopies || seller.listings || [];
  const n = cartReleasesState(listings, DiscogsCart.releasesOf(listings)).inCart.length;
  return `<span class="shop-note is-ok" data-cart-note="${escapeHTML(seller.name)}"${n ? '' : ' hidden'}>${n ? t('shop.inCart', { n }) : ''}</span>`;
}

function refreshShopCartNotes() {
  const byName = new Map((state.groupedSellers || []).map(s => [s.name, s]));
  document.querySelectorAll('[data-cart-note]').forEach(note => {
    const seller = byName.get(note.dataset.cartNote);
    if (seller) note.outerHTML = shopCartNoteHTML(seller);
  });
}

function shopActsHTML(seller, listings) {
  const name = escapeHTML(seller.name);
  return `${pickButtonHTML(seller.name)}
        ${cartButtonHTML(listings, seller.name, 'text')}
        <button type="button" class="btn-rescan-seller shop-link" data-seller-name="${name}" data-tooltip="${t('card.rescanTip')}" data-tooltip-pos="top"><span data-progress-label data-progress-text="${t('inspector.refreshing')}">${t('shop.refresh')}</span></button>
        <a class="shop-link" href="https://www.discogs.com/seller/${encodeURIComponent(seller.name)}/mywants" target="_blank" rel="noreferrer" data-tooltip="${t('card.discogsTip')}" data-tooltip-pos="top">${t('inspector.seeOffer')}</a>`;
}

// Los discos marcados de la tienda (los que se compran) y su cuenta.
function shopAccount(seller) {
  FilterEngine.priceSeller(seller, sellerPricing());
  const listings = FilterEngine.buyable(seller);
  return { listings, subtotal: listings.reduce((sum, item) => sum + (item.priceVal || 0), 0), shipping: listings.length ? calculateSellerShipping(seller, listings) : 0 };
}

function shopSummaryHTML(seller, { listings, subtotal, shipping }, { shown, expanded, unchecked = 0, live = false }) {
  const name = escapeHTML(seller.name), country = resolveBuyerCountry();
  const pct = ((listings.length / Math.max((state.wants || []).length, 1)) * 100).toFixed(1);
  return `<div class="shop-head" id="header-strip-${name}">
      ${shopMarkHTML(seller.name)}
      <div class="shop-who">
        <h3 class="shop-name">${name}</h3>
        <p class="shop-meta">${shopMetaHTML(seller)}</p>
      </div>
      <div class="shop-have" data-tooltip="${t('card.matchesTip', { pct })}" data-tooltip-pos="top">${shopHaveHTML(listings)}</div>
      <div class="shop-cost${listings.length && shopWontShip(seller, listings) ? ' is-none' : ''}" data-tooltip="${t('card.totalTip')}" data-tooltip-pos="top">${shopCostHTML(seller, listings, subtotal, shipping)}</div>
      <button type="button" class="btn-collapse" data-seller="${name}" aria-expanded="${expanded}" aria-label="${escapeHTML(t('shop.seeRecords', { seller: seller.name }))}"><span class="material-symbols-outlined">${expanded ? 'expand_less' : 'expand_more'}</span></button>
      <div class="shop-notes">
        <span class="shop-note shop-note--picked is-ok">${t('shop.picked')}</span>${shopCartNoteHTML(seller)}
        <span class="seller-shipping-policy-badge-wrapper" id="shipping-policy-badge-${name}" aria-live="polite">${buildShippingPolicyBadgeHtml(resolveSellerShippingPolicy(seller, country), country)}</span>
        ${shopFreeNoteHTML(seller, listings, shipping)}${scanChangeSellerHTML(shown)}${excludedCountHTML(unchecked)}
      </div>
      <div class="shop-acts">${live ? '' : shopActsHTML(seller, listings)}</div>
    </div>`;
}
