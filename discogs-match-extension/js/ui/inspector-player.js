/**
 * Reproductor del detalle de un disco (js/ui/inspector-player.js): video de YouTube o adelanto de Apple Music.
 * Con la barra de pre-escucha (preview-player.js) funcionan como uno solo:
 *  - si el disco que se abre es el que suena en la barra, sigue ese tema desde el segundo por donde iba;
 *  - cuando suena el detalle la barra queda en pausa, y al cerrarlo sigue la barra (en el tema y el segundo del
 *    detalle, si es el mismo disco). Si en el detalle se puso pausa, no se reanuda nada;
 *  - el volumen es el mismo: el elegido en la barra vale acá y el que se cambia en el video queda en la barra. Debajo del
 *    video hay otra barra de volumen (#inspector-volume), porque la de YouTube es muy chica en ese recuadro.
 *
 * InspectorPlayer: open(releaseId) · isOpen(releaseId) · autoplay(videos, título) · playVideo(id, título, segundo)
 *   · playAudio(url, título, segundo) · markTrack() · close()
 */
(function () {
  let releaseId = null;    // disco abierto en el detalle (null: cerrado)
  let current = null;      // { id | audio, title, time, startAt }
  let playing = false;
  let returnToBar = false; // la barra estaba sonando cuando empezó el detalle
  let ready = false;       // YouTube ya respondió: se le mandaron el volumen y el segundo de arranque
  let volumeSeen = null;   // volumen que informa el video; null hasta que confirma el nuestro
  let reported = {};
  let audio = null;

  const el = (id) => document.getElementById(id);
  const frame = () => el('inspector-youtube-iframe');

  function post(msg) {
    const f = frame();
    if (f && f.contentWindow) f.contentWindow.postMessage(JSON.stringify(msg), '*');
  }
  const volumeBox = el('inspector-volume');
  volumeBox.innerHTML = PreviewPlayer.volume.markup;
  PreviewPlayer.volume.mount(volumeBox);

  const command = (func, args = []) => post({ event: 'command', func, args, id: 'inspector', channel: 'widget' });

  function sendVolume() {
    const { level, muted } = PreviewPlayer.volume.state;
    const silent = muted || level === 0;
    if (audio) { audio.volume = level / 100; audio.muted = silent; }
    volumeSeen = null;
    if (current && current.id) { command('setVolume', [level]); command(silent ? 'mute' : 'unMute'); }
  }

  // El video arranca con su propio volumen: recién cuando informa el nuestro, lo que cambie después es del usuario.
  function readVolume(info) {
    if (typeof info.volume === 'number') reported.level = Math.round(info.volume);
    if (typeof info.muted === 'boolean') reported.muted = info.muted;
    if (reported.level === undefined || reported.muted === undefined) return;
    const now = `${reported.level}|${reported.muted}`;
    if (now === volumeSeen) return;
    const { level, muted } = PreviewPlayer.volume.state;
    if (volumeSeen === null) {
      if (now === `${level}|${muted || level === 0}`) volumeSeen = now;
      return;
    }
    volumeSeen = now;
    PreviewPlayer.volume.adopt(reported.level, reported.muted);
  }

  function onState(s) {
    if (s === 1) { playing = true; takeOver(); }
    if (s === 2 || s === 0) playing = false;
  }

  window.addEventListener('message', (e) => {
    const f = frame();
    if (!current || !current.id || !f || e.source !== f.contentWindow) return;
    let data = e.data;
    try { if (typeof data === 'string') data = JSON.parse(data); } catch { return; }
    if (!data || typeof data !== 'object') return;
    if (!ready) {
      ready = true;
      sendVolume();
      if (current.startAt > 0) command('seekTo', [current.startAt, true]);
    }
    const info = data.info;
    if (data.event === 'infoDelivery' && info) {
      if (typeof info.currentTime === 'number') current.time = info.currentTime;
      if (typeof info.playerState === 'number') onState(info.playerState);
      readVolume(info);
    } else if (data.event === 'onStateChange') {
      onState(typeof info === 'number' ? info : info && info.playerState);
    } else if (data.event === 'onError') {
      playing = false;
    }
  });
  document.addEventListener('vsm:preview-volume', sendVolume);

  // La barra se calla en cuanto empieza a sonar el detalle; se recuerda que venía sonando.
  function takeOver() {
    if (PreviewPlayer.now && PreviewPlayer.now.playing) returnToBar = true;
    PreviewPlayer.pause();
  }

  function begin(track, title, time) {
    const startAt = Math.max(0, Math.floor(Number(time) || 0));
    current = { ...track, title, time: startAt, startAt };
    playing = true;
    ready = false;
    reported = {};
    volumeSeen = null;
    volumeBox.hidden = false;
    takeOver();
    if (audio) { audio.pause(); audio.removeAttribute('src'); }
    if (el('inspector-now-playing')) el('inspector-now-playing').textContent = title;
    markTrack();
  }

  function playVideo(id, title, time = 0) {
    if (!id) return;
    begin({ id }, title, time);
    if (el('inspector-player-placeholder')) el('inspector-player-placeholder').style.display = 'none';
    if (frame()) frame().src = buildYouTubeEmbedUrl(id);
  }

  // Adelanto de Apple Music (30 s) de un tema sin video: el recuadro del video avisa qué se está escuchando.
  function playAudio(url, title, time = 0) {
    if (!url) return;
    if (frame()) frame().src = '';
    begin({ audio: url }, title, time);
    const placeholder = el('inspector-player-placeholder');
    if (placeholder) {
      placeholder.style.display = 'flex';
      placeholder.innerHTML = `
      <span class="material-symbols-outlined text-4xl text-prada-red">graphic_eq</span>
      <span class="text-xs uppercase font-mono font-bold tracking-wider">${escapeHTML(title)}</span>
      <span class="text-[10px] text-muted-graphite font-sans">${escapeHTML(t('player.applePreview'))}</span>`;
    }
    if (el('inspector-now-playing')) el('inspector-now-playing').textContent = title + ' · ' + t('player.applePreview');
    if (!audio) {
      audio = new Audio();
      audio.addEventListener('timeupdate', () => { if (current && current.audio) current.time = audio.currentTime; });
      audio.addEventListener('ended', () => { if (current && current.audio) playing = false; });
    }
    sendVolume();
    audio.src = url;
    if (current.startAt) audio.currentTime = current.startAt;
    const p = audio.play();
    if (p && p.catch) p.catch(() => {});
  }

  // Al abrir: el tema que ya suena en la barra si es este disco; si no, el primer video.
  function autoplay(videos, fallbackTitle) {
    const bar = PreviewPlayer.now;
    if (bar && bar.releaseId === String(releaseId) && bar.playing) {
      if (bar.audio) return playAudio(bar.audio, bar.title, bar.time);
      if (bar.id) return playVideo(bar.id, bar.title, bar.time);
    }
    const first = videos[0];
    if (first) playVideo(extractYouTubeId(first.uri), first.title || fallbackTitle);
  }

  // Marca el tema que suena en las dos listas del detalle (se vuelve a llamar cuando se redibujan).
  function markTrack() {
    const on = (row) => Boolean(current && (current.id ? row.dataset.videoId === current.id : row.dataset.audio === current.audio));
    document.querySelectorAll('#inspector-tracklist .tracklist-box__row').forEach(row => row.classList.toggle('is-playing', on(row)));
    document.querySelectorAll('#inspector-videos-list .btn-select-video').forEach(row => {
      row.classList.toggle('border-prada-red', on(row));
      row.classList.toggle('bg-red-50/50', on(row));
    });
  }

  function silence() {
    if (audio) { audio.pause(); audio.removeAttribute('src'); }
    if (frame()) frame().src = '';
    current = null;
    playing = false;
    volumeBox.hidden = true;
  }

  function open(id) {
    silence();
    releaseId = String(id);
    returnToBar = false;
  }

  function close() {
    if (releaseId === null) return;
    const back = returnToBar && playing && current ? { ...current, releaseId } : null;
    silence();
    releaseId = null;
    returnToBar = false;
    if (back) PreviewPlayer.resumeFrom(back);
  }

  window.InspectorPlayer = {
    open, close, autoplay, playVideo, playAudio, markTrack,
    isOpen: (id) => releaseId !== null && releaseId === String(id)
  };
})();
