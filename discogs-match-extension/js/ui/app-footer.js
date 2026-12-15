/**
 * Footer: muestra la versión real de la extensión (manifest.json).
 * En la web estática no hay `chrome.runtime`: la versión queda oculta.
 */
(function () {
  function fillFooterVersion() {
    const el = document.getElementById('app-footer-version');
    const getManifest = window.chrome && chrome.runtime && chrome.runtime.getManifest;
    if (!el || typeof getManifest !== 'function') return;
    const version = getManifest.call(chrome.runtime)?.version;
    if (!version) return;
    el.textContent = `v${version}`;
    el.hidden = false;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fillFooterVersion);
  else fillFooterVersion();
})();
