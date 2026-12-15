/**
 * Estado vacío de la pre-escucha (js/ui/preview-player.js): cuando un disco no se puede escuchar acá
 * (sin videos, error de Discogs, sin conexión, videos que YouTube no deja reproducir o que no cargan).
 * La barra pasa a data-state="empty": se ocultan los controles de reproducción (player.css) y se
 * muestra qué pasó en una frase y salidas útiles: reintentar (si tiene sentido), buscar en YouTube y
 * abrir el disco en Discogs, en una pestaña nueva.
 */
(function () {
  // icon: Material Symbols; retry: el problema puede ser pasajero (se ofrece "Reintentar").
  const REASONS = {
    'no-videos': { icon: 'music_off', text: 'Este disco no tiene videos para escuchar en Discogs.' },
    'offline': { icon: 'wifi_off', text: 'Sin conexión a internet. Revisá la conexión y probá de nuevo.', retry: true },
    'api-error': { icon: 'cloud_off', text: 'No se pudo consultar Discogs. Probá de nuevo en un rato.', retry: true },
    'all-failed': { icon: 'block', text: (why) => `Ninguno de sus videos se puede reproducir acá (${why}).` },
    'stopped': { icon: 'block', text: (why) => `No se pudo reproducir (${why}). Frenado tras 3 errores seguidos.` },
    'stalled': { icon: 'hourglass_disabled', text: 'El video no carga. Revisá la conexión y probá de nuevo.', retry: true }
  };

  function createPreviewEmpty() {
    const iconMarkup = '<span class="preview-player__empty-icon" aria-hidden="true"><span class="material-symbols-outlined"></span></span>';
    const actionsMarkup = '<div class="preview-player__actions" hidden></div>';

    // item: { releaseId, artist, title }. Devuelve el texto del aviso (lo pinta preview-player en el meta).
    function show(bar, reason, item, why = '') {
      const r = REASONS[reason] || REASONS['no-videos'];
      const links = ReleaseTracks.searchLinks(item || {});
      bar.dataset.state = 'empty';
      bar.dataset.reason = reason;
      bar.querySelector('.preview-player__empty-icon .material-symbols-outlined').textContent = r.icon;
      const actions = bar.querySelector('.preview-player__actions');
      actions.innerHTML = [
        r.retry ? '<button type="button" data-pp="retry" class="preview-player__action is-primary"><span class="material-symbols-outlined">refresh</span>Reintentar</button>' : '',
        `<a class="preview-player__action" href="${escapeHTML(links.youtube)}" target="_blank" rel="noopener noreferrer"><span class="material-symbols-outlined">search</span><span><span class="preview-player__action-long">Buscar en </span>YouTube</span></a>`,
        links.discogs ? `<a class="preview-player__action" href="${escapeHTML(links.discogs)}" target="_blank" rel="noopener noreferrer"><span class="material-symbols-outlined">open_in_new</span><span><span class="preview-player__action-long">Ver en </span>Discogs</span></a>` : ''
      ].join('');
      actions.hidden = false;
      return typeof r.text === 'function' ? r.text(why) : r.text;
    }

    function hide(bar) {
      if (!bar || bar.dataset.state !== 'empty') return;
      delete bar.dataset.state;
      delete bar.dataset.reason;
      const actions = bar.querySelector('.preview-player__actions');
      actions.hidden = true;
      actions.innerHTML = '';
    }

    const reasonOf = (bar) => (bar && bar.dataset.state === 'empty' ? bar.dataset.reason : '');

    return { iconMarkup, actionsMarkup, show, hide, reasonOf };
  }

  window.createPreviewEmpty = createPreviewEmpty;
})();
