/**
 * La copia que muestra el detalle de un disco (js/ui/inspector-copy.js): precio, envío, tienda, estado y notas.
 * Solo datos leídos de Discogs: si nadie lo vende, esas secciones no se muestran, y lo que falta se dice que falta.
 */

// La copia tocada. Sin publicación, la de esa tienda. Desde la lista de deseos (sin tienda), o si la tocada ya no
// está, la más barata con envío, que es la primera de "Quién lo vende" (inspectorCopies). null si no hay ninguna.
function inspectorCopy(sellerName, releaseId, listingId) {
  const copies = inspectorCopies(releaseId);
  const inShop = copies.filter(c => c.listing.sellerName === sellerName);
  return inShop.find(c => listingId && String(c.listing.listingId) === String(listingId)) || inShop[0] || copies[0] || null;
}

function showInspectorCopy(releaseId, copy) {
  const listing = copy && copy.listing;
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
    $(`inspector-${part}-grade`).textContent = goldmineShort(condition);
    $(`inspector-${part}-desc`).textContent = condition ? goldmineDescription(condition, isSleeve) : t(isSleeve ? 'grade.noDataSleeve' : 'grade.noDataMedia');
  };
  showGrade('media', listing.mediaCondition, false);
  showGrade('sleeve', listing.sleeveCondition, true);

  const comments = (listing.comments || '').trim();
  const box = $('inspector-comments-box');
  // La app todavía no lee las notas: no puede decir que no hay.
  const link = `<a href="${escapeHTML(discogsOfferUrl(listing))}" target="_blank" rel="noreferrer">${t('inspector.notesLink')}</a>`;
  box.innerHTML = comments ? `“${escapeHTML(comments)}”` : t('inspector.notesUnread', { link });

  const { seller, shipping, noShips } = copy;
  const from = seller.shipsFrom || listing.shipsFrom;
  $('inspector-seller-name').textContent = listing.sellerName;
  $('inspector-seller-meta').textContent = `${from ? ', ' + I18n.countryName(from) : ''}. ${shopRatingText(FilterEngine.shopRating(seller))}.`;
  $('inspector-item-price').textContent = formatPrice(listing.priceVal, listing.currency);
  const ship = $('inspector-item-ship'), { text } = inspectorShipping(copy);
  ship.textContent = noShips || shipping < 0.005 ? text : t('inspector.plus', { cost: text });
  ship.classList.toggle('is-off', noShips);
  ship.dataset.tooltip = noShips ? '' : t('inspector.shipTip');
  $('inspector-cart').innerHTML = noShips ? '' : cartButtonHTML([listing], seller.name, 'one');
  $('inspector-btn-discogs-offer').href = discogsOfferUrl(listing);
}
