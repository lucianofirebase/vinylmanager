/**
 * Copiar nombres de temas (js/ui/track-copy.js): en el detalle del disco, un botón por tema y otro para todos (uno
 * por renglón), para buscarlos en otro lado. Se copia solo el nombre, sin posición ni duración.
 */
function trackCopyButtonHTML(title) {
  const label = escapeHTML(t('tracklist.copy', { track: title }));
  return `<button type="button" class="track-copy" data-copy-track="${escapeHTML(title)}" aria-label="${label}" data-tooltip="${escapeHTML(t('tracklist.copyTip'))}" data-tooltip-pos="left"><span class="material-symbols-outlined" aria-hidden="true">content_copy</span></button>`;
}

document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-copy-track], [data-copy-tracks]');
  if (!btn) return;
  const one = btn.dataset.copyTrack;
  const names = one !== undefined ? [one]
    : [...document.querySelectorAll('#inspector-tracklist li:not(.is-part) > [data-copy-track]')].map(b => b.dataset.copyTrack);
  const ok = await copyTextToClipboard(names.join('\n'));
  showToast(!ok ? t('tracklist.copyFailed') : one !== undefined ? t('tracklist.copied', { track: one }) : t('tracklist.copiedAll', { n: names.length }), ok ? 'success' : 'error', 2500);
});
