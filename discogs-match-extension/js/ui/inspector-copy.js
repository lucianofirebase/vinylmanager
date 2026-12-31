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

let inspected = null; // la copia que se está viendo: { sellerName, releaseId, listingId }

function showInspectorCopy(releaseId, copy) {
  const listing = copy && copy.listing;
  const $ = (id) => document.getElementById(id);
  inspected = listing ? { sellerName: listing.sellerName, releaseId, listingId: listing.listingId } : null;
  $('inspector-copy').hidden = !listing;
  $('inspector-no-copy').hidden = Boolean(listing);
  $('inspector-data-credit').innerHTML = dataCreditHTML(discogsOfferUrl({ releaseId }));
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
  const refresh = $('inspector-refresh');
  refresh.dataset.releaseId = releaseId;
  refresh.hidden = !(state.wants || []).some(w => String(w.id) === String(releaseId)); // solo se relee tu lista
  refresh.firstElementChild.dataset.progressText = t('inspector.refreshing');
}

// Después de "Actualizar este disco" (rescan-controls.js): muestra lo recién leído sin cortar lo que suena. Si la copia que
// se veía ya no está, lo dice: el precio y la tienda pasan a ser de otra.
function repaintInspectorCopy() {
  if (!inspected || document.getElementById('quick-inspector-modal').style.display === 'none') return;
  const { sellerName, releaseId, listingId } = inspected;
  const copy = inspectorCopy(sellerName, releaseId, listingId), listing = copy && copy.listing;
  showInspectorCopy(releaseId, copy);
  showInspectorSellers(releaseId, listing);
  showInspectorSalesHistory(releaseId, listing);
  if (listingId && String(listing?.listingId) !== String(listingId)) showToast(t(listing ? 'inspector.copyGoneOther' : 'inspector.copyGone'), 'warning', 7000);
  if (document.activeElement === document.body) document.querySelector(listing ? '#inspector-refresh' : '.modal-content.record').focus({ preventScroll: true });
}
