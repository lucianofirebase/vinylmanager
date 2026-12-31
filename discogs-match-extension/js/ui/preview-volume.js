/**
 * Volumen de la pre-escucha: botón de silencio + barra que se arrastra. Es uno solo y se puede mostrar en varios lados
 * (mount): la barra de abajo (js/ui/preview-player.js) y el detalle de un disco (js/ui/inspector-player.js).
 * Se recuerda entre sesiones (localStorage, sirve en la extensión y en la web) y se manda a YouTube
 * con setVolume / mute / unMute cada vez que carga un video, porque cada video arranca con el suyo.
 */
(function () {
  const KEY = 'previewPlayerVolume';
  const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));

  function load() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY));
      if (v && typeof v.level === 'number') return { level: clamp(v.level), muted: Boolean(v.muted) };
    } catch { /* valor roto: se usa el de fábrica */ }
    return { level: 80, muted: false };
  }

  // sendCommand(func, args): manda un comando al reproductor de YouTube.
  function createPreviewVolume(sendCommand) {
    const vol = load();
    let roots = [];

    const markup = `
      <div class="preview-player__volume">
        <button type="button" data-pp-vol="mute" aria-label="${t('player.mute')}" data-i18n-aria-label="player.mute"><span class="material-symbols-outlined">volume_up</span></button>
        <div class="preview-player__track preview-player__vol-track" data-pp-vol="slider" role="slider" aria-label="${t('player.volume')}" data-i18n-aria-label="player.volume"
          aria-valuemin="0" aria-valuemax="100" tabindex="0"><div class="preview-player__vol-fill"></div></div>
      </div>`;

    const paint = () => roots.forEach(paintOne);

    function paintOne(root) {
      const silent = vol.muted || vol.level === 0;
      root.querySelector('[data-pp-vol="mute"] .material-symbols-outlined').textContent =
        silent ? 'volume_off' : (vol.level < 50 ? 'volume_down' : 'volume_up');
      root.querySelector('[data-pp-vol="mute"]').setAttribute('aria-label', silent ? t('player.unmute') : t('player.mute'));
      root.querySelector('[data-pp-vol="mute"]').setAttribute('data-i18n-aria-label', silent ? 'player.unmute' : 'player.mute');
      root.querySelector('.preview-player__vol-fill').style.width = `${silent ? 0 : vol.level}%`;
      const slider = root.querySelector('[data-pp-vol="slider"]');
      slider.setAttribute('aria-valuenow', String(silent ? 0 : vol.level));
      slider.setAttribute('aria-valuetext', `${silent ? 0 : vol.level}%`);
    }

    function apply() {
      sendCommand('setVolume', [vol.level]);
      sendCommand(vol.muted || vol.level === 0 ? 'mute' : 'unMute');
      paint();
    }

    function save() {
      try { localStorage.setItem(KEY, JSON.stringify(vol)); } catch { /* sin almacenamiento: dura la sesión */ }
    }

    // Cambio del usuario en la barra: también le llega al video del inspector (inspector-player.js).
    const announce = () => document.dispatchEvent(new CustomEvent('vsm:preview-volume'));

    // Cambio hecho en el video del inspector: se guarda y vale para la barra.
    function adopt(level, muted) {
      vol.level = clamp(level);
      vol.muted = Boolean(muted);
      save();
      apply();
    }

    function set(level) {
      vol.level = clamp(level);
      vol.muted = vol.level === 0;
      save();
      apply();
      announce();
    }

    function toggleMute() {
      if (vol.muted || vol.level === 0) {
        vol.muted = false;
        if (vol.level === 0) vol.level = 50;
      } else {
        vol.muted = true;
      }
      save();
      apply();
      announce();
    }

    function mount(el) {
      const root = el.querySelector('.preview-player__volume');
      roots = [...roots.filter(r => r.isConnected), root]; // la barra se arma de nuevo cada vez que se abre
      const slider = root.querySelector('[data-pp-vol="slider"]');
      const fromPointer = (e) => {
        const r = slider.getBoundingClientRect();
        set(((e.clientX - r.left) / r.width) * 100);
      };
      root.querySelector('[data-pp-vol="mute"]').addEventListener('click', toggleMute);
      slider.addEventListener('pointerdown', e => {
        slider.setPointerCapture(e.pointerId);
        fromPointer(e);
        const move = (ev) => fromPointer(ev);
        const up = () => { slider.removeEventListener('pointermove', move); slider.removeEventListener('pointerup', up); };
        slider.addEventListener('pointermove', move);
        slider.addEventListener('pointerup', up);
      });
      slider.addEventListener('keydown', e => {
        const step = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key];
        if (step) { e.preventDefault(); set((vol.muted ? 0 : vol.level) + step); }
        if (e.key === 'Home') set(0);
        if (e.key === 'End') set(100);
      });
      paint();
    }

    return { markup, mount, apply, set, adopt, toggleMute, get state() { return { ...vol }; } };
  }

  window.createPreviewVolume = createPreviewVolume;
})();
