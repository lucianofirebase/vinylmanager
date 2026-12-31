/**
 * Vinyl Stock Manager • La lista de deseos se pone al día sola (js/ui/wantlist-auto-refresh.js)
 * Al abrir la app con una lista leída hace más de 6 horas, la vuelve a pedir a Discogs de fondo. Solo con la lista sin
 * resultados: no cambia un análisis que se está viendo, ni uno que se ofrece restaurar o seguir.
 *
 * WantlistAutoRefresh.start(): la pone al día si corresponde. La llaman app.js:initApp y scanner.js:checkScanSession, al
 *   abrir y cada vez que se dice que no a uno de esos análisis.
 * WantlistAutoRefresh.beforeScan(): si se quiere analizar en el medio, el análisis espera y arranca solo. Devuelve false si
 *   ya había otro esperando.
 */
const WantlistAutoRefresh = (() => {
  let running = null;
  let scanWaiting = false;
  const api = { start, beforeScan, pageLimitMs: 20000 }; // más que eso por página: queda la lista que había, para no frenar un análisis

  const offered = (id) => { const el = document.getElementById(id); return Boolean(el) && el.style.display !== 'none'; };
  const hasResults = () => state.isScanning || (state.allListings || []).length > 0;

  function isDue() {
    return DiscogsOAuth.isConnected() && (state.wants || []).length > 0 && !state.wantsLoading && !hasResults()
      && !offered('restore-offer-strip') && !offered('resume-modal') && !cacheRepository.isFreshReading(state.wantsReadAt);
  }

  const fetchPage = (url) => Promise.race([
    fetchDirect(url),
    new Promise((_, giveUp) => setTimeout(() => giveUp(new Error('too slow')), api.pageLimitMs))
  ]);

  async function refresh() {
    const current = state.wants;
    const before = current.slice();
    loadWantsBtn.disabled = true;
    loadWantsBtn.textContent = WantlistSync.progressText(0, current.length);
    try {
      const fresh = await downloadWantlist({
        fetchPage,
        onPage: () => {},
        onLoaded: (n, total) => { loadWantsBtn.textContent = WantlistSync.progressText(n, total); },
        onFallback: (e) => { throw e; } // nadie la pidió: no se abren pestañas de Discogs para leerla por la web
      });
      if (state.wants !== current || current.length !== before.length || hasResults()) return; // cambió en el medio: no se pisa
      state.wants = cacheRepository.restorePriorityFlags(state.username, WantlistSync.merge(current, fresh));
      state.wantsReadAt = Date.now();
      persistWantsCache();
      metricWantsCount.textContent = state.wants.length;
      calculateAndRenderStats();
      const { added, removed } = WantlistSync.diff(before, state.wants);
      if (!added.length && !removed.length) return;
      renderWantsListInManager(false);
      showToast(WantlistSync.summaryText(before, state.wants), 'success', 5000);
    } catch (e) {
      console.warn('[Wantlist] No se pudo poner al día la lista:', e.message);
      if (e.wantlist !== 'stale') showToast(t('wants.keptPrevious'), 'warning', 8000);
    } finally {
      if (!state.wantsLoading) { // si no, el botón ya es de la descarga de otra cuenta
        loadWantsBtn.innerHTML = loadWantsBtnHtml();
        loadWantsBtn.disabled = false;
      }
    }
  }

  function start() {
    if (!running && isDue()) running = refresh().finally(() => { running = null; });
  }

  async function beforeScan() {
    if (!running) return true;
    showToast(t('wants.scanAfterUpdate'), 'info', 5000);
    if (scanWaiting) return false;
    scanWaiting = true;
    await running;
    scanWaiting = false;
    return true;
  }

  return api;
})();
