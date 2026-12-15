/**
 * Pre-escucha: barra fija abajo que reproduce, disco por disco, los videos de YouTube que Discogs asocia
 * a cada disco (releases/{id}.videos, vía getReleaseDetails de modals.js). El botón de la lista despliega
 * los temas del disco que suena; al terminar el último tema se detiene (no pasa a otro disco).
 *
 * Botones que la usan (delegación, sin listeners por botón):
 *   [data-preview-release="id"] (+ data-preview-title / -artist / -cover): escuchar ese disco.
 * Se escucha en fase de captura para que el click no abra además el inspector de la fila.
 * Mientras hay un escaneo no se usa: se cierra al empezar y ▶ avisa en vez de abrirla (evita pedidos
 * a Discogs en paralelo al escaneo y errores; ver 'vsm:scanning-change' en state.js).
 *
 * YouTube se controla por postMessage (la CSP de la extensión no permite cargar iframe_api.js).
 * En la extensión el video pasa por el puente yt-relay.html (ver buildYouTubeEmbedUrl en modals.js).
 */
(function () {
  let disc = null;         // { releaseId, title, artist, cover, tracks: null | [{ id, title, failed? }], track: 0 }
  let playing = false;
  let bar = null;
  let iframe = null;
  let progress = { current: 0, duration: 0 };
  let errorsInARow = 0;     // errores de YouTube seguidos: a los 3 se frena (no saltear todo en silencio)
  let volumeSent = false;   // el volumen se manda una vez por video, cuando YouTube ya responde
  const volume = createPreviewVolume((func, args) => command(func, args));
  const tracksByRelease = new Map(); // releaseId → temas ya leídos (no se vuelven a pedir)

  const $ = (sel) => bar.querySelector(sel);
  const fmt = (s) => (s > 0 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');

  function wantInfo(releaseId) {
    return (state.wants || []).find(w => String(w.id) === String(releaseId)) || {};
  }

  function itemFromButton(btn) {
    const id = btn.getAttribute('data-preview-release');
    const w = wantInfo(id);
    return {
      releaseId: id,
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
    bar.setAttribute('aria-label', 'Pre-escucha');
    bar.innerHTML = `
      <div class="preview-player__video"><iframe title="Pre-escucha" allow="autoplay; encrypted-media" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
      <div class="preview-player__info">
        <div class="preview-player__title"></div>
        <div class="preview-player__meta"></div>
      </div>
      <div class="preview-player__controls">
        <button type="button" data-pp="prev" aria-label="Tema anterior"><span class="material-symbols-outlined">skip_previous</span></button>
        <button type="button" data-pp="toggle" class="preview-player__play" aria-label="Pausar"><span class="material-symbols-outlined">pause</span></button>
        <button type="button" data-pp="next" aria-label="Tema siguiente"><span class="material-symbols-outlined">skip_next</span></button>
      </div>
      <div class="preview-player__progress">
        <span class="preview-player__time" data-pp-time="current">0:00</span>
        <div class="preview-player__track" data-pp="seek" role="slider" aria-label="Posición" tabindex="0"><div class="preview-player__fill"></div></div>
        <span class="preview-player__time" data-pp-time="duration">0:00</span>
      </div>
      ${volume.markup}
      <button type="button" data-pp="queue" class="preview-player__queue-btn" aria-label="Ver temas del disco" aria-expanded="false" aria-controls="preview-player-tracks">
        <span class="material-symbols-outlined">queue_music</span><span class="preview-player__count">0</span>
      </button>
      <button type="button" data-pp="close" aria-label="Cerrar reproductor"><span class="material-symbols-outlined">close</span></button>
      <div class="preview-player__queue" id="preview-player-tracks" hidden>
        <div class="preview-player__queue-head"><span>Temas</span><button type="button" data-pp="queue" aria-label="Plegar la lista de temas"><span class="material-symbols-outlined">expand_more</span></button></div>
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
    command('seekTo', [Math.max(0, Math.min(sec, progress.duration - 1)), true]);
  }

  // Mensajes del iframe de YouTube: progreso, cambios de estado y errores (video no embebible → siguiente tema).
  window.addEventListener('message', e => {
    if (!iframe || e.source !== iframe.contentWindow) return;
    let data = e.data;
    try { if (typeof data === 'string') data = JSON.parse(data); } catch { return; }
    if (!data || typeof data !== 'object') return;
    const info = data.info;
    if (!volumeSent) { volumeSent = true; volume.apply(); }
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
  const YT_ERRORS = { 2: 'video no válido', 5: 'error del reproductor', 100: 'video eliminado o privado', 101: 'el autor no permite reproducirlo fuera de YouTube', 150: 'el autor no permite reproducirlo fuera de YouTube', 153: 'YouTube no acepta reproducirlo desde acá' };
  function onPlayerError(code) {
    const item = disc;
    const track = item && item.tracks && item.tracks[item.track];
    if (!track) return;
    track.failed = true;
    errorsInARow++;
    const reason = YT_ERRORS[code] || 'error de YouTube';
    setPlaying(false);
    if (errorsInARow >= 3) {
      paintInfo(`No se pudo reproducir (${reason}, código ${code}). Frenado tras 3 errores seguidos.`);
      return;
    }
    const last = item.track >= item.tracks.length - 1;
    paintInfo(`Tema no disponible: ${reason} (código ${code})${last ? '' : ' · siguiente…'}`);
    if (last) return;
    const at = item.track;
    setTimeout(() => { if (disc === item && item.track === at) next(); }, 1500);
  }

  function onState(s) {
    if (s === 0) return next();          // terminó el tema
    if (s === 1) { errorsInARow = 0; setPlaying(true); }
    if (s === 2) setPlaying(false);
  }

  function setPlaying(value) {
    playing = value;
    if (!bar) return;
    const btn = $('[data-pp="toggle"]');
    btn.querySelector('.material-symbols-outlined').textContent = value ? 'pause' : 'play_arrow';
    btn.setAttribute('aria-label', value ? 'Pausar' : 'Reproducir');
    markButtons();
  }

  function paintProgress() {
    const pct = progress.duration ? (progress.current / progress.duration) * 100 : 0;
    $('.preview-player__fill').style.width = `${Math.min(pct, 100)}%`;
    $('[data-pp-time="current"]').textContent = fmt(progress.current);
    $('[data-pp-time="duration"]').textContent = fmt(progress.duration);
  }

  // Carga los temas del disco (una consulta a Discogs por disco, con caché) y reproduce el actual.
  async function playCurrent() {
    const item = disc;
    if (!item) return stop();
    paintInfo('Buscando audio…');
    if (!item.tracks && tracksByRelease.has(item.releaseId)) item.tracks = tracksByRelease.get(item.releaseId);
    if (!item.tracks) {
      const data = await getReleaseDetails(item.releaseId);
      if (disc !== item) return; // cambió mientras esperaba
      item.tracks = ReleaseTracks.tracksFromRelease(data, extractYouTubeId);
      tracksByRelease.set(item.releaseId, item.tracks);
      if (!item.cover && data && data.thumb) item.cover = data.thumb;
    }
    const track = item.tracks[item.track];
    if (!track) {
      setPlaying(false);
      return paintInfo('Este disco no tiene audio en Discogs');
    }
    progress = { current: 0, duration: 0 };
    paintProgress();
    volumeSent = false;
    iframe.src = buildYouTubeEmbedUrl(track.id);
    setPlaying(true);
    paintInfo();
  }

  function paintInfo(status) {
    const item = disc;
    if (!item || !bar) return;
    const track = item.tracks && item.tracks[item.track];
    $('.preview-player__title').textContent = track && track.title ? track.title : item.title;
    $('.preview-player__meta').textContent = status ||
      [`${item.artist ? item.artist + ' — ' : ''}${item.title}`, item.tracks ? `tema ${item.track + 1} de ${item.tracks.length}` : ''].filter(Boolean).join(' · ');
    $('.preview-player__count').textContent = String(item.tracks ? item.tracks.length : 0);
    paintTracks();
  }

  // Lista desplegable con los temas del disco que suena.
  function paintTracks() {
    const tracks = (disc && disc.tracks) || [];
    $('.preview-player__queue-list').innerHTML = tracks.length ? tracks.map((t, i) => `
      <li class="${i === disc.track ? 'is-current' : ''}${t.failed ? ' is-failed' : ''}">
        <button type="button" data-pp-jump="${i}"${i === disc.track ? ' aria-current="true"' : ''}>
          <span class="preview-player__queue-title">${escapeHTML(t.title || `Tema ${i + 1}`)}</span>
          ${t.failed ? '<span class="preview-player__queue-note">no disponible</span>' : ''}
        </button>
      </li>`).join('') : `<li class="preview-player__queue-empty">${disc && disc.tracks ? 'Sin temas con audio' : 'Cargando temas…'}</li>`;
  }

  function next() {
    const item = disc;
    if (item && item.tracks && item.track < item.tracks.length - 1) { item.track++; return playCurrent(); }
    // Último tema: se queda en el disco (se escucha disco por disco).
    setPlaying(false);
    if (iframe) command('pauseVideo');
    if (item && item.tracks && item.tracks.length) paintInfo('Fin del disco');
  }

  function prev() {
    if (progress.current > 5) return seekTo(0);
    if (disc && disc.track > 0) { disc.track--; return playCurrent(); }
    seekTo(0);
  }

  function stop() {
    disc = null;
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
    if (jump && disc) { errorsInARow = 0; disc.track = +jump.getAttribute('data-pp-jump'); return playCurrent(); }
    const el = e.target.closest('[data-pp]');
    if (!el) return;
    const action = el.getAttribute('data-pp');
    if (action === 'next' || action === 'prev') errorsInARow = 0; // el usuario retoma a mano
    if (action === 'toggle') { command(playing ? 'pauseVideo' : 'playVideo'); setPlaying(!playing); }
    if (action === 'next') next();
    if (action === 'prev') prev();
    if (action === 'close') stop();
    if (action === 'queue') toggleTracks();
    if (action === 'seek') {
      const r = el.getBoundingClientRect();
      seekTo(((e.clientX - r.left) / r.width) * progress.duration);
    }
  }

  // Pone a sonar un disco desde su primer tema. Si es el disco que ya suena, alterna pausa.
  function start(item) {
    if (!item) return;
    if (state.isScanning) {
      showToast('La pre-escucha no está disponible mientras se escanea. Esperá a que termine.', 'info', 3500);
      return;
    }
    if (disc && disc.releaseId === item.releaseId) {
      command(playing ? 'pauseVideo' : 'playVideo');
      return setPlaying(!playing);
    }
    build();
    document.body.classList.add('has-preview-player');
    errorsInARow = 0;
    disc = { ...item, tracks: null, track: 0 };
    playCurrent();
  }

  // El botón del disco que suena muestra "pausa"/"sonando".
  function markButtons() {
    document.querySelectorAll('[data-preview-release]').forEach(btn => {
      const on = Boolean(disc && btn.getAttribute('data-preview-release') === disc.releaseId);
      btn.classList.toggle('is-previewing', on);
      const icon = btn.querySelector('.material-symbols-outlined');
      if (icon) icon.textContent = on && playing ? 'pause' : 'play_arrow';
    });
  }

  function syncScanLock(scanning) {
    document.body.classList.toggle('preview-locked', scanning);
    if (scanning && disc) stop();
  }
  document.addEventListener('vsm:scanning-change', e => syncScanLock(e.detail.scanning));
  if (state.isScanning) syncScanLock(true);

  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-preview-release]');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    start(itemFromButton(btn));
  }, true);

  window.PreviewPlayer = { start, next, prev, stop, volume, get disc() { return disc; } };
})();
