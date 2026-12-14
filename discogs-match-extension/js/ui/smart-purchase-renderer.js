/**
 * Vinyl Stock Manager • Smart Purchase Renderer (js/ui/smart-purchase-renderer.js)
 * HTML y eventos de la tarjeta "compra inteligente" (opción A: más discos, opción B: mejor costo por disco;
 * una sola tarjeta si es la misma tienda).
 * Extraído de optimizer.js: renderSmartPurchase en la etapa 3.3, sin cambios de comportamiento
 * (snapshot test/characterization/renderSmartPurchase.json). Los cálculos viven en OptimizerService.
 * Usa globales de state.js (escapeHTML, formatPrice, getCountryFlag, upgradeDiscogsImageUrl) en tiempo de ejecución.
 */

// Temas de color de las opciones de la compra inteligente.
const SMART_PURCHASE_GALLERY_THEMES = {
  red: {
    coverHover: 'hover:border-prada-red',
    overflowBox: 'border-2 border-prada-red bg-prada-red-bg flex flex-col items-center justify-center text-prada-red font-mono hover:bg-prada-red',
    card: 'border-prada-red/70 hover:border-prada-red shadow-[4px_4px_0px_rgba(224,43,32,0.08)]',
    bar: 'bg-prada-red', numberHover: 'group-hover:bg-prada-red', label: 'bg-prada-red', highlight: 'text-prada-red',
    button: 'bg-prada-red hover:bg-prada-red-dark'
  },
  blue: {
    coverHover: 'hover:border-prada-blue',
    overflowBox: 'border-2 border-prada-blue bg-blue-50 flex flex-col items-center justify-center text-prada-blue font-mono hover:bg-prada-blue',
    card: 'border-prada-blue/70 hover:border-prada-blue shadow-[4px_4px_0px_rgba(29,78,216,0.08)]',
    bar: 'bg-prada-blue', numberHover: 'group-hover:bg-prada-blue', label: 'bg-prada-blue', highlight: 'text-emerald-800',
    button: 'bg-prada-blue-night hover:bg-prada-blue'
  }
};

// Galería de portadas de un vendedor: hasta maxCovers portadas, o una menos y una tarjeta "+N DISCOS" si tiene más.
function buildSmartPurchaseGalleryHtml(seller, theme, maxCovers = 6) {
  let galleryHtml = '';
  const totalListings = seller.listings.length;
  const showOverflow = totalListings > maxCovers;
  const sliceCount = showOverflow ? maxCovers - 1 : Math.min(totalListings, maxCovers);
  const itemsToRender = seller.listings.slice(0, sliceCount);

  itemsToRender.forEach(l => {
    const wantInfo = state.wants.find(w => String(w.id) === String(l.releaseId)) || {};
    const coverRaw = wantInfo.image || wantInfo.cover || wantInfo.thumb || wantInfo.coverImage || wantInfo.cover_image || l.image || '';
    const coverImg = upgradeDiscogsImageUrl(coverRaw);
    const condTag = (l.mediaCondition || 'VG+').toUpperCase();
    const condColor = condTag.includes('M') && !condTag.includes('NM') 
      ? 'bg-emerald-600' 
      : (condTag.includes('NM') ? 'bg-blue-600' : 'bg-amber-600');
    
    const imgHtml = coverImg 
      ? `<img alt="${escapeHTML(wantInfo.title || 'Vinyl')}" referrerpolicy="no-referrer" class="w-full h-full object-cover select-none group-hover/cover:scale-105 transition-transform duration-300" src="${escapeHTML(coverImg)}" loading="lazy"/>
         <div class="w-full h-full hidden items-center justify-center bg-stone-100 text-stone-400"><span class="material-symbols-outlined text-lg">album</span></div>`
      : `<div class="w-full h-full flex items-center justify-center bg-stone-100 text-stone-400"><span class="material-symbols-outlined text-lg">album</span></div>`;
    
    galleryHtml += `
      <div class="aspect-square bg-stone-100 border border-hairline-dark relative group/cover overflow-hidden ${theme.coverHover} transition-all shadow-xs" title="${escapeHTML((wantInfo.artist ? wantInfo.artist + ' - ' : '') + (wantInfo.title || 'Vinilo'))}">
        ${imgHtml}
        <span class="absolute bottom-1 right-1 ${condColor} text-pure-white text-[9px] font-mono font-bold px-1.5 py-0.5 shadow-sm">${escapeHTML(condTag)}</span>
      </div>
    `;
  });

  if (showOverflow) {
    const overflowCount = totalListings - sliceCount;
    galleryHtml += `
      <div class="aspect-square ${theme.overflowBox} hover:text-white transition-all cursor-pointer shadow-xs btn-scroll-to-seller group/more" data-scroll-to="${escapeHTML(seller.name)}" title="Ver todos los ${totalListings} discos de este vendedor">
        <span class="font-extrabold text-lg leading-none group-hover/more:scale-110 transition-transform">+${overflowCount}</span>
        <span class="text-[9px] uppercase tracking-wider font-bold mt-1">DISCOS</span>
      </div>
    `;
  }
  return galleryHtml;
}

// "Vende 50 · 12 pasan tus filtros": aclara que el lote cuenta solo lo que cumple tus filtros (p. ej. estado Mint).
function buildFilteredCountNote(seller) {
  const total = seller.forSaleTotal;
  if (!total || total <= seller.listings.length) return '';
  return `<div class="smart-purchase-filtered-note font-mono text-[10px] text-muted-graphite uppercase tracking-wider mt-1" title="El lote y los montos cuentan solo los discos que cumplen tus filtros actuales">
                Vende ${total} · ${seller.listings.length} pasan tus filtros
              </div>`;
}

// Etiqueta de envío gratis (desbloqueado, umbral o sin costo) junto al país.
function buildSmartPurchaseShippingTag(seller, shippingCost) {
  const tag = (bg, text, icon = true) => `
    <span class="text-[10px] font-mono tracking-wider uppercase ${bg} text-pure-white px-2 py-0.5 font-bold shadow-xs flex items-center gap-1">
      ${icon ? '<span class="material-symbols-outlined text-[13px]">local_shipping</span>' : ''} ${text}
    </span>`;
  if (seller.hasFreeShippingUnlocked) return tag('bg-emerald-700', 'ENVÍO GRATIS DESBLOQUEADO');
  const threshold = seller.freeShippingThreshold;
  if (threshold && threshold.amount > 0) return tag('bg-blue-700', `ENVÍO GRATIS &gt; ${formatPrice(threshold.amount, threshold.currency || seller.currency)}`);
  if (shippingCost === 0) return tag('bg-emerald-700', 'ENVÍO GRATIS', false);
  return '';
}

// Una opción de la compra inteligente. opt: { number, theme, label, highlight, data (candidato de OptimizerService), wide }.
function buildSmartPurchaseOptionCard({ number, theme, label, highlight, data, wide = false }) {
  const seller = data.seller;
  const count = seller.listings.length;
  const hasFreeShipping = seller.hasFreeShippingUnlocked || (seller.freeShippingThreshold && seller.freeShippingThreshold.amount > 0) || data.shippingCost === 0;
  const name = hasFreeShipping
    ? `<mark class="highlight-matched-text" style="background:#fde047; color:#000000; font-weight:900; padding:1px 6px; text-decoration:underline; text-decoration-color:#ca8a04; text-decoration-thickness:2px;">${escapeHTML(seller.name)}</mark>`
    : escapeHTML(seller.name);
  const shipping = data.shippingCost === 0 ? '<span class="text-emerald-700">GRATIS</span>' : formatPrice(data.shippingCost, seller.currency);
  const receiptCell = (first, tooltip, title, value, valueClass = 'text-pitch-black') => `
            <div class="${first ? '' : 'border-l border-hairline-light pl-3 '}cursor-help" data-tooltip="${tooltip}" data-tooltip-pos="top">
              <span class="text-[10px] uppercase tracking-wider text-muted-graphite font-semibold block">${title}</span>
              <span class="font-bold text-sm sm:text-base tracking-tight ${valueClass}">${value}</span>
            </div>`;
  const savings = data.estSavings > 0 ? `
          <p class="smart-purchase-savings font-mono text-xs text-emerald-800 font-semibold flex items-center gap-1.5 -mt-2">
            <span class="material-symbols-outlined text-[16px]">savings</span>
            Ahorrás ${formatPrice(data.estSavings, seller.currency)} de envío comprando los ${count} discos juntos.
          </p>` : '';

  return `
      <article class="smart-purchase-option border-2 ${theme.card} bg-pure-white p-6 sm:p-7 flex flex-col justify-between relative group transition-all${wide ? ' lg:col-span-2' : ''}">
        <div class="absolute top-0 left-0 right-0 h-1.5 ${theme.bar}"></div>
        <div class="flex flex-col gap-5 pt-1">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-start gap-3 sm:gap-4">
              <span class="w-10 h-10 border-2 border-pitch-black font-mono font-bold text-base flex items-center justify-center bg-ivory-warm text-pitch-black ${theme.numberHover} group-hover:text-pure-white transition-colors shrink-0 shadow-xs">
                ${number}
              </span>
              <div>
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-[10px] font-mono tracking-wider uppercase ${theme.label} text-pure-white px-2.5 py-1 font-bold shadow-xs">
                    ${label}
                  </span>
                  <span class="text-[11px] font-mono uppercase text-prada-blue font-semibold border border-blue-200 bg-blue-50 px-2 py-0.5">${getCountryFlag(seller.shipsFrom)} ${escapeHTML(seller.shipsFrom)}</span>
                  ${buildSmartPurchaseShippingTag(seller, data.shippingCost)}
                </div>
                <h2 class="font-sans font-extrabold text-xl sm:text-2xl uppercase tracking-tight mt-1.5 text-pitch-black">
                  ${name}
                  <span class="font-mono text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 ml-2 align-middle inline-block whitespace-nowrap">${seller.rating}% ${seller.ratingCount > 0 ? `(${seller.ratingCount.toLocaleString()} VOTOS)` : 'POSITIVO'}</span>
                </h2>
              </div>
            </div>
            <div class="text-right shrink-0">
              <span class="inline-block bg-emerald-50 border border-emerald-300 text-emerald-950 font-mono font-bold text-sm px-3 py-1 tracking-wider shadow-xs">
                ${formatPrice(data.avgCostPerPiece, seller.currency)} / DISCO
              </span>
              <div class="font-mono text-[11px] ${theme.highlight} font-bold uppercase tracking-wider mt-1.5 flex items-center justify-end gap-1">
                <span>★</span> ${highlight}
              </div>
              ${buildFilteredCountNote(seller)}
            </div>
          </div>

          <div class="flex flex-col gap-2.5">
            <div class="text-[11px] font-mono tracking-wider uppercase text-muted-graphite font-semibold">Sus discos de tu lista</div>
            <div class="grid ${wide ? '' : 'grid-cols-6'} gap-2 sm:gap-2.5"${wide ? ' style="grid-template-columns: repeat(auto-fill, minmax(76px, 1fr));"' : ''}>
              ${buildSmartPurchaseGalleryHtml(seller, theme, wide ? 10 : 6)}
            </div>
          </div>

          <div class="grid grid-cols-4 border border-hairline-dark py-3 font-mono bg-ivory-warm px-3 shadow-xs">
            ${receiptCell(true, 'Costo final de cada disco con el envío repartido', 'POR DISCO', formatPrice(data.avgCostPerPiece, seller.currency), 'text-emerald-800')}
            ${receiptCell(false, 'Suma de los precios de los discos, sin envío', 'DISCOS', formatPrice(data.subtotal, seller.currency))}
            ${receiptCell(false, 'Envío de todos los discos en un solo paquete', 'ENVÍO', shipping, 'text-prada-blue')}
            ${receiptCell(false, 'Discos + envío', 'TOTAL', formatPrice(data.totalCost, seller.currency))}
          </div>
          ${savings}
        </div>

        <div class="flex items-center gap-3 pt-5 mt-4">
          <button class="btn-scroll-to-seller flex-1 ${theme.button} text-pure-white text-xs font-mono font-bold py-3 uppercase tracking-wider transition-colors flex items-center justify-center gap-2 shadow-xs cursor-pointer" data-scroll-to="${escapeHTML(seller.name)}" type="button" data-tooltip="Ir a esta tienda en el ranking y abrir sus discos" data-tooltip-pos="top">
            <span class="material-symbols-outlined text-[16px]">inventory_2</span>
            <span>VER SUS ${count} DISCOS</span>
          </button>
          <a class="border-2 border-pitch-black text-pitch-black hover:bg-surface-low px-5 py-3 text-xs font-mono uppercase tracking-wider transition-colors flex items-center gap-1.5 font-bold cursor-pointer shrink-0" href="https://www.discogs.com/seller/${encodeURIComponent(seller.name)}/mywants" target="_blank" rel="noreferrer" aria-label="Abrir la tienda de ${escapeHTML(seller.name)} en Discogs" data-tooltip="Abrir la tienda de este vendedor con tus discos en Discogs" data-tooltip-pos="top">
            <span>VER EN DISCOGS</span>
            <span class="material-symbols-outlined text-[14px]">open_in_new</span>
          </a>
        </div>
      </article>`;
}

// Arma las opciones a partir de OptimizerService.calculateSmartPurchaseCandidates.
// Si la tienda con más discos es también la más barata, se muestra una sola tarjeta a lo ancho.
function buildSmartPurchaseHtml(candidates) {
  const a = candidates.sellerA;
  const b = candidates.sellerB;
  const countA = a.seller.listings.length;
  const coverage = `${countA} DISCOS · ${a.coveragePercent}%`;
  let cards;
  if (a.seller.name === b.seller.name) {
    cards = buildSmartPurchaseOptionCard({
      number: '01', theme: SMART_PURCHASE_GALLERY_THEMES.red, wide: true, data: a,
      label: 'MAYOR CATÁLOGO Y MÁS BARATO',
      highlight: `LA MEJOR EN LAS DOS (${coverage})`
    });
  } else {
    cards = buildSmartPurchaseOptionCard({
      number: '01', theme: SMART_PURCHASE_GALLERY_THEMES.red, data: a,
      label: 'OPCIÓN 1: MAYOR CATÁLOGO EN STOCK',
      highlight: `MAYOR CATÁLOGO (${coverage})`
    }) + buildSmartPurchaseOptionCard({
      number: '02', theme: SMART_PURCHASE_GALLERY_THEMES.blue, data: b,
      label: 'OPCIÓN 2: LOTE MÁS ECONÓMICO',
      highlight: `MENOR PRECIO PROMEDIO (${b.seller.listings.length} DISCOS)`
    });
  }
  return `
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 w-full">${cards}
    </div>
  `;
}

// Animación de entrada de la tarjeta (solo si Motion está cargado).
function revealSmartPurchase(smartPurchaseCard) {
  // Animate bento cards and savings counter
  if (window.Motion) {
    requestAnimationFrame(() => {
      window.Motion.revealBento('#smart-purchase-card');
      // Animate savings elements
      smartPurchaseCard.querySelectorAll('.savings-amount, [data-savings]').forEach(el => {
        window.Motion.revealSavings(el.id || null);
        if (!el.id) el.classList.add('savings-highlight', 'savings-amount');
      });
      // Animate bento inner cards
      smartPurchaseCard.querySelectorAll('.bento-cell, .bento-card, .smart-purchase-option').forEach(card => {
        card.classList.add('bento-card');
      });
    });
  }
}

// Botones que llevan a la tarjeta del vendedor (y la expanden) y al listado de resultados.
function bindSmartPurchaseEvents(smartPurchaseCard) {
  // Attach event listeners for scrolling to and auto-expanding seller cards
  smartPurchaseCard.querySelectorAll('[data-scroll-to]').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const sellerName = link.getAttribute('data-scroll-to');
      if (!sellerName) return;

      // Auto-expand seller listings accordion
      if (typeof expandSellerCard === 'function') {
        expandSellerCard(sellerName);
      }

      const targetCard = document.getElementById('seller-card-' + sellerName);
      if (targetCard) {
        targetCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  });

  const scrollBtn = document.getElementById('btn-scroll-to-results');
  if (scrollBtn) {
    scrollBtn.addEventListener('click', () => {
      const grid = document.getElementById('results-grid');
      if (grid) {
        grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }
}
