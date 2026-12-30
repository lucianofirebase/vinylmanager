/**
 * De quién es cada tema (js/ui/track-copy.js), en el detalle del disco: quiénes están en un disco de varios artistas, y
 * copiar un tema o todos (uno por renglón) como "Artista - Tema", para buscarlos en otro lado. Sin posición ni duración;
 * si no se sabe el artista, solo el tema. Los datos los arma ReleaseTracks.
 */
const TRACK_ARTISTS_SHOWN = 8;

// "Con Ana, Beto y 3 más"; '' si el disco es de alguien o Discogs no dice de quién es cada tema.
function trackArtistsText(releaseData) {
  const names = ReleaseTracks.trackArtists(releaseData);
  if (!names.length) return '';
  const rest = names.length - TRACK_ARTISTS_SHOWN;
  const list = rest > 1 ? [...names.slice(0, TRACK_ARTISTS_SHOWN), t('tracklist.moreArtists', { n: rest })] : names;
  return t('tracklist.artists', { names: new Intl.ListFormat(I18n.lang).format(list) });
}

function trackCopyButtonHTML({ by, title }) {
  const text = escapeHTML([by, title].filter(Boolean).join(' - '));
  const label = t('tracklist.copy', { track: text });
  return `<button type="button" class="track-copy" data-copy-track="${text}" aria-label="${label}" data-tooltip="${label}" data-tooltip-pos="left"><span class="material-symbols-outlined" aria-hidden="true">content_copy</span></button>`;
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
