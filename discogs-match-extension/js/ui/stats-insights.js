/**
 * Vinyl Stock Manager • Resumen de compra de la pestaña "Estadísticas" (js/ui/stats-insights.js)
 * Dibuja (HTML string) el resumen arriba de las listas: disponibilidad, cuánto cuesta la lista,
 * precios, países, estados y discos a mirar. Los números salen de WantlistStats.compute
 * (js/domain/wantlist-stats.js); los estilos viven en stats.css. Lo llama calculateAndRenderStats.
 */

function renderStatsInsights({ stats, classification, buyerCountryVal }) {
  const esc = (v) => escapeHTML(String(v == null ? '' : v));
  const money = (usd) => formatPrice(usd, 'USD');
  const flag = (c) => (typeof getCountryFlag === 'function' ? getCountryFlag(c) : '');
  const pct = (n, total) => (total > 0 ? Math.round((n / total) * 100) : 0);
  const country = esc(buyerCountryVal);
  const offerUrl = (l) => l.listingUrl || (l.listingId ? 'https://www.discogs.com/sell/item/' + encodeURIComponent(l.listingId) : 'https://www.discogs.com/release/' + encodeURIComponent(l.releaseId));

  // ── Disponibilidad: una barra apilada en vez de tres tarjetas sueltas ──
  const total = classification.totalWantsCount;
  const parts = [
    { key: 'ok', label: `Con envío a ${country}`, n: classification.wantsForSale.length },
    { key: 'warn', label: 'Hay copias, pero no envían', n: classification.wantsBlockedByShipping.length },
    { key: 'bad', label: 'Ninguna copia en Discogs', n: classification.wantsTrulyUnavailable.length },
    { key: 'pending', label: 'Sin verificar', n: classification.wantsUnverified.length }
  ].filter(p => p.n > 0 || p.key !== 'pending');

  const hero = `
    <div class="stats-card-rich st-hero">
      <span class="st-eyebrow">Tu lista en el mercado</span>
      <h2 class="st-hero__title"><b class="st-num st-tone-ok">${classification.wantsForSale.length}</b> de ${total} discos se consiguen con envío a ${country}</h2>
      <div class="st-stack" role="img" aria-label="${parts.map(p => `${p.label}: ${p.n}`).join(', ')}">
        ${parts.filter(p => p.n > 0).map(p => `<span class="st-stack__seg st-bg-${p.key}" style="flex-grow:${p.n}" title="${p.label}: ${p.n}"></span>`).join('') || '<span class="st-stack__seg st-bg-empty" style="flex-grow:1"></span>'}
      </div>
      <ul class="st-legend">
        ${parts.map(p => `<li class="st-legend__item" data-part="${p.key}"><i class="st-dot st-bg-${p.key}"></i><span>${p.label}</span><b class="st-num">${p.n}</b></li>`).join('')}
      </ul>
    </div>`;

  // ── Tres números clave ──
  const { price, topSeller } = stats;
  const tile = (label, value, note, key) => `
    <div class="stats-card-rich st-kpi" data-kpi="${key}">
      <span class="st-eyebrow">${label}</span>
      <span class="st-kpi__value st-num">${value}</span>
      <span class="st-kpi__note">${note}</span>
    </div>`;
  const kpis = `
    <div class="st-kpis">
      ${tile('Comprar todo lo disponible', price.releases ? money(price.totalUSD) : '—',
        price.releases ? `${price.releases} ${price.releases === 1 ? 'disco' : 'discos'}, la copia más barata de cada uno, sin envío` : 'Todavía no hay copias con envío a tu país', 'total')}
      ${tile('Precio típico por disco', price.releases ? money(price.medianUSD) : '—',
        price.releases ? `La mitad cuesta menos. Van de ${money(price.minUSD)} a ${money(price.maxUSD)}` : 'Sin precios todavía', 'median')}
      ${tile('Tienda con más discos tuyos', topSeller ? `${topSeller.count} ${topSeller.count === 1 ? 'disco' : 'discos'}` : '—',
        topSeller ? `${flag(topSeller.shipsFrom)} ${esc(topSeller.name)} · ${formatPrice(topSeller.subtotal, topSeller.currency)} + envío ≈ ${formatPrice(topSeller.shipping, topSeller.currency)}, todo en un paquete` : 'Sin tiendas todavía', 'seller')}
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
    const rangeLabel = (x, i) => i === 0 ? `Menos de ${money(x.toUSD)}`
      : x.toUSD === Infinity ? `${money(x.fromUSD)} o más` : `${money(x.fromUSD)} a ${money(x.toUSD)}`;
    const maxB = Math.max(...b.map(x => x.count));
    charts.push(card('prices', 'Precio más bajo de cada disco',
      `Cuántos discos de tu lista podés comprar en cada rango (sin envío).`,
      `<ul class="st-bars">${bars(b.map((x, i) => ({ label: rangeLabel(x, i), n: x.count, tone: 'blue' })), maxB)}</ul>`));

    const top = stats.countries.slice(0, 6);
    const rest = stats.countries.length - top.length;
    charts.push(card('countries', 'Desde dónde te los mandan',
      `Discos distintos que se consiguen desde cada país.`,
      `<ul class="st-bars">${bars(top.map(c => ({ label: `${flag(c.country)} ${esc(c.country)}`, title: `${esc(c.country)}: ${c.sellers} ${c.sellers === 1 ? 'tienda' : 'tiendas'}`, n: c.releases, tone: 'blue' })), top.length ? top[0].releases : 0)}</ul>
       ${rest > 0 ? `<p class="st-chart__foot">Y ${rest} ${rest === 1 ? 'país' : 'países'} más.</p>` : ''}`));

    const graded = stats.conditions.reduce((s, c) => s + c.count, 0);
    const maxC = Math.max(0, ...stats.conditions.map(c => c.count));
    charts.push(card('conditions', 'Estado de las copias',
      `${stats.goodCopies} de ${graded} copias en venta están en VG+ o mejor (${pct(stats.goodCopies, graded)}%).`,
      `<ul class="st-bars">${bars(stats.conditions.map(c => ({ label: c.grade, n: c.count, tone: ['M', 'NM', 'VG+'].includes(c.grade) ? 'ok' : 'warn' })), maxC)}</ul>`));
  }

  const lists = [];
  const discRow = (r) => `
    <li class="st-disc">
      <span class="st-disc__text"><b class="st-disc__title" title="${esc(r.want && r.want.title)}">${esc(r.want && r.want.title)}</b><span class="st-disc__artist">${esc(r.want && r.want.artist)}</span></span>
      <a class="st-disc__price st-num" href="${esc(offerUrl(r.listing))}" target="_blank" title="Ver la copia más barata en Discogs">${money(r.priceUSD)} ↗</a>
    </li>`;

  if (stats.favorites.total > 0) {
    const fav = stats.favorites;
    lists.push(card('favorites', '★ Tus favoritos',
      `${fav.available.length} de ${fav.total} favoritos se consiguen con envío a ${country}.`,
      fav.available.length ? `<ul class="st-discs">${fav.available.slice(0, 5).map(discRow).join('')}</ul>` : ''));
  }
  if (stats.singleCopy.length > 0) {
    lists.push(card('single', 'Una sola copia en venta',
      `${stats.singleCopy.length} ${stats.singleCopy.length === 1 ? 'disco tiene' : 'discos tienen'} una única copia con envío a ${country}. Si te interesan, no esperes.`,
      `<ul class="st-discs">${stats.singleCopy.slice(0, 5).map(discRow).join('')}</ul>`));
  }

  const chartsHtml = (charts.length || lists.length)
    ? `${charts.length ? `<div class="st-charts st-charts--bars">${charts.join('')}</div>` : ''}
       ${lists.length ? `<div class="st-charts${lists.length === 1 ? ' st-charts--single' : ''}">${lists.join('')}</div>` : ''}`
    : `<p class="st-empty">Cuando el análisis encuentre copias con envío a ${country}, acá vas a ver precios, países y estados.</p>`;

  return `<section class="st-insights" aria-label="Resumen de tu lista">${hero}${kpis}${chartsHtml}</section>`;
}

if (typeof window !== 'undefined') {
  window.renderStatsInsights = renderStatsInsights;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { renderStatsInsights };
}
