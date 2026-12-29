/**
 * La copia que muestra el detalle de un disco (js/ui/inspector-copy.js): estado, notas, tienda y precio.
 * Solo datos leídos de Discogs: si nadie lo vende, esas secciones no se muestran, y lo que falta se dice que falta.
 */

// La copia tocada. Sin publicación, la de esa tienda. Desde la lista de deseos (sin tienda), o si la tocada ya no
// está, la más barata con envío, que es la primera de "Quién lo vende". null si no hay ninguna.
function inspectorCopy(sellerName, releaseId, listingId) {
  const copies = inspectorCopies(releaseId).map(c => c.listing);
  const inShop = copies.filter(l => l.sellerName === sellerName);
  return inShop.find(l => listingId && String(l.listingId) === String(listingId)) || inShop[0] || copies[0] || null;
}

function inspectorShopMeta(listing, seller) {
  const from = seller.shipsFrom || listing.shipsFrom;
  const { rating, ratingCount } = FilterEngine.shopRating(seller.name ? seller : listing);
  return [
    from ? t('inspector.shipsFrom', { from: I18n.countryName(from) }) : '',
    rating !== null && ratingCount > 0 ? t('inspector.shopRating', { rating, votes: I18n.formatNumber(ratingCount) }) : shopRatingText({ rating, ratingCount })
  ].filter(Boolean).join('. ');
}

function showInspectorCopy(releaseId, listing) {
  const $ = (id) => document.getElementById(id);
  $('inspector-copy').hidden = !listing;
  $('inspector-no-copy').hidden = Boolean(listing);
  if (!listing) {
    const offers = state.allListings || [];
    const priceUnread = offers.some(l => l && String(l.releaseId) === String(releaseId));
    $('inspector-no-copy-text').textContent = t(priceUnread ? 'inspector.priceUnread' : offers.length ? 'inspector.noSellers' : 'inspector.notScanned');
    $('inspector-no-copy-link').href = discogsOfferUrl({ releaseId });
    return;
  }

  const showGrade = (part, condition, isSleeve) => {
    $(`inspector-${part}-grade`).innerHTML = renderGoldmineTag(condition, isSleeve);
    $(`inspector-${part}-desc`).textContent = condition ? goldmineDescription(condition) : t(isSleeve ? 'grade.noDataSleeve' : 'grade.noDataMedia');
  };
  showGrade('media', listing.mediaCondition, false);
  showGrade('sleeve', listing.sleeveCondition, true);

  const comments = (listing.comments || '').trim();
  const box = $('inspector-comments-box');
  // La app todavía no lee las notas: no puede decir que no hay.
  const link = `<a class="underline" href="${escapeHTML(discogsOfferUrl(listing))}" target="_blank" rel="noreferrer">${t('inspector.notesLink')}</a>`;
  box.innerHTML = comments ? `“${escapeHTML(comments)}”` : `<em>${t('inspector.notesUnread', { link })}</em>`;
  box.classList.toggle('text-pitch-black', Boolean(comments));
  box.classList.toggle('text-muted-graphite', !comments);
  box.classList.toggle('italic', !comments);

  const seller = (state.groupedSellers || []).find(s => s.name === listing.sellerName) || {};
  $('inspector-seller-name').textContent = listing.sellerName;
  $('inspector-seller-meta').textContent = inspectorShopMeta(listing, seller);
  $('inspector-item-price').textContent = formatPrice(listing.priceVal, listing.currency);
  $('inspector-btn-discogs-offer').href = discogsOfferUrl(listing);
}
