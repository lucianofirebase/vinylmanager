/**
 * Vinyl Stock Manager • Smart Purchase Renderer (js/ui/smart-purchase-renderer.js)
 * HTML y eventos de la tarjeta "compra inteligente" (opción A: más discos, opción B: mejor costo por disco;
 * una sola tarjeta si es la misma tienda).
 * Extraído de optimizer.js: renderSmartPurchase en la etapa 3.3, sin cambios de comportamiento
 * (snapshot test/characterization/renderSmartPurchase.json). Los cálculos viven en OptimizerService.
 * Usa globales de state.js (escapeHTML, formatPrice, upgradeDiscogsImageUrl) en tiempo de ejecución.
 */

// Temas de color de las opciones de la compra inteligente.
const SMART_PURCHASE_GALLERY_THEMES = {
  red: { coverHover: '', overflowBox: 'covers-more' },
  blue: { coverHover: '', overflowBox: 'covers-more' }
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
    const condTag = (l.mediaCondition || t('common.noData')).toUpperCase();
    const condColor = !l.mediaCondition ? 'bg-stone-600' : condTag.includes('M') && !condTag.includes('NM') 
      ? 'bg-emerald-600' 
      : (condTag.includes('NM') ? 'bg-blue-600' : 'bg-amber-600');
    
    const imgHtml = coverImg 
      ? `<img alt="${escapeHTML(wantInfo.title || 'Vinyl')}" referrerpolicy="no-referrer" class="w-full h-full object-cover select-none group-hover/cover:scale-105 transition-transform duration-300" src="${escapeHTML(coverImg)}" loading="lazy"/>
         <div class="w-full h-full hidden items-center justify-center bg-stone-100 text-stone-400"><span class="material-symbols-outlined text-lg">album</span></div>`
      : `<div class="w-full h-full flex items-center justify-center bg-stone-100 text-stone-400"><span class="material-symbols-outlined text-lg">album</span></div>`;
    
    galleryHtml += `
      <div class="aspect-square bg-stone-100 border border-hairline-dark relative group/cover overflow-hidden ${theme.coverHover} transition-all shadow-xs" title="${escapeHTML((wantInfo.artist ? wantInfo.artist + ' - ' : '') + (wantInfo.title || t('smart.vinylFallback')))}">
        ${imgHtml}
        <span class="absolute bottom-1 right-1 ${condColor} text-pure-white text-[9px] font-mono font-bold px-1.5 py-0.5 shadow-sm">${escapeHTML(condTag)}</span>
      </div>
    `;
  });

  if (showOverflow) {
    const overflowCount = totalListings - sliceCount;
    galleryHtml += `
      <div class="aspect-square ${theme.overflowBox} hover:text-white transition-all cursor-pointer shadow-xs btn-scroll-to-seller group/more" data-scroll-to="${escapeHTML(seller.name)}" title="${t('smart.seeAllTip', { n: totalListings })}">
        <span class="font-extrabold text-lg leading-none group-hover/more:scale-110 transition-transform">+${overflowCount}</span>
        <span class="text-[9px] uppercase tracking-wider font-bold mt-1">${t('smart.records')}</span>
      </div>
    `;
  }
  return galleryHtml;
}

// "Vende 50 · 12 pasan tus filtros": aclara que el lote cuenta solo lo que cumple tus filtros (p. ej. estado Mint).
function buildFilteredCountNote(seller) {
  const total = seller.forSaleTotal;
  if (!total || total <= seller.listings.length) return '';
  return `<div class="smart-purchase-filtered-note font-mono text-[10px] text-muted-graphite uppercase tracking-wider mt-1" title="${t('smart.filteredTip')}">
                ${t('smart.filteredNote', { total, n: seller.listings.length })}
              </div>`;
}

// Etiqueta de envío gratis (desbloqueado, umbral o sin costo) junto al país.
function buildSmartPurchaseShippingTag(seller, shippingCost) {
  const tag = (kind, text) => `<span class="shop-tag${kind}">${text}</span>`;
  if (seller.hasFreeShippingUnlocked) return tag(' is-ok', t('smart.freeUnlocked'));
  const threshold = seller.freeShippingThreshold;
  if (threshold && threshold.amount > 0) return tag('', t('smart.freeOver', { amount: formatPrice(threshold.amount, threshold.currency || seller.currency) }));
  if (shippingCost === 0) return tag(' is-ok', t('smart.free'));
  return '';
}

// Una opción de la compra inteligente. opt: { theme, label, data (candidato de OptimizerService) }.
function buildSmartPurchaseOptionCard({ theme, label, data }) {
  const seller = data.seller;
  const count = seller.listings.length;
  const hasFreeShipping = seller.hasFreeShippingUnlocked || (seller.freeShippingThreshold && seller.freeShippingThreshold.amount > 0) || data.shippingCost === 0;
  const name = hasFreeShipping
    ? `<mark class="highlight-matched-text">${escapeHTML(seller.name)}</mark>`
    : escapeHTML(seller.name);
  const cost = (amount) => costText(amount, seller.currency, isShippingEstimated(seller, seller.listings, data.shippingCost));
  const shipping = data.shippingCost === 0 ? `<span class="text-emerald-700">${t('card.free')}</span>` : cost(data.shippingCost) + shippingNoteHTML(seller, seller.listings);
  const receiptCell = (tooltip, title, value) => `
            <div data-tooltip="${tooltip}" data-tooltip-pos="top"><dt>${title}</dt><dd>${value}</dd></div>`;
  // El ahorro = cada disco solo − todo junto. Es exacto solo si cada disco tiene su envío publicado (sin tabla de la
  // tienda, que es un estimado) y el pedido junto es el del carrito o tiene envío gratis; si no, lleva "≈".
  const savingsEstimated = isShippingEstimated(seller, seller.listings, data.shippingCost) || !seller.listings.every(l => isShippingExact(seller, [l]));
  const savings = data.estSavings > 0 ? `
          <p class="smart-purchase-savings">
            ${t('smart.savings', { amount: costText(data.estSavings, seller.currency, savingsEstimated), n: count })}${shippingNoteHTML(seller, seller.listings, { estimateOnly: savingsEstimated })}
          </p>` : '';

  return `
      <article class="smart-purchase-option shop-tone-${shopTone(seller.name)}">
        <p class="smart-label">${label}</p>
        <div class="smart-top">
          ${shopMarkHTML(seller.name)}<h2 class="shop-name">${name}</h2>
          <strong>${cost(data.totalCost)}</strong>
        </div>
        <p class="shop-meta">
          <span>${escapeHTML(I18n.countryName(seller.shipsFrom))}</span>
          <span>${shopRatingText(seller)}</span>
          ${buildSmartPurchaseShippingTag(seller, data.shippingCost)}
        </p>
        ${wantsBarHTML(seller.listings)}
        ${buildFilteredCountNote(seller)}
        <div class="smart-covers">${buildSmartPurchaseGalleryHtml(seller, theme, 6)}</div>
        <dl class="smart-receipt">
            ${receiptCell(t('smart.subtotalTip'), t('smart.records'), formatPrice(data.subtotal, seller.currency))}
            ${receiptCell(t('smart.shippingTip'), t('smart.shipping'), shipping)}
            ${receiptCell(t('smart.perRecordTip'), t('smart.perRecord'), cost(data.avgCostPerPiece))}
        </dl>
        ${savings}
        ${freeShippingGapHTML(seller, seller.listings)}
        <div class="smart-actions">
          ${cartButtonHTML(seller.listings, seller.name)}
          <button class="btn-scroll-to-seller shop-more" data-scroll-to="${escapeHTML(seller.name)}" type="button" data-tooltip="${t('smart.goToShopTip')}" data-tooltip-pos="top">${t('smart.seeTheir', { n: count })}</button>
          <a class="shop-act" href="https://www.discogs.com/seller/${encodeURIComponent(seller.name)}/mywants" target="_blank" rel="noreferrer" aria-label="${t('smart.openShopAria', { seller: escapeHTML(seller.name) })}" data-tooltip="${t('smart.openShopTip')}" data-tooltip-pos="top"><span class="material-symbols-outlined">open_in_new</span></a>
        </div>
      </article>`;
}

// Arma las opciones a partir de OptimizerService.calculateSmartPurchaseCandidates.
// Si la tienda con más discos es también la más barata, se muestra una sola tarjeta a lo ancho.
function buildSmartPurchaseHtml(candidates) {
  const a = candidates.sellerA;
  const b = candidates.sellerB;
  const cards = a.seller.name === b.seller.name
    ? buildSmartPurchaseOptionCard({ theme: SMART_PURCHASE_GALLERY_THEMES.red, data: a, label: t('smart.bothLabel') })
    : buildSmartPurchaseOptionCard({ theme: SMART_PURCHASE_GALLERY_THEMES.red, data: a, label: t('sort.count') })
      + buildSmartPurchaseOptionCard({ theme: SMART_PURCHASE_GALLERY_THEMES.blue, data: b, label: t('sort.cheap') });
  return `<div class="smart-options">${cards}</div>`;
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

// Abre la tarjeta del vendedor en el listado y la centra en pantalla (también la usa budget-planner-ui.js).
function scrollToSellerCard(sellerName) {
  if (!sellerName) return;
  // Auto-expand seller listings accordion
  if (typeof expandSellerCard === 'function') {
    expandSellerCard(sellerName);
  }
  const targetCard = document.getElementById('seller-card-' + sellerName);
  if (targetCard) {
    targetCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
    MotionPolish.spotlight(targetCard);
  }
}

// Botones que llevan a la tarjeta del vendedor (y la expanden) y al listado de resultados.
function bindSmartPurchaseEvents(smartPurchaseCard) {
  // Attach event listeners for scrolling to and auto-expanding seller cards
  smartPurchaseCard.querySelectorAll('[data-scroll-to]').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      scrollToSellerCard(link.getAttribute('data-scroll-to'));
    });
  });
}
