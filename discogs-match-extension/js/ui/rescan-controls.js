/**
 * Botones de reescaneo puntual (sin caché): un disco (↻ en cada fila) o todos los discos de un vendedor.
 * Delega en rescanReleases (scanner.js). Usa globales de state.js / renderers en tiempo de ejecución.
 */

// Botón ↻ de un disco. extraClass permite ajustar el tamaño según la fila.
function renderRescanReleaseButton(releaseId, extraClass = 'w-8 h-8') {
  return `<button type="button" class="btn-rescan-release ${extraClass} border border-hairline-light hover:border-pitch-black flex items-center justify-center text-pitch-black transition-colors cursor-pointer disabled:opacity-50" data-release-id="${escapeHTML(String(releaseId))}" aria-label="Reescanear este disco" data-tooltip="Volver a consultar Discogs para este disco (sin caché)" data-tooltip-pos="left"><span class="material-symbols-outlined text-[15px] pointer-events-none">refresh</span></button>`;
}

// Discos de la wantlist que tiene en venta un vendedor (sin repetir).
function wantsOfSeller(sellerName) {
  const seller = (state.groupedSellers || []).find(s => s.name === sellerName);
  const ids = new Set(((seller && seller.listings) || []).map(l => String(l.releaseId)));
  return (state.wants || []).filter(w => ids.has(String(w.id)));
}

async function runRescanFromButton(btn, items, doneMessage) {
  if (state.isScanning) {
    showToast('Ya hay un escaneo en curso. Esperá a que termine.', 'info', 3000);
    return;
  }
  if (items.length === 0) return;
  btn.disabled = true;
  btn.innerHTML = `<span class="font-mono text-[9px] font-bold pointer-events-none">0/${items.length}</span>`;
  try {
    const done = await rescanReleases(items, (d, total) => {
      btn.innerHTML = `<span class="font-mono text-[9px] font-bold pointer-events-none">${d}/${total}</span>`;
    });
    showToast(doneMessage(done), 'success', 3500);
  } catch (e) {
    log(`Error al reescanear: ${e.message}`, 'error');
    showToast(`No se pudo reescanear: ${e.message}`, 'error', 4000);
  }
  const statsView = document.getElementById('stats-view');
  if (statsView && statsView.style.display !== 'none') calculateAndRenderStats();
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
      runRescanFromButton(releaseBtn, want ? [want] : [], () => `Disco actualizado: ${want.artist} — ${want.title}`);
    } else {
      const name = sellerBtn.getAttribute('data-seller-name');
      runRescanFromButton(sellerBtn, wantsOfSeller(name), (n) => `${name}: ${n} discos actualizados`);
    }
  }, true);
}

if (typeof window !== 'undefined') {
  window.renderRescanReleaseButton = renderRescanReleaseButton;
}
