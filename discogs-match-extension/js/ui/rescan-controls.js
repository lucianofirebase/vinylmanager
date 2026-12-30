/**
 * Botones de reescaneo puntual (sin caché): un disco (en su detalle y en los que nadie vende) o todos los discos de un vendedor.
 * Delega en rescanReleases (scanner.js). Usa globales de state.js / renderers en tiempo de ejecución.
 */

// Botón ↻ de un disco. extraClass permite ajustar el tamaño según la fila.
function renderRescanReleaseButton(releaseId, extraClass = 'w-8 h-8') {
  return `<button type="button" class="btn-rescan-release ${extraClass} border border-hairline-light hover:border-pitch-black flex items-center justify-center text-pitch-black transition-colors cursor-pointer disabled:opacity-50" data-release-id="${escapeHTML(String(releaseId))}" aria-label="${t('rescan.releaseAria')}" data-tooltip="${t('rescan.releaseTip')}" data-tooltip-pos="left"><span class="material-symbols-outlined text-[15px] pointer-events-none">refresh</span></button>`;
}

// Discos de la wantlist que tienen en venta esas tiendas (sin repetir).
function wantsOfSellers(sellers) {
  const ids = new Set((sellers || []).flatMap(s => (s && s.listings) || []).map(l => String(l.releaseId)));
  return (state.wants || []).filter(w => ids.has(String(w.id)));
}

function wantsOfSeller(sellerName) {
  return wantsOfSellers((state.groupedSellers || []).filter(s => s.name === sellerName));
}

// targets: elementos que se están actualizando; se ven desenfocados con un barrido animado mientras dura.
async function runRescanFromButton(btn, items, doneMessage, targets = []) {
  if (state.isScanning) {
    showToast(t('rescan.busy'), 'info', 3000);
    return;
  }
  if (items.length === 0 || isWantlistLoading()) return;
  // Un botón con [data-progress-label] muestra el avance en ese texto; si no, el avance reemplaza el ícono.
  const labelEl = btn.querySelector('[data-progress-label]');
  const original = labelEl ? labelEl.textContent : btn.innerHTML;
  const showProgress = (d, total) => {
    if (labelEl) labelEl.textContent = `${labelEl.dataset.progressText || 'REESCANEANDO'} ${d}/${total}`;
    else btn.innerHTML = `<span class="font-mono text-[9px] font-bold pointer-events-none">${d}/${total}</span>`;
  };
  const refreshing = targets.filter(Boolean);
  const icon = btn.querySelector('.material-symbols-outlined');
  refreshing.forEach(el => {
    el.classList.add('is-refreshing');
    el.setAttribute('aria-busy', 'true');
  });
  if (icon && labelEl) icon.classList.add('is-spinning');
  btn.disabled = true;
  showProgress(0, items.length);
  try {
    const read = await rescanReleases(items, showProgress);
    const failed = state.cancelRequested ? 0 : items.length - read;
    const message = [read ? doneMessage(read) : '', failed ? t('rescan.someFailed', { n: failed }) : ''].filter(Boolean).join('. ');
    if (message) showToast(message, failed ? 'warning' : 'success', failed ? 6000 : 3500);
    // También lo que se pagó por esos discos (los que no estén guardados), para la marca "vs ventas" de cada oferta.
    if (read) checkSalesHistory(items.map(w => w.id)).then(r => {
      if (r.status === 'login') showToast(t('sales.login'), 'info', 6000);
    });
  } catch (e) {
    log(t('rescan.errorLog', { msg: e.message }), 'error');
    showToast(e.read ? `${doneMessage(e.read)}. ${t('rescan.restKept', { msg: e.message })}` : t('rescan.errorToast', { msg: e.message }), 'error', e.read ? 7000 : 4000);
  } finally {
    refreshing.forEach(el => {
      el.classList.remove('is-refreshing');
      el.removeAttribute('aria-busy');
      if (el.isConnected) {
        el.classList.remove('restore-reveal');
        void el.offsetWidth;
        el.classList.add('restore-reveal');
        setTimeout(() => el.classList.remove('restore-reveal'), 700);
      }
    });
    if (icon) icon.classList.remove('is-spinning');
    // Las tarjetas se vuelven a dibujar solas; los botones fijos ("Actualizar estas tiendas") hay que restaurarlos.
    if (btn.isConnected) {
      if (labelEl) labelEl.textContent = original;
      else btn.innerHTML = original;
      btn.disabled = false;
    }
  }
  if (state.currentTab === 'stats') calculateAndRenderStats();
}

// Consulta rápida de stock (marketplace/stats): cuántas copias hay en venta en el mundo y desde qué precio,
// sin reescanear. No dice si envían al país del comprador: para eso está REESCANEAR.
function stockCheckBadge(stats) {
  if (stats.blocked) return '<span class="stock-check-badge font-mono text-[9px] font-bold uppercase border border-hairline-dark px-1.5 py-0.5">' + t('stock.blocked') + '</span>';
  if (stats.numForSale > 0) {
    const from = stats.lowestPrice ? t('stock.from', { price: escapeHTML(formatPrice(stats.lowestPrice.value, stats.lowestPrice.currency)) }) : '';
    return `<span class="stock-check-badge is-available font-mono text-[9px] font-bold uppercase border px-1.5 py-0.5">${t('stock.available', { n: stats.numForSale, from })}</span>`;
  }
  return '<span class="stock-check-badge font-mono text-[9px] font-bold uppercase border border-hairline-dark px-1.5 py-0.5 text-muted-graphite">' + t('stock.none') + '</span>';
}

// Una sola consulta de stock a la vez: el botón se vuelve a dibujar (habilitado) si Estadísticas se actualiza
// en el medio, así que no alcanza con deshabilitarlo. Dos seguidas duplicaban los pedidos a la API.
let stockCheckRunning = false;

async function runStockCheck(btn, wants, container) {
  if (!wants.length || btn.disabled) return;
  if (stockCheckRunning) {
    showToast(t('stock.busy'), 'info', 3000);
    return;
  }
  stockCheckRunning = true;
  try {
    return await runStockCheckNow(btn, wants, container);
  } finally {
    stockCheckRunning = false;
  }
}

async function runStockCheckNow(btn, wants, container) {
  const labelEl = btn.querySelector('[data-progress-label]');
  const original = labelEl.textContent;
  btn.disabled = true;
  let back = 0;
  let failed = 0;
  for (let i = 0; i < wants.length; i++) {
    labelEl.textContent = t('stock.checking', { i: i + 1, total: wants.length });
    const w = wants[i];
    const row = container && container.querySelector(`.not-for-sale-row[data-release-id="${CSS.escape(String(w.id))}"]`);
    try {
      const stats = await DiscogsMarketStats.fetchReleaseMarketStats(w.id, { currency: 'USD' });
      if (stats.numForSale > 0 && !stats.blocked) back++;
      if (row) {
        const slot = row.querySelector('.stock-check-slot');
        if (slot) slot.innerHTML = stockCheckBadge(stats);
      }
    } catch (e) {
      failed++;
      log(t('stock.errorLog', { id: w.id, msg: e.message }), 'error');
    }
  }
  if (btn.isConnected) { labelEl.textContent = original; btn.disabled = false; }
  const msg = back > 0
    ? t('stock.back', { back, total: wants.length })
    : t('stock.noneBack', { total: wants.length });
  showToast(failed ? t('stock.failed', { msg, failed }) : msg, back > 0 ? 'success' : 'info', 5000);
  return back;
}

if (typeof document !== 'undefined') {
  // Fase de captura: las filas tienen sus propios clics (inspeccionar, marcar); el botón no debe dispararlos.
  document.addEventListener('click', (e) => {
    const releaseBtn = e.target.closest('.btn-rescan-release');
    const sellerBtn = releaseBtn ? null : e.target.closest('.btn-rescan-seller');
    if (!releaseBtn && !sellerBtn) return;
    e.stopPropagation();
    e.preventDefault();
    if (releaseBtn) {
      const id = releaseBtn.getAttribute('data-release-id');
      const want = (state.wants || []).find(w => String(w.id) === String(id));
      runRescanFromButton(releaseBtn, want ? [want] : [], () => t('rescan.releaseDone', { artist: want.artist, title: want.title }),
        [releaseBtn.closest('.record__copy, .not-for-sale-row')]).then(repaintInspectorCopy);
    } else {
      const name = sellerBtn.getAttribute('data-seller-name');
      runRescanFromButton(sellerBtn, wantsOfSeller(name), (n) => t('rescan.sellerDone', { seller: name, n }),
        [sellerBtn.closest('.seller-card')]);
    }
  }, true);
}

if (typeof window !== 'undefined') {
  window.renderRescanReleaseButton = renderRescanReleaseButton;
  window.wantsOfSellers = wantsOfSellers;
  window.runRescanFromButton = runRescanFromButton;
  window.runStockCheck = runStockCheck;
}
