/**
 * Pre-escucha: barra fija abajo que reproduce los videos de YouTube que Discogs asocia a cada disco
 * (releases/{id}.videos, vía getReleaseDetails de modals.js), con cola de discos.
 *
 * Botones que la usan (delegación, sin listeners por botón):
 *   [data-preview-release="id"] (+ data-preview-title / -artist / -cover): escuchar ese disco.
 *   [data-preview-seller="nombre"]: escuchar todos los discos de esa tienda que pasan los filtros.
 * Se escucha en fase de captura para que el click no abra además el inspector de la fila.
 *
 * YouTube se controla por postMessage (la CSP de la extensión no permite cargar iframe_api.js).
 * En la extensión el video pasa por el puente yt-relay.html (ver buildYouTubeEmbedUrl en modals.js).
 */
(function () {
  const queue = [];        // { releaseId, title, artist, cover, tracks: null | [{ id, title }], track: 0, failed }
  let index = -1;
  let playing = false;
  let bar = null;
  let iframe = null;
  let progress = { current: 0, duration: 0 };
  let errorsInARow = 0;     // errores de YouTube seguidos: a los 3 se frena (no saltear todo en silencio)
  let volumeSent = false;   // el volumen se manda una vez por video, cuando YouTube ya responde
  const volume = createPreviewVolume((func, args) => command(func, args));
  const tracksByRelease = new Map(); // releaseId → temas ya leídos (no se vuelven a pedir al rearmar la cola)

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

  function itemsFromSeller(name) {
    const seller = (state.visibleSellers || state.groupedSellers || []).find(s => s.name === name);
    if (!seller) return [];
    return (seller.displayListings || seller.listings || []).map(l => {
      const w = wantInfo(l.releaseId);
      return { releaseId: String(l.releaseId), title: w.title || l.title || 'Disco', artist: w.artist || l.artist || '', cover: w.image || w.thumb || l.image || '' };
    });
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
      <button type="button" data-pp="queue" class="preview-player__queue-btn" aria-label="Ver cola" aria-expanded="false">
        <span class="material-symbols-outlined">queue_music</span><span class="preview-player__count">0</span>
      </button>
      <button type="button" data-pp="close" aria-label="Cerrar reproductor"><span class="material-symbols-outlined">close</span></button>
      <div class="preview-player__queue" hidden>
        <div class="preview-player__queue-head"><span>Cola</span><button type="button" data-pp="clear">Vaciar</button></div>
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

  // Mensajes del iframe de YouTube: progreso, cambios de estado y errores (video no embebible → siguiente).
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
    const item = queue[index];
    if (!item) return;
    errorsInARow++;
    const reason = YT_ERRORS[code] || 'error de YouTube';
    setPlaying(false);
    if (errorsInARow >= 3) {
      paintInfo(`No se pudo reproducir (${reason}, código ${code}). Frenado tras 3 errores seguidos.`);
      return;
    }
    paintInfo(`Tema no disponible: ${reason} (código ${code}) · siguiente…`);
    const at = item.track;
    setTimeout(() => { if (queue[index] === item && item.track === at) next(); }, 1500);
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

  // Carga los temas del disco actual (una consulta a Discogs por disco, con caché) y reproduce.
  async function playCurrent() {
    const item = queue[index];
    if (!item) return stop();
    paintInfo('Buscando audio…');
    if (!item.tracks && tracksByRelease.has(item.releaseId)) item.tracks = tracksByRelease.get(item.releaseId);
    if (!item.tracks) {
      const data = await getReleaseDetails(item.releaseId);
      if (queue[index] !== item) return; // cambió mientras esperaba
      item.tracks = ReleaseTracks.tracksFromRelease(data, extractYouTubeId);
      tracksByRelease.set(item.releaseId, item.tracks);
      if (!item.cover && data && data.thumb) item.cover = data.thumb;
    }
    const track = item.tracks[item.track];
    if (!track) {
      item.failed = true;
      paintInfo('Sin audio en Discogs · salteado');
      return setTimeout(() => { if (queue[index] === item) next(); }, 1200);
    }
    progress = { current: 0, duration: 0 };
    paintProgress();
    volumeSent = false;
    iframe.src = buildYouTubeEmbedUrl(track.id);
    setPlaying(true);
    paintInfo();
  }

  function paintInfo(status) {
    const item = queue[index];
    if (!item || !bar) return;
    const track = item.tracks && item.tracks[item.track];
    $('.preview-player__title').textContent = track && track.title ? track.title : item.title;
    $('.preview-player__meta').textContent = status ||
      [`${item.artist ? item.artist + ' — ' : ''}${item.title}`, item.tracks ? `tema ${item.track + 1} de ${item.tracks.length}` : ''].filter(Boolean).join(' · ');
    $('.preview-player__count').textContent = String(queue.length);
    paintQueue();
  }

  function paintQueue() {
    const list = $('.preview-player__queue-list');
    list.innerHTML = queue.map((it, i) => `
      <li class="${i === index ? 'is-current' : ''}${it.failed ? ' is-failed' : ''}">
        <button type="button" data-pp-jump="${i}">
          <span class="preview-player__queue-title">${escapeHTML(it.artist ? `${it.artist} — ${it.title}` : it.title)}</span>
          ${it.failed ? '<span class="preview-player__queue-note">sin audio</span>' : ''}
        </button>
      </li>`).join('');
  }

  function next() {
    const item = queue[index];
    if (item && item.tracks && item.track < item.tracks.length - 1) { item.track++; return playCurrent(); }
    if (index < queue.length - 1) { index++; queue[index].track = 0; return playCurrent(); }
    setPlaying(false);
    if (iframe) command('pauseVideo');
  }

  function prev() {
    const item = queue[index];
    if (progress.current > 5) return seekTo(0);
    if (item && item.track > 0) { item.track--; return playCurrent(); }
    if (index > 0) { index--; const p = queue[index]; p.track = p.tracks ? Math.max(p.tracks.length - 1, 0) : 0; return playCurrent(); }
    seekTo(0);
  }

  function stop() {
    queue.length = 0;
    index = -1;
    if (bar) { bar.remove(); bar = null; iframe = null; }
    document.body.classList.remove('has-preview-player');
    playing = false;
    markButtons();
  }

  function onBarClick(e) {
    const jump = e.target.closest('[data-pp-jump]');
    if (jump) { errorsInARow = 0; index = +jump.getAttribute('data-pp-jump'); queue[index].track = 0; return playCurrent(); }
    const el = e.target.closest('[data-pp]');
    if (!el) return;
    const action = el.getAttribute('data-pp');
    if (action === 'next' || action === 'prev') errorsInARow = 0; // el usuario retoma a mano
    if (action === 'toggle') { command(playing ? 'pauseVideo' : 'playVideo'); setPlaying(!playing); }
    if (action === 'next') next();
    if (action === 'prev') prev();
    if (action === 'close' || action === 'clear') stop();
    if (action === 'seek') {
      const r = el.getBoundingClientRect();
      seekTo(((e.clientX - r.left) / r.width) * progress.duration);
    }
    if (action === 'queue') {
      const panel = $('.preview-player__queue');
      panel.hidden = !panel.hidden;
      el.setAttribute('aria-expanded', String(!panel.hidden));
    }
  }

  // Reemplaza la cola y arranca por el primero. Si es el disco que ya suena, alterna pausa.
  function start(items) {
    if (!items.length) return;
    const current = queue[index];
    if (items.length === 1 && current && current.releaseId === items[0].releaseId) {
      command(playing ? 'pauseVideo' : 'playVideo');
      return setPlaying(!playing);
    }
    build();
    document.body.classList.add('has-preview-player');
    queue.length = 0;
    errorsInARow = 0;
    items.forEach(it => queue.push({ ...it, tracks: null, track: 0, failed: false }));
    index = 0;
    playCurrent();
  }

  // El botón del disco que suena muestra "pausa"/"sonando".
  function markButtons() {
    const current = queue[index];
    document.querySelectorAll('[data-preview-release]').forEach(btn => {
      const on = Boolean(current && btn.getAttribute('data-preview-release') === current.releaseId);
      btn.classList.toggle('is-previewing', on);
      const icon = btn.querySelector('.material-symbols-outlined');
      if (icon) icon.textContent = on && playing ? 'pause' : 'play_arrow';
    });
  }

  document.addEventListener('click', e => {
    const one = e.target.closest('[data-preview-release]');
    const lot = e.target.closest('[data-preview-seller]');
    if (!one && !lot) return;
    e.preventDefault();
    e.stopPropagation();
    start(one ? [itemFromButton(one)] : itemsFromSeller(lot.getAttribute('data-preview-seller')));
  }, true);

  window.PreviewPlayer = { start, next, prev, stop, volume, get queue() { return queue; }, get index() { return index; } };
})();
