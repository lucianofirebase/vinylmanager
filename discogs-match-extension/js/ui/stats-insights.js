/**
 * Vinyl Stock Manager • Resumen de compra de la pestaña "Estadísticas" (js/ui/stats-insights.js)
 * Dibuja (HTML string) el resumen arriba de las listas: disponibilidad, cuánto cuesta la lista,
 * precios, países, estados y discos a mirar. Los números salen de WantlistStats.compute
 * (js/domain/wantlist-stats.js); los estilos viven en stats.css. Lo llama calculateAndRenderStats.
 */

// minGrade: estado mínimo de las copias con que se calculan los precios ('VG+', 'NM'…); null = cualquier estado.
function renderStatsInsights({ stats, classification, buyerCountryVal, minGrade = null }) {
  const cond = minGrade ? t('stats.cond', { grade: minGrade }) : '';
  const esc = (v) => escapeHTML(String(v == null ? '' : v));
  const money = (usd) => formatPrice(usd, 'USD');
  const pct = (n, total) => (total > 0 ? Math.round((n / total) * 100) : 0);
  const country = esc(shippingCountryLabel(buyerCountryVal));
  const offerUrl = discogsOfferUrl;

  // ── Disponibilidad: una barra apilada en vez de tres tarjetas sueltas ──
  const total = classification.totalWantsCount;
  const parts = [
    { key: 'ok', label: t('stats.part.ok', { country }), n: classification.wantsForSale.length },
    { key: 'warn', label: t('stats.part.warn'), n: classification.wantsBlockedByShipping.length },
    { key: 'bad', label: t('stats.part.bad'), n: classification.wantsTrulyUnavailable.length },
    { key: 'pending', label: t('stats.part.pending'), n: classification.wantsUnverified.length }
  ].filter(p => p.n > 0 || p.key !== 'pending');

  const hero = `
    <div class="stats-card-rich st-hero">
      <span class="st-eyebrow">${t('stats.hero.eyebrow')}</span>
      <h2 class="st-hero__title">${t('stats.hero.title', { found: `<b class="st-num st-tone-ok">${I18n.formatNumber(classification.wantsForSale.length)}</b>`, n: total, country })}</h2>
      <div class="st-stack" role="img" aria-label="${parts.map(p => `${p.label}: ${p.n}`).join(', ')}">
        ${parts.filter(p => p.n > 0).map(p => `<span class="st-stack__seg st-bg-${p.key}" style="flex-grow:${p.n}" title="${p.label}: ${p.n}"></span>`).join('') || '<span class="st-stack__seg st-bg-empty" style="flex-grow:1"></span>'}
      </div>
      <ul class="st-legend">
        ${parts.map(p => `<li class="st-legend__item" data-part="${p.key}"><i class="st-dot st-bg-${p.key}"></i><span>${p.label}</span><b class="st-num">${p.n}</b></li>`).join('')}
      </ul>
      ${total > 0 ? dataCreditHTML(discogsWantlistUrl()) : ''}
    </div>`;

  // ── Tres números clave ──
  const { price, topSeller } = stats;
  const tile = (label, value, note, key) => `
    <div class="stats-card-rich st-kpi" data-kpi="${key}">
      <span class="st-eyebrow">${label}</span>
      <span class="st-kpi__value st-num">${value}</span>
      <span class="st-kpi__note">${note}</span>
    </div>`;
  // Las copias que cuenta son las del filtro de estado (stats-renderer.js); si ese envío es exacto, lo dice la tienda.
  const sellerShipping = () => {
    const shop = state.groupedSellers.find(s => s.name === topSeller.name);
    if (topSeller.shipping < 0.005) return t('budget.store.freeShipping');
    return t('budget.store.shipping', { amount: costText(topSeller.shipping, topSeller.currency, isShippingEstimated(shop, topSeller.listings, topSeller.shipping)) });
  };
  const kpis = `
    <div class="st-kpis">
      ${tile(t('stats.kpi.total'), price.releases ? money(price.totalUSD) : '—',
        price.releases ? t('stats.kpi.totalNote', { n: price.releases, cond }) : t('stats.kpi.totalEmpty'), 'total')}
      ${tile(t('stats.kpi.median'), price.releases ? money(price.medianUSD) : '—',
        price.releases ? t('stats.kpi.medianNote', { min: money(price.minUSD), max: money(price.maxUSD) }) : t('stats.kpi.medianEmpty'), 'median')}
      ${tile(t('stats.kpi.seller'), topSeller ? t('common.records', { n: topSeller.count }) : '—',
        topSeller ? t('stats.kpi.sellerNote', { seller: esc(topSeller.name), subtotal: formatPrice(topSeller.subtotal, topSeller.currency), shipping: sellerShipping() }) : t('stats.kpi.sellerEmpty'), 'seller')}
    </div>`;

  // ── Gráficos de barras (HTML/CSS) ──
  const bars = (rows, max) => rows.map(r => `
    <li class="st-bar">
      <span class="st-bar__label" title="${r.title || r.label}">${r.label}</span>
      <span class="st-bar__track"><span class="st-bar__fill ${r.tone ? 'st-bg-' + r.tone : ''}" style="width:${max > 0 ? Math.max(r.n > 0 ? 3 : 0, Math.round((r.n / max) * 100)) : 0}%"></span></span>
      <span class="st-bar__value st-num">${r.value != null ? r.value : r.n}</span>
    </li>`).join('');
  const card = (key, title, sub, body) => `
    <div class="stats-card-rich st-chart" data-chart="${key}">
      <h3 class="st-chart__title">${title}</h3>
      ${sub ? `<p class="st-chart__sub">${sub}</p>` : ''}
      ${body}
    </div>`;

  const charts = [];
  if (price.releases > 0) {
    const b = stats.priceBuckets;
    const rangeLabel = (x, i) => i === 0 ? t('stats.range.under', { to: money(x.toUSD) })
      : x.toUSD === Infinity ? t('stats.range.over', { from: money(x.fromUSD) }) : t('stats.range.between', { from: money(x.fromUSD), to: money(x.toUSD) });
    const maxB = Math.max(...b.map(x => x.count));
    charts.push(card('prices', t('stats.prices.title'),
      t('stats.prices.sub', { cond }),
      `<ul class="st-bars">${bars(b.map((x, i) => ({ label: rangeLabel(x, i), n: x.count, tone: 'blue' })), maxB)}</ul>`));

    const top = stats.countries.slice(0, 6);
    const rest = stats.countries.length - top.length;
    charts.push(card('countries', t('stats.countries.title'),
      t('stats.countries.sub'),
      `<ul class="st-bars">${bars(top.map(c => ({ label: esc(I18n.countryName(c.country)), title: `${esc(I18n.countryName(c.country))}: ${t('common.shops', { n: c.sellers })}`, n: c.releases, tone: 'blue' })), top.length ? top[0].releases : 0)}</ul>
       ${rest > 0 ? `<p class="st-chart__foot">${t('stats.countries.more', { n: rest })}</p>` : ''}`));

    const graded = stats.conditions.reduce((s, c) => s + c.count, 0);
    const maxC = Math.max(0, ...stats.conditions.map(c => c.count));
    charts.push(card('conditions', t('stats.conditions.title'),
      graded > 0 ? t('stats.conditions.sub', { good: I18n.formatNumber(stats.goodCopies), n: graded, pct: pct(stats.goodCopies, graded) }) : '',
      `<ul class="st-bars">${bars(stats.conditions.map(c => ({ label: c.grade, n: c.count, tone: ['M', 'NM', 'VG+'].includes(c.grade) ? 'ok' : 'warn' })), maxC)}</ul>
       ${stats.ungraded > 0 ? `<p class="st-chart__foot">${t('stats.conditions.noData', { n: stats.ungraded })}</p>` : ''}`));
  }

  const lists = [];
  const discRow = (r) => `
    <li class="st-disc">
      <button type="button" class="st-disc__text st-open" ${discInspectAttrs(r.listing.releaseId, r.listing)}><b class="st-disc__title" title="${esc(r.want && r.want.title)}">${esc(r.want && r.want.title)}</b><span class="st-disc__artist">${esc(r.want && r.want.artist)}</span></button>
      <a class="st-disc__price st-num" href="${esc(offerUrl(r.listing))}" target="_blank" title="${t('stats.cheapestCopy')}">${money(r.priceUSD)} ↗</a>
    </li>`;

  if (stats.favorites.total > 0) {
    const fav = stats.favorites;
    lists.push(card('favorites', t('stats.favorites.title'),
      t('stats.favorites.sub', { found: I18n.formatNumber(fav.available.length), n: fav.total, country, cond }),
      discPagesHTML('favorites', fav.available, discRow)));
  }
  if (stats.singleCopy.length > 0) {
    lists.push(card('single', t('stats.single.title'),
      t('stats.single.sub', { n: stats.singleCopy.length, country, cond }),
      discPagesHTML('single', stats.singleCopy, discRow)));
  }

  if (stats.releases.length > 0) lists.push(salesHistoryCard(stats.releases, { card, discRow }));

  const chartsHtml = (charts.length || lists.length)
    ? `${charts.length ? `<div class="st-charts st-charts--bars">${charts.join('')}</div>` : ''}
       ${lists.length ? `<div class="st-charts st-charts--lists${lists.length === 1 ? ' st-charts--single' : lists.length === 3 ? ' st-charts--three' : ''}">${lists.join('')}</div>` : ''}`
    : `<p class="st-empty">${t('stats.empty', { country })}</p>`;

  return `<section class="st-insights" aria-label="${t('stats.aria')}">${hero}${kpis}${chartsHtml}</section>`;
}

if (typeof window !== 'undefined') {
  window.renderStatsInsights = renderStatsInsights;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { renderStatsInsights };
}
