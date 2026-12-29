/**
 * "Qué cambió desde el último escaneo": resumen arriba de los resultados y marcas en las tiendas.
 * La comparación es de js/domain/scan-changes.js; acá se guarda la foto de cada escaneo terminado y se dibuja.
 * Los números son de todas las tiendas (sin los filtros). Estilos: scan-changes.css.
 */
const SCAN_CHANGES_FIRST = 8;
const SCAN_CHANGES_MORE = 24;
const SCAN_CHANGES_KINDS = ['appeared', 'drops', 'added', 'gone'];
let scanChangesView = { open: null, shown: SCAN_CHANGES_FIRST };
let scanChangesMemo = { sellers: null, prev: null, result: null };

function scanChangesUser() {
  return state.username || localStorage.getItem('discogs_username') || 'default';
}

// Al terminar un escaneo completo: el anterior pasa a ser la referencia y se guarda la foto de este.
async function rememberFinishedScan() {
  if (!state.groupedSellers.length) return;
  const user = scanChangesUser();
  try {
    let prev = (await cacheRepository.getScanSnapshots(user))?.last || null;
    if (!prev) {
      // Primera vez con esta función: se compara con el último análisis guardado, si es de esta cuenta.
      const saved = await cacheRepository.getCompletedScan(user);
      if (saved && saved.username === user.toLowerCase() && saved.scanCountry && Array.isArray(saved.wants)) {
        prev = ScanChanges.snapshot({ listings: saved.allListings, wants: saved.wants, country: saved.scanCountry, at: saved.timestamp });
      }
    }
    state.previousSnapshot = prev;
    scanChangesView = { open: null, shown: SCAN_CHANGES_FIRST };
    const last = ScanChanges.snapshot({ listings: state.allListings, wants: state.wants, country: state.scanCountry });
    await cacheRepository.saveScanSnapshots(user, { prev, last });
  } catch (e) {
    console.warn('[Novedades] No se pudo comparar con el escaneo anterior:', e.message);
  }
}

// Al restaurar un análisis guardado: contra qué escaneo se comparaba.
async function loadPreviousSnapshot() {
  try { state.previousSnapshot = (await cacheRepository.getScanSnapshots(scanChangesUser()))?.prev || null; }
  catch (e) { state.previousSnapshot = null; }
}

// Se recalcula cuando cambian las tiendas (groupListingsBySeller arma una lista nueva), no con cada filtro.
function currentScanChanges() {
  const prev = state.previousSnapshot;
  if (!prev || !state.scanCountry || String(resolveBuyerCountry()).toLowerCase() !== String(state.scanCountry).toLowerCase()) return null;
  if (scanChangesMemo.sellers !== state.groupedSellers || scanChangesMemo.prev !== prev) {
    scanChangesMemo = { sellers: state.groupedSellers, prev, result: ScanChanges.compare(prev, { listings: state.allListings, wants: state.wants, country: state.scanCountry }) };
  }
  return scanChangesMemo.result;
}

// Marca de una copia en la lista de la tienda ('' si no cambió).
function scanChangeTagHTML(listing) {
  const change = currentScanChanges()?.byListing.get(String(listing.listingId));
  if (!change) return '';
  return change.kind === 'new'
    ? `<span class="scan-tag scan-tag--new">${t('changes.tagNew')}</span>`
    : `<span class="scan-tag scan-tag--drop">${t('changes.tagDrop', { price: formatPrice(change.before, listing.currency) })}</span>`;
}

// Resumen de una tienda para su tarjeta: "3 nuevas", "1 rebaja" (solo de las copias que muestra).
function scanChangeSellerHTML(listings) {
  const changes = currentScanChanges();
  if (!changes) return '';
  const count = { new: 0, drop: 0 };
  listings.forEach(l => { const c = changes.byListing.get(String(l.listingId)); if (c) count[c.kind]++; });
  return (count.new ? `<span class="scan-tag scan-tag--new">${t('changes.sellerNew', { n: count.new })}</span>` : '')
    + (count.drop ? `<span class="scan-tag scan-tag--drop">${t('changes.sellerDrop', { n: count.drop })}</span>` : '');
}

function scanChangesItems(changes, kind) {
  const wants = new Map(state.wants.map(w => [String(w.id), w]));
  const usd = (l) => currencyService.convertToUSD(l.priceVal, l.currency);
  let items;
  if (kind === 'appeared') {
    const cheapest = new Map();
    const ids = new Set(changes.appeared);
    changes.added.forEach(l => {
      const id = String(l.releaseId);
      if (ids.has(id) && (!cheapest.has(id) || usd(l) < usd(cheapest.get(id)))) cheapest.set(id, l);
    });
    items = [...cheapest.values()].map(listing => ({ listing }));
  } else if (kind === 'drops') items = changes.drops;
  else items = changes[kind].map(listing => ({ listing }));
  const order = kind === 'drops' ? (x) => x.listing.priceVal / x.before : (x) => (ListingPrice.isUsable(x.listing) ? usd(x.listing) : Number.MAX_VALUE); // sin precio leído, al final
  return items.map(x => ({ ...x, want: wants.get(String(x.listing.releaseId)) || {}, order: order(x) }))
    .sort((a, b) => (b.want.isPriority ? 1 : 0) - (a.want.isPriority ? 1 : 0) || a.order - b.order);
}

function scanChangeItemHTML({ listing, before, want }, kind) {
  const names = WantlistSync.displayNames(want);
  const cover = upgradeDiscogsImageUrl(want.image || '');
  const price = formatPrice(listing.priceVal, listing.currency);
  const body = `
    <span class="scan-change__cover">${cover ? `<img src="${escapeHTML(cover)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}</span>
    <span class="scan-change__text">
      <strong>${want.isPriority ? '<span class="scan-change__star">★</span> ' : ''}${escapeHTML([names.artist, names.title].filter(Boolean).join(' — ') || t('wants.recordN', { id: listing.releaseId }))}</strong>
      <span>${escapeHTML([listing.sellerName, listing.mediaCondition || t('grade.noDataShort')].filter(Boolean).join(' · '))}</span>
    </span>
    <span class="scan-change__price">${before ? `<s>${formatPrice(before, listing.currency)}</s>` : ''}<b>${price}</b></span>`;
  return kind === 'gone'
    ? `<li><div class="scan-change is-gone">${body}</div></li>`
    : `<li><button type="button" class="scan-change" data-change-seller="${escapeHTML(listing.sellerName)}" data-change-release="${escapeHTML(String(listing.releaseId))}" data-change-listing="${escapeHTML(String(listing.listingId))}">${body}</button></li>`;
}

function renderScanChanges() {
  const box = document.getElementById('scan-changes');
  if (!box) return;
  const changes = currentScanChanges();
  box.hidden = !changes;
  if (!changes) { box.innerHTML = ''; return; }
  const kinds = SCAN_CHANGES_KINDS.filter(k => changes[k].length);
  if (!kinds.includes(scanChangesView.open)) scanChangesView.open = null;
  const { open, shown } = scanChangesView;
  const items = open ? scanChangesItems(changes, open) : [];
  box.innerHTML = `
    <div class="scan-changes__head">
      <h2>${t('changes.title', { date: escapeHTML(describeSavedScanAge(changes.since).fullTimeStr) })}</h2>
      ${kinds.length ? '' : `<p>${t('changes.none')}</p>`}
      ${changes.skipped ? `<p>${t('changes.skipped', { n: changes.skipped })}</p>` : ''}
    </div>
    ${kinds.length ? `<div class="scan-changes__kinds">${kinds.map(k => `
      <button type="button" class="scan-changes__kind is-${k}" data-change-kind="${k}" aria-expanded="${k === open}" aria-controls="scan-changes-list">
        <strong>${I18n.formatNumber(changes[k].length)}</strong><span>${t('changes.' + k, { n: changes[k].length })}</span>
      </button>`).join('')}</div>` : ''}
    ${open ? `<div id="scan-changes-list">
      <p class="scan-changes__note">${t('changes.note.' + open)}</p>
      <ul class="scan-changes__list">${items.slice(0, shown).map(x => scanChangeItemHTML(x, open)).join('')}</ul>
      ${items.length > shown ? `<button type="button" class="scan-changes__more" data-change-more>${t('changes.more', { n: items.length - shown })}</button>` : ''}
    </div>` : ''}`;
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('#scan-changes button');
  if (!el) return;
  const { changeKind, changeSeller, changeRelease, changeListing } = el.dataset;
  if (changeSeller !== undefined) { openQuickInspector(changeSeller, changeRelease, changeListing); return; }
  if (changeKind) scanChangesView = { open: scanChangesView.open === changeKind ? null : changeKind, shown: SCAN_CHANGES_FIRST };
  else scanChangesView.shown += SCAN_CHANGES_MORE;
  const box = document.getElementById('scan-changes');
  const before = box.offsetHeight;
  const firstNew = document.querySelectorAll('#scan-changes .scan-change').length;
  renderScanChanges();
  MotionPolish.growFrom(box, before, 'changes');
  // Al redibujar se pierde el foco: vuelve al mismo botón, o al primero de los que se sumaron.
  const target = changeKind ? document.querySelector(`#scan-changes [data-change-kind="${changeKind}"]`) : document.querySelectorAll('#scan-changes .scan-change')[firstNew];
  if (target) target.focus({ preventScroll: true });
});

Object.assign(window, { rememberFinishedScan, loadPreviousSnapshot, currentScanChanges, scanChangeTagHTML, scanChangeSellerHTML, renderScanChanges });
