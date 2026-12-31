/**
 * Vinyl Stock Manager • Historial de ventas en la interfaz (js/ui/sales-history-renderer.js)
 * Muestra lo que se pagó por cada disco en Discogs (js/domain/sales-history.js + js/infrastructure/discogs-sales-history.js):
 * - salesBadgeSlot(listing): lugar en la fila de una oferta; se llena solo con lo ya guardado (no genera pedidos).
 * - showInspectorSalesHistory(releaseId, listing): sección del detalle del disco; acá sí se consulta.
 * - salesHistoryCard(releases, helpers): tarjeta de Estadísticas con un botón que consulta de a MAX_BATCH discos.
 * - checkSalesHistory(ids): consulta los que no estén guardados, uno por vez (también lo usa el "↻" de un vendedor).
 * - Filtro "Gangas" (isBargainListing, renderBargainNotice): usa la mediana que ya trae cada oferta, sin consultar nada.
 */

const SALES_MAX_BATCH = 30;
const SALES_BATCH_PAUSE_MS = 1500;
let salesQueue = Promise.resolve();

function salesRateToUSD(code) {
  const info = CURRENCY_MAP[code];
  return info && info.rate ? info.rate : null;
}

function listingPriceUSD(listing) {
  const price = typeof listing.priceVal === 'number' ? listing.priceVal : parseFloat(listing.priceVal) || 0;
  return price * (salesRateToUSD(listing.currency) || 1);
}

function cachedSalesSummary(releaseId) {
  return SalesHistory.toUSD(DiscogsSalesHistory.cached(String(releaseId)), salesRateToUSD);
}

function salesPct(diff) { return Math.round(Math.abs(diff) * 100); }

function salesBadgeHTML(summary, priceUSD) {
  const cmp = SalesHistory.compare(priceUSD, summary);
  if (!cmp) return '';
  const tip = t('sales.badgeTip', { n: summary.count, median: formatPrice(summary.medianUSD, 'USD') });
  return `<span class="sales-badge sales-badge--${cmp.verdict}" data-tooltip="${escapeHTML(tip)}" data-tooltip-pos="top">${t('sales.badge.' + cmp.verdict, { pct: salesPct(cmp.diff) })}</span>`;
}

// ── Filtro "Gangas" ──
function soldMedianUSD(listing) {
  const sold = listing.soldMedian;
  return sold ? sold.value * (salesRateToUSD(sold.currency) || NaN) : null;
}

function isBargainListing(listing) {
  return SalesHistory.isBargain(listingPriceUSD(listing), soldMedianUSD(listing));
}

function bargainBadgeHTML(listing) {
  const { value, currency } = listing.soldMedian;
  const pct = salesPct(SalesHistory.diffFromMedian(listingPriceUSD(listing), soldMedianUSD(listing)));
  return `<span class="sales-badge sales-badge--deal" data-tooltip="${escapeHTML(t('sales.bargainTip', { median: formatPrice(value, currency) }))}" data-tooltip-pos="top">${t('sales.badge.deal', { pct })}</span>`;
}

// Discos que quedan afuera porque no se sabe a cuánto se venden: se dice cuántos. Va antes de aplicar los filtros de verdad.
function renderBargainNotice(filters) {
  const unknown = filters.isBargain ? FilterEngine.applyFilters(state.groupedSellers, { ...filters, minMatches: 1, isBargain: l => !(soldMedianUSD(l) > 0) }) : [];
  const n = new Set(unknown.flatMap(s => s.displayListings.map(l => String(l.releaseId)))).size;
  const root = document.getElementById('bargain-notice');
  root.hidden = n === 0;
  root.textContent = n ? t('results.bargainHidden', { n }) : '';
}

// Fila de una oferta: siempre deja el lugar (para pintarlo cuando llegue el historial) y lo llena si ya está guardado.
function salesBadgeSlot(listing) {
  if (filterBargains.checked) return bargainBadgeHTML(listing);
  const priceUSD = listingPriceUSD(listing);
  const summary = cachedSalesSummary(listing.releaseId);
  return `<span class="sales-badge-slot" data-sales-release="${escapeHTML(String(listing.releaseId))}" data-sales-usd="${priceUSD.toFixed(2)}">${summary ? salesBadgeHTML(summary, priceUSD) : ''}</span>`;
}

function paintSalesBadges(releaseId, root = document) {
  const summary = cachedSalesSummary(releaseId);
  if (!summary) return;
  root.querySelectorAll(`.sales-badge-slot[data-sales-release="${CSS.escape(String(releaseId))}"]`).forEach(slot => {
    slot.innerHTML = salesBadgeHTML(summary, parseFloat(slot.dataset.salesUsd));
  });
}

function salesHistoryUrl(releaseId) {
  return 'https://www.discogs.com/sell/history/' + encodeURIComponent(String(releaseId));
}

function inspectorSalesHTML(summary, releaseId, priceUSD) {
  const link = `<a class="sales-box__link" href="${escapeHTML(salesHistoryUrl(releaseId))}" target="_blank" rel="noopener">${t('sales.openHistory')}</a>`;
  if (!summary.count) return `<p class="sales-box__note">${t('sales.none')}</p>${link}`;
  const cmp = SalesHistory.compare(priceUSD, summary);
  const money = (v) => (v == null ? '—' : formatPrice(v, 'USD'));
  const stat = (label, value) => `<div class="sales-box__stat"><span>${label}</span><b class="st-num">${value}</b></div>`;
  const recent = summary.sales.slice(0, 5).map(s =>
    `<li><span class="st-num">${escapeHTML(s.date)}</span><span>${escapeHTML(s.media)}</span><b class="st-num">${money(s.priceUSD)}</b></li>`).join('');
  return `
    ${cmp ? `<p class="sales-box__verdict sales-box__verdict--${cmp.verdict}">${t('sales.verdict.' + cmp.verdict, { pct: salesPct(cmp.diff) })}</p>` : ''}
    <div class="sales-box__stats">
      ${stat(t('sales.median'), money(summary.medianUSD))}
      ${stat(t('sales.low'), money(summary.lowUSD))}
      ${stat(t('sales.high'), money(summary.highUSD))}
    </div>
    <p class="sales-box__note">${t('sales.lastSold', { date: escapeHTML(summary.lastSold || t('common.noData').toLowerCase()) })}. ${t('sales.count', { n: summary.count })}.</p>
    <ul class="sales-box__recent" aria-label="${t('sales.recent')}">${recent}</ul>
    ${link}`;
}

async function showInspectorSalesHistory(releaseId, listing) {
  const box = document.getElementById('inspector-sales-history');
  if (!box) return;
  const priceUSD = listing ? listingPriceUSD(listing) : 0;
  const body = box.querySelector('.sales-box__body');
  box.hidden = false;
  box.dataset.release = String(releaseId);
  body.innerHTML = `<p class="sales-box__note">${t('sales.loading')}</p>`;
  const result = await DiscogsSalesHistory.get(releaseId);
  if (box.dataset.release !== String(releaseId)) return; // se abrió otro disco mientras tanto
  if (result.status === 'ok') {
    body.innerHTML = inspectorSalesHTML(SalesHistory.toUSD(result.history, salesRateToUSD) || { count: 0 }, releaseId, priceUSD);
    paintSalesBadges(releaseId);
  } else {
    const msg = result.status === 'login' ? t('sales.login') : t('sales.error');
    body.innerHTML = `<p class="sales-box__note">${msg}</p><a class="sales-box__link" href="${escapeHTML(salesHistoryUrl(releaseId))}" target="_blank" rel="noopener">${t('sales.openHistory')}</a>`;
  }
}

// ── Estadísticas ──
// releases: WantlistStats.compute(...).releases (copia más barata por disco, en USD).
function salesHistoryCard(releases, { card, discRow }) {
  const checked = [];
  const pending = [];
  (releases || []).forEach(r => {
    const summary = cachedSalesSummary(r.listing.releaseId);
    if (summary) checked.push({ ...r, summary, cmp: SalesHistory.compare(r.priceUSD, summary) });
    else pending.push(r);
  });
  const deals = checked.filter(r => r.cmp && r.cmp.verdict === 'deal').sort((a, b) => a.cmp.diff - b.cmp.diff);
  const next = Math.min(SALES_MAX_BATCH, pending.length);
  const button = next > 0
    ? `<button type="button" class="sales-check-btn" data-action="sales-history-check">${t('sales.stats.button', { n: next })}</button>`
    : '';
  const sub = checked.length
    ? t('sales.stats.summary', { deals: deals.length, checked: checked.length })
    : t('sales.stats.none', { max: SALES_MAX_BATCH });
  const dealRow = (r) => discRow(r).replace('</a>', ` <span class="sales-badge sales-badge--deal">${t('sales.badge.deal', { pct: salesPct(r.cmp.diff) })}</span></a>`);
  return card('sales', t('sales.stats.title'), sub,
    `${discPagesHTML('sales', deals, dealRow)}
     <p class="st-chart__foot">${t('sales.stats.intro')}</p>
     ${button}<p class="sales-check-status" role="status"></p>`);
}

/**
 * Consulta el historial de los discos que todavía no lo tienen guardado, uno por vez y con pausa, y pinta sus
 * marcas a medida que llega. Las consultas se encolan: dos pedidos seguidos no se pisan.
 * @returns {Promise<{ checked: number, status: 'ok'|'login' }>}
 */
function checkSalesHistory(releaseIds, onProgress = () => {}) {
  const run = async () => {
    const ids = [...new Set((releaseIds || []).map(String))].filter(id => !DiscogsSalesHistory.cached(id));
    let checked = 0;
    for (let i = 0; i < ids.length; i++) {
      onProgress(i + 1, ids.length);
      const result = await DiscogsSalesHistory.get(ids[i]);
      if (result.status === 'login') return { checked, status: 'login' };
      if (result.status === 'ok') checked++;
      paintSalesBadges(ids[i]);
      if (i < ids.length - 1) await new Promise(r => setTimeout(r, SALES_BATCH_PAUSE_MS));
    }
    return { checked, status: 'ok' };
  };
  const job = salesQueue.then(run, run);
  salesQueue = job.catch(() => {});
  return job;
}

async function runSalesHistoryBatch(button) {
  const status = button.parentElement.querySelector('.sales-check-status');
  button.disabled = true;
  const stats = WantlistStats.compute({ wants: state.wants || [], listings: state.allListings || [], toUSD: listingPriceUSD });
  const ids = stats.releases.map(r => String(r.listing.releaseId)).filter(id => !DiscogsSalesHistory.cached(id)).slice(0, SALES_MAX_BATCH);
  const result = await checkSalesHistory(ids, (done, total) => {
    if (status) status.textContent = t('sales.stats.progress', { done, total });
  });
  if (result.status === 'login') {
    if (status) status.textContent = t('sales.login');
    if (button.isConnected) button.disabled = false;
    return;
  }
  calculateAndRenderStats();
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest && e.target.closest('[data-action="sales-history-check"]');
  if (btn) runSalesHistoryBatch(btn);
});

if (typeof window !== 'undefined') {
  Object.assign(window, { salesBadgeSlot, paintSalesBadges, showInspectorSalesHistory, salesHistoryCard, checkSalesHistory });
}
