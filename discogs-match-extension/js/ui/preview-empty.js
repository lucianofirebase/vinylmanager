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
    'no-videos': { icon: 'music_off', text: () => t('player.empty.noVideos') },
    'offline': { icon: 'wifi_off', text: () => t('player.empty.offline'), retry: true },
    'api-error': { icon: 'cloud_off', text: () => t('player.empty.apiError'), retry: true },
    'all-failed': { icon: 'block', text: (why) => t('player.empty.allFailed', { why }) },
    'stopped': { icon: 'block', text: (why) => t('player.empty.stopped', { why }) },
    'stalled': { icon: 'hourglass_disabled', text: () => t('player.empty.stalled'), retry: true }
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
        r.retry ? '<button type="button" data-pp="retry" class="preview-player__action is-primary"><span class="material-symbols-outlined">refresh</span>' + t('player.retry') + '</button>' : '',
        `<a class="preview-player__action" href="${escapeHTML(links.youtube)}" target="_blank" rel="noopener noreferrer"><span class="material-symbols-outlined">search</span><span><span class="preview-player__action-long">${t('player.searchOn')} </span>YouTube</span></a>`,
        links.discogs ? `<a class="preview-player__action" href="${escapeHTML(links.discogs)}" target="_blank" rel="noopener noreferrer"><span class="material-symbols-outlined">open_in_new</span><span><span class="preview-player__action-long">${t('player.viewOn')} </span>Discogs</span></a>` : ''
      ].join('');
      actions.hidden = false;
      return r.text(why);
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
