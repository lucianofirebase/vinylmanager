/**
 * Botones de reescaneo puntual (sin caché): un disco (↻ en cada fila) o todos los discos de un vendedor.
 * Delega en rescanReleases (scanner.js). Usa globales de state.js / renderers en tiempo de ejecución.
 */

// Botón ↻ de un disco. extraClass permite ajustar el tamaño según la fila.
function renderRescanReleaseButton(releaseId, extraClass = 'w-8 h-8') {
  return `<button type="button" class="btn-rescan-release ${extraClass} border border-hairline-light hover:border-pitch-black flex items-center justify-center text-pitch-black transition-colors cursor-pointer disabled:opacity-50" data-release-id="${escapeHTML(String(releaseId))}" aria-label="Reescanear este disco" data-tooltip="Volver a consultar Discogs para este disco (sin caché)" data-tooltip-pos="left"><span class="material-symbols-outlined text-[15px] pointer-events-none">refresh</span></button>`;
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
    showToast('Ya hay un escaneo en curso. Esperá a que termine.', 'info', 3000);
    return;
  }
  if (items.length === 0) return;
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
    const done = await rescanReleases(items, showProgress);
    showToast(doneMessage(done), 'success', 3500);
  } catch (e) {
    log(`Error al reescanear: ${e.message}`, 'error');
    showToast(`No se pudo reescanear: ${e.message}`, 'error', 4000);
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
    // Las tarjetas se vuelven a dibujar solas; los botones fijos (RE-ANALIZAR) hay que restaurarlos.
    if (btn.isConnected) {
      if (labelEl) labelEl.textContent = original;
      else btn.innerHTML = original;
      btn.disabled = false;
    }
  }
  if (state.currentTab === 'stats') calculateAndRenderStats();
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
      runRescanFromButton(releaseBtn, want ? [want] : [], () => `Disco actualizado: ${want.artist} — ${want.title}`,
        [releaseBtn.closest('.seller-listing-row, .not-for-sale-row')]);
    } else {
      const name = sellerBtn.getAttribute('data-seller-name');
      runRescanFromButton(sellerBtn, wantsOfSeller(name), (n) => `${name}: ${n} discos actualizados`,
        [sellerBtn.closest('.seller-card')]);
    }
  }, true);
}

if (typeof window !== 'undefined') {
  window.renderRescanReleaseButton = renderRescanReleaseButton;
  window.wantsOfSellers = wantsOfSellers;
  window.runRescanFromButton = runRescanFromButton;
}
