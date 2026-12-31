/**
 * Pre-escucha con audio directo (adelantos de 30 s de Apple Music, js/infrastructure/apple-previews.js).
 * La barra (preview-player.js) la usa para los temas sin video de YouTube: mismo manejo de progreso, fin,
 * error y volumen que el iframe de YouTube, con un <audio> en vez de postMessage.
 *
 * createPreviewAudio({ onProgress(current, duration), onState(playing), onEnded(), onError() })
 *   → { play(url, desde), pause(), resume(), seek(sec), stop(), command(func, args), active }
 * command recibe los mismos comandos de volumen que YouTube (setVolume / mute / unMute).
 */
function createPreviewAudio({ onProgress, onState, onEnded, onError }) {
  let audio = null;
  let volume = 0.8;
  let muted = false;

  function ensure() {
    if (audio) return audio;
    audio = new Audio();
    audio.preload = 'auto';
    audio.addEventListener('timeupdate', () => onProgress(audio.currentTime, audio.duration || 0));
    audio.addEventListener('loadedmetadata', () => onProgress(audio.currentTime, audio.duration || 0));
    audio.addEventListener('playing', () => onState(true));
    audio.addEventListener('pause', () => { if (!audio.ended) onState(false); });
    audio.addEventListener('ended', () => onEnded());
    audio.addEventListener('error', () => { if (audio.getAttribute('src')) onError(); });
    return audio;
  }

  function play(url, from = 0) {
    const a = ensure();
    a.volume = volume;
    a.muted = muted;
    a.src = url;
    if (from) a.currentTime = from;
    const p = a.play();
    if (p && p.catch) p.catch(() => {}); // autoplay bloqueado o cambio de tema: lo informan los eventos
  }

  function stop() {
    if (!audio) return;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }

  function command(func, args = []) {
    if (func === 'setVolume') volume = Math.max(0, Math.min(1, Number(args[0]) / 100));
    if (func === 'mute') muted = true;
    if (func === 'unMute') muted = false;
    if (audio) { audio.volume = volume; audio.muted = muted; }
  }

  return {
    play,
    stop,
    command,
    pause: () => audio && audio.pause(),
    resume: () => { if (audio) { const p = audio.play(); if (p && p.catch) p.catch(() => {}); } },
    seek: (sec) => { if (audio && audio.duration) audio.currentTime = Math.max(0, Math.min(sec, audio.duration - 0.5)); },
    get active() { return Boolean(audio && audio.getAttribute('src')); }
  };
}
