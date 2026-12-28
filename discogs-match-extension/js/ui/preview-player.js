/**
 * Pre-escucha: barra fija abajo que reproduce, disco por disco, los videos de YouTube que Discogs asocia
 * a cada disco (releases/{id}.videos, vía getReleaseDetails de modals.js). El botón de la lista despliega
 * los temas del disco que suena; al terminar el último tema se detiene (no pasa a otro disco).
 *
 * Botones que la usan (delegación, sin listeners por botón):
 *   [data-preview-release="id"] (+ data-preview-title / -artist / -cover): escuchar ese disco. Recuerda la tienda donde
 *   estaba el botón ([data-seller]): tocar el nombre del tema lleva a ese disco en esa tienda (js/ui/go-to-shop.js).
 * Se escucha en fase de captura para que el click no abra además el inspector de la fila.
 * Mientras hay un escaneo no se usa: se cierra al empezar y ▶ avisa en vez de abrirla (evita pedidos
 * a Discogs en paralelo al escaneo y errores; ver 'vsm:scanning-change' en state.js).
 *
 * YouTube se controla por postMessage (la CSP de la extensión no permite cargar iframe_api.js).
 * En la extensión el video pasa por el puente yt-relay.html (ver buildYouTubeEmbedUrl en modals.js).
 * Si el disco no se puede escuchar (sin videos, error de Discogs, videos bloqueados o que no cargan),
 * la barra muestra un estado vacío con salidas útiles (js/ui/preview-empty.js).
 * Los temas sin video que tienen adelanto de Apple Music (30 s, getApplePreviews de modals.js) se escuchan
 * con un <audio> (js/ui/preview-audio.js) en el lugar que les toca en el disco.
 */
(function () {
  let disc = null;         // { releaseId, title, artist, cover, seller, listingId, tracks: null | [{ id, title, failed? }], missing: [{ title }], track: 0 }
  let playing = false;
  // El inspector pidió pausa mientras la barra cargaba: cuando empiece a sonar, se pausa. Lo suelta el usuario
  // al tocar la barra o un botón de escuchar.
  let heldByInspector = false;
  let bar = null;
  let iframe = null;
  let progress = { current: 0, duration: 0 };
  let errorsInARow = 0;     // errores de YouTube seguidos: a los 3 se frena (no saltear todo en silencio)
  let volumeSent = false;   // el volumen se manda una vez por video, cuando YouTube ya responde
  let startAt = 0;          // segundo desde donde arranca el próximo tema que se cargue (al volver del inspector)
  const audio = createPreviewAudio({
    onProgress: (current, duration) => { progress = { current, duration }; if (bar) paintProgress(); },
    onState: (value) => { if (value) errorsInARow = 0; setPlaying(value); },
    onEnded: () => next(),
    onError: () => onPlayerError('apple')
  });
  const volume = createPreviewVolume((func, args) => { command(func, args); audio.command(func, args); });
  const isAudio = () => Boolean(disc && disc.tracks && disc.tracks[disc.track] && disc.tracks[disc.track].audio);
  const empty = createPreviewEmpty();
  const tracksByRelease = new Map(); // releaseId → { tracks, missing } ya leídos (no se vuelven a pedir)
  let loadTimer = null;     // si el video no da señales en loadTimeoutMs, se avisa que no carga
  let loadTimeoutMs = 15000;

  const $ = (sel) => bar.querySelector(sel);
  const fmt = (s) => (s > 0 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');

  function wantInfo(releaseId) {
    return (state.wants || []).find(w => String(w.id) === String(releaseId)) || {};
  }

  function itemFromButton(btn) {
    const id = btn.getAttribute('data-preview-release');
    const w = wantInfo(id);
    const shop = btn.closest('[data-seller]');
    const copy = btn.closest('.seller-listing-row')?.querySelector('[data-listing-id]');
    return {
      releaseId: id,
      seller: shop ? shop.dataset.seller : '',
      listingId: btn.dataset.previewListing || (copy ? copy.dataset.listingId : ''),
      title: btn.getAttribute('data-preview-title') || w.title || 'Disco',
      artist: btn.getAttribute('data-preview-artist') || w.artist || '',
      cover: btn.getAttribute('data-preview-cover') || w.image || w.thumb || w.cover_image || ''
    };
  }

  function build() {
    if (bar) return;
    bar = document.createElement('section');
    bar.id = 'preview-player';
    bar.className = 'preview-player';
    bar.setAttribute('aria-label', t('player.label'));
    bar.setAttribute('data-i18n-aria-label', 'player.label');
    bar.innerHTML = `
      <div class="preview-player__video">${empty.iconMarkup}<iframe title="${t('player.label')}" data-i18n-title="player.label" allow="autoplay; encrypted-media" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
      <div class="preview-player__info">
        <button type="button" data-pp="record" class="preview-player__title"></button>
        <div class="preview-player__meta"></div>
      </div>
      <div class="preview-player__controls">
        <button type="button" data-pp="prev" aria-label="${t('player.prev')}" data-i18n-aria-label="player.prev"><span class="material-symbols-outlined">skip_previous</span></button>
        <button type="button" data-pp="toggle" class="preview-player__play" aria-label="${t('player.pause')}" data-i18n-aria-label="player.pause"><span class="material-symbols-outlined">pause</span></button>
        <button type="button" data-pp="next" aria-label="${t('player.next')}" data-i18n-aria-label="player.next"><span class="material-symbols-outlined">skip_next</span></button>
      </div>
      <div class="preview-player__progress">
        <span class="preview-player__time" data-pp-time="current">0:00</span>
        <div class="preview-player__track" data-pp="seek" role="slider" aria-label="${t('player.seek')}" data-i18n-aria-label="player.seek" tabindex="0"><div class="preview-player__fill"></div></div>
        <span class="preview-player__time" data-pp-time="duration">0:00</span>
      </div>
      ${volume.markup}
      ${empty.actionsMarkup}
      <button type="button" data-pp="queue" class="preview-player__queue-btn" aria-label="${t('player.queue')}" data-i18n-aria-label="player.queue" aria-expanded="false" aria-controls="preview-player-tracks">
        <span class="material-symbols-outlined">queue_music</span><span class="preview-player__count">0</span>
      </button>
      <button type="button" data-pp="close" aria-label="${t('player.close')}" data-i18n-aria-label="player.close"><span class="material-symbols-outlined">close</span></button>
      <div class="preview-player__queue" id="preview-player-tracks" hidden>
        <div class="preview-player__queue-head"><span data-i18n="player.tracks">${t('player.tracks')}</span><button type="button" data-pp="queue" aria-label="${t('player.collapse')}" data-i18n-aria-label="player.collapse"><span class="material-symbols-outlined">expand_more</span></button></div>
        <ol class="preview-player__queue-list"></ol>
      </div>`;
    document.body.appendChild(bar);
    iframe = $('iframe');
    iframe.addEventListener('load', () => post({ event: 'listening', id: 'preview-player', channel: 'widget' }));
    bar.addEventListener('click', onBarClick);
    volume.mount(bar);
    bar.querySelector('[data-pp="seek"]').addEventListener('keydown', e => {
      if (e.key === 'ArrowRight') seekTo(progress.current + 10);
      if (e.key === 'ArrowLeft') seekTo(progress.current - 10);
    });
  }

  function post(msg) {
    if (iframe && iframe.contentWindow) iframe.contentWindow.postMessage(JSON.stringify(msg), '*');
  }
  function command(func, args = []) { post({ event: 'command', func, args, id: 'preview-player', channel: 'widget' }); }
  function seekTo(sec) {
    if (!progress.duration) return;
    if (isAudio()) return audio.seek(sec);
    command('seekTo', [Math.max(0, Math.min(sec, progress.duration - 1)), true]);
  }

  // Mensajes del iframe de YouTube: progreso, cambios de estado y errores (video no embebible → siguiente tema).
  window.addEventListener('message', e => {
    if (!iframe || e.source !== iframe.contentWindow) return;
    let data = e.data;
    try { if (typeof data === 'string') data = JSON.parse(data); } catch { return; }
    if (!data || typeof data !== 'object') return;
    const info = data.info;
    clearTimeout(loadTimer);
    if (empty.reasonOf(bar) === 'stalled') { empty.hide(bar); paintInfo(); } // tardó pero cargó
    if (!volumeSent) {
      volumeSent = true;
      volume.apply();
      if (startAt) { command('seekTo', [startAt, true]); startAt = 0; }
    }
    if (data.event === 'infoDelivery' && info) {
      if (typeof info.currentTime === 'number') progress.current = info.currentTime;
      if (typeof info.duration === 'number' && info.duration > 0) progress.duration = info.duration;
      if (typeof info.playerState === 'number') onState(info.playerState);
      paintProgress();
    } else if (data.event === 'onStateChange') {
      onState(typeof info === 'number' ? info : info && info.playerState);
    } else if (data.event === 'onError') {
      onPlayerError(typeof info === 'number' ? info : Number(info));
    }
  });

  // 100/101/150: ese video no existe o no se puede embeber → se saltea con aviso.
  // Otros (p. ej. 153: YouTube no acepta el sitio que lo embebe) fallan para todos los videos → se frena.
  const YT_ERRORS = { apple: 'player.appleFailed', 2: 'player.yt.invalid', 5: 'player.yt.player', 100: 'player.yt.removed', 101: 'player.yt.notEmbeddable', 150: 'player.yt.notEmbeddable', 153: 'player.yt.site' };
  function onPlayerError(code) {
    const item = disc;
    const track = item && item.tracks && item.tracks[item.track];
    if (!track) return;
    track.failed = true;
    errorsInARow++;
    const reason = t(YT_ERRORS[code] || 'player.yt.generic');
    if (code === 'apple') code = 'Apple';
    setPlaying(false);
    if (item.tracks.every(tr => tr.failed)) return showEmpty('all-failed', reason);
    if (errorsInARow >= 3) return showEmpty('stopped', t('player.reasonCode', { reason, code }));
    const to = nextPlayable(item);
    paintInfo(t('player.trackUnavailable', { reason, code }) + (to < 0 ? '' : t('player.nextSuffix')));
    if (to < 0) return;
    const at = item.track;
    setTimeout(() => { if (disc === item && item.track === at) { item.track = to; playCurrent(); } }, 1500);
  }
  const nextPlayable = (item) => item.tracks.findIndex((t, i) => i > item.track && !t.failed);

  // Estado vacío: se ocultan los controles y se dice qué pasó, con salidas (preview-empty.js).
  function showEmpty(reason, why) {
    const item = disc;
    if (!item || !bar) return;
    clearTimeout(loadTimer);
    setPlaying(false);
    audio.stop();
    if (item.tracks && item.tracks.length) command('pauseVideo');
    else {
      if (iframe.getAttribute('src')) iframe.src = 'about:blank'; // que no siga sonando el disco anterior
      $('.preview-player__queue').hidden = true;
      $('.preview-player__queue-btn').setAttribute('aria-expanded', 'false');
    }
    paintInfo(empty.show(bar, reason, item, why));
  }

  function onState(s) {
    if (s === 0) return next();          // terminó el tema
    if (s === 1) { errorsInARow = 0; setPlaying(true); }
    if (s === 2) setPlaying(false);
  }

  function setPlaying(value) {
    if (value && heldByInspector) {
      if (isAudio()) audio.pause(); else command('pauseVideo');
      value = false;
    }
    playing = value;
    if (!bar) return;
    const btn = $('[data-pp="toggle"]');
    MotionPolish.swapIcon(btn.querySelector('.material-symbols-outlined'), value ? 'pause' : 'play_arrow');
    btn.setAttribute('aria-label', value ? t('player.pause') : t('player.play'));
    btn.setAttribute('data-i18n-aria-label', value ? 'player.pause' : 'player.play');
    markButtons();
  }

  function paintProgress() {
    const pct = progress.duration ? (progress.current / progress.duration) * 100 : 0;
    $('.preview-player__fill').style.width = `${Math.min(pct, 100)}%`;
    $('[data-pp-time="current"]').textContent = fmt(progress.current);
    $('[data-pp-time="duration"]').textContent = fmt(progress.duration);
  }

  // Carga los temas del disco (una consulta a Discogs por disco, con caché) y reproduce el actual.
  // from: segundo desde donde arranca.
  async function playCurrent(from = 0) {
    startAt = from;
    const item = disc;
    if (!item) return stop();
    clearTimeout(loadTimer);
    empty.hide(bar);
    paintInfo(t('player.searching'));
    if (!item.tracks && tracksByRelease.has(item.releaseId)) Object.assign(item, tracksByRelease.get(item.releaseId));
    if (!item.tracks) {
      let data = null;
      try { data = await getReleaseDetails(item.releaseId); } catch { data = null; }
      if (disc !== item) return; // cambió mientras esperaba
      // Sin respuesta no se guarda nada: "Reintentar" vuelve a consultar.
      if (!data) return showEmpty(navigator.onLine === false ? 'offline' : 'api-error');
      const apple = await getApplePreviews(item.releaseId, data);
      if (disc !== item) return;
      const found = { tracks: ReleaseTracks.tracksFromRelease(data, extractYouTubeId, apple), missing: ReleaseTracks.tracksWithoutVideo(data, extractYouTubeId, apple) };
      tracksByRelease.set(item.releaseId, found);
      Object.assign(item, found);
      if (!item.cover && data.thumb) item.cover = data.thumb;
    }
    const track = item.tracks[item.track];
    if (!track) return showEmpty('no-videos');
    progress = { current: 0, duration: 0 };
    paintProgress();
    bar.classList.toggle('is-audio', Boolean(track.audio));
    $('.preview-player__video').style.backgroundImage = track.audio && item.cover ? `url("${String(item.cover).replace(/"/g, '%22')}")` : '';
    if (track.audio) {
      if (iframe.getAttribute('src') && iframe.getAttribute('src') !== 'about:blank') iframe.src = 'about:blank';
      audio.play(track.audio, startAt);
      setPlaying(true);
      return paintInfo();
    }
    audio.stop();
    volumeSent = false;
    iframe.src = buildYouTubeEmbedUrl(track.id);
    const at = item.track;
    loadTimer = setTimeout(() => { if (disc === item && item.track === at) showEmpty('stalled'); }, loadTimeoutMs);
    setPlaying(true);
    paintInfo();
  }

  // A qué tienda lleva el nombre del tema.
  function paintShop() {
    const title = $('.preview-player__title');
    title.disabled = !disc.seller;
    title.setAttribute('data-tooltip', disc.seller ? t('player.goToRecord', { seller: disc.seller }) : '');
  }

  function paintInfo(status) {
    const item = disc;
    if (!item || !bar) return;
    const track = item.tracks && item.tracks[item.track];
    const isEmpty = Boolean(empty.reasonOf(bar));
    paintShop();
    $('.preview-player__title').textContent = !isEmpty && track && track.title ? track.title : [item.artist, item.title].filter(Boolean).join(' — ');
    $('.preview-player__meta').textContent = status ||
      [`${item.artist ? item.artist + ' — ' : ''}${item.title}`, item.tracks ? t('player.trackOf', { i: item.track + 1, n: item.tracks.length }) : '',
        !isEmpty && track && track.audio ? t('player.applePreview') : ''].filter(Boolean).join(' · ');
    $('.preview-player__count').textContent = String(item.tracks ? item.tracks.length : 0);
    $('.preview-player__queue-btn').hidden = item.tracks ? !item.tracks.length : Boolean(empty.reasonOf(bar));
    paintTracks();
  }

  // Lista desplegable con los temas del disco que suena. Los que no se pueden escuchar (YouTube no
  // los deja, o el tema no tiene video en Discogs) se ven apagados y no se pueden elegir.
  function paintTracks() {
    const tracks = (disc && disc.tracks) || [];
    const missing = (disc && disc.missing) || [];
    const note = (text) => `<span class="preview-player__queue-note">${text}</span>`;
    const rows = tracks.map((tr, i) => `
      <li class="${i === disc.track ? 'is-current' : ''}${tr.failed ? ' is-failed' : ''}">
        <button type="button" data-pp-jump="${i}"${i === disc.track ? ' aria-current="true"' : ''}${tr.failed ? ' disabled' : ''}>
          <span class="preview-player__queue-title">${escapeHTML(tr.title || t('player.trackN', { i: i + 1 }))}</span>
          ${tr.failed ? note(t('player.unavailable')) : tr.audio ? note(t('player.appleTag')) : ''}
        </button>
      </li>`);
    if (missing.length) {
      rows.push(`<li class="preview-player__queue-sub">${t('player.noVideoOnDiscogs')}</li>`, ...missing.map(tr => `
      <li class="is-missing" aria-disabled="true"><span class="preview-player__queue-row">
        <span class="preview-player__queue-title">${escapeHTML(tr.title)}</span>${note(t('player.noVideo'))}
      </span></li>`));
    }
    $('.preview-player__queue-list').innerHTML = rows.length ? rows.join('')
      : `<li class="preview-player__queue-empty">${disc && disc.tracks ? t('player.noVideos') : t('player.loadingTracks')}</li>`;
  }

  function next() {
    const item = disc;
    const to = item && item.tracks ? nextPlayable(item) : -1;
    if (to >= 0) { item.track = to; return playCurrent(); }
    // Último tema: se queda en el disco (se escucha disco por disco).
    setPlaying(false);
    if (iframe) command('pauseVideo');
    audio.pause();
    if (item && item.tracks && item.tracks.length) paintInfo(t('player.end'));
  }

  function prev() {
    if (progress.current > 5) return seekTo(0);
    if (disc && disc.track > 0) { disc.track--; return playCurrent(); }
    seekTo(0);
  }

  function stop() {
    disc = null;
    audio.stop();
    clearTimeout(loadTimer);
    if (bar) { bar.remove(); bar = null; iframe = null; }
    document.body.classList.remove('has-preview-player');
    playing = false;
    markButtons();
  }

  function toggleTracks() {
    const panel = $('.preview-player__queue');
    panel.hidden = !panel.hidden;
    $('.preview-player__queue-btn').setAttribute('aria-expanded', String(!panel.hidden));
  }

  function onBarClick(e) {
    const jump = e.target.closest('[data-pp-jump]');
    if (jump && disc) {
      heldByInspector = false;
      errorsInARow = 0; disc.track = +jump.getAttribute('data-pp-jump'); return playCurrent();
    }
    const el = e.target.closest('[data-pp]');
    if (!el) return;
    heldByInspector = false;
    const action = el.getAttribute('data-pp');
    if (action === 'next' || action === 'prev') errorsInARow = 0; // el usuario retoma a mano
    if (action === 'toggle') togglePlay();
    if (action === 'next') next();
    if (action === 'prev') prev();
    if (action === 'close') stop();
    if (action === 'queue') toggleTracks();
    if (action === 'record') goToShopRecord(disc.seller, disc.releaseId, disc.listingId);
    if (action === 'retry') { errorsInARow = 0; playCurrent(); }
    if (action === 'seek') {
      const r = el.getBoundingClientRect();
      seekTo(((e.clientX - r.left) / r.width) * progress.duration);
    }
  }

  function togglePlay() {
    heldByInspector = false;
    if (isAudio()) { if (playing) audio.pause(); else audio.resume(); }
    else command(playing ? 'pauseVideo' : 'playVideo');
    setPlaying(!playing);
  }

  // Pone a sonar un disco desde su primer tema. Si es el disco que ya suena, alterna pausa.
  function start(item) {
    if (!item) return;
    if (state.isScanning) {
      showToast(t('player.scanLock'), 'info', 3500);
      return;
    }
    heldByInspector = false;
    if (disc && disc.releaseId === item.releaseId) {
      Object.assign(disc, { seller: item.seller, listingId: item.listingId }); // puede ser el mismo disco en otra tienda
      paintShop();
      return togglePlay();
    }
    build();
    document.body.classList.add('has-preview-player');
    errorsInARow = 0;
    disc = { ...item, tracks: null, missing: [], track: 0 };
    playCurrent();
  }

  // El botón del disco que suena muestra "pausa"/"sonando".
  function markButtons() {
    document.querySelectorAll('[data-preview-release]').forEach(btn => {
      const on = Boolean(disc && btn.getAttribute('data-preview-release') === disc.releaseId);
      btn.classList.toggle('is-previewing', on);
      const icon = btn.querySelector('.material-symbols-outlined');
      MotionPolish.swapIcon(icon, on && playing ? 'pause' : 'play_arrow');
    });
  }

  function syncScanLock(scanning) {
    document.body.classList.toggle('preview-locked', scanning);
    if (scanning && disc) stop();
  }
  document.addEventListener('vsm:scanning-change', e => syncScanLock(e.detail.scanning));
  // Cambio de idioma: los rótulos fijos tienen data-i18n-*; el texto de estado se vuelve a armar.
  document.addEventListener('vsm:language-change', () => { if (disc && bar && !empty.reasonOf(bar)) paintInfo(); });
  if (state.isScanning) syncScanLock(true);

  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-preview-release]');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    start(itemFromButton(btn));
  }, true);

  // Al cerrar el inspector sigue la barra. Si era este mismo disco, en el tema y el segundo por donde iba.
  function resumeFrom({ releaseId, id, audio: url, time }) {
    if (!disc || state.isScanning) return;
    heldByInspector = false;
    const at = disc.releaseId === String(releaseId) && disc.tracks
      ? disc.tracks.findIndex(tr => (url ? tr.audio === url : tr.id === id)) : -1;
    if (at >= 0 && at !== disc.track) {
      disc.track = at;
      return playCurrent(Math.floor(time));
    }
    if (at >= 0) {
      if (isAudio()) audio.seek(time);
      else if (!volumeSent) startAt = Math.floor(time); // todavía estaba cargando
      else command('seekTo', [Math.floor(time), true]);
    }
    if (!playing) togglePlay();
  }

  // Pausa sin cerrar la barra (lo usa el inspector cuando suena, para que no suenen dos cosas).
  // Si todavía está cargando (no suena aún), queda en espera y se pausa apenas empiece.
  function pause() {
    if (!disc) return;
    if (playing) togglePlay();
    heldByInspector = true;
  }

  window.PreviewPlayer = {
    start, next, prev, stop, pause, resumeFrom, volume,
    get disc() { return disc; },
    // Qué suena y por dónde va, para que el inspector siga el mismo tema.
    get now() {
      const track = disc && disc.tracks && disc.tracks[disc.track];
      return track ? { releaseId: String(disc.releaseId), id: track.id, audio: track.audio, title: track.title, time: progress.current, playing } : null;
    },
    get loadTimeoutMs() { return loadTimeoutMs; }, set loadTimeoutMs(ms) { loadTimeoutMs = ms; } // los tests lo acortan
  };
})();
