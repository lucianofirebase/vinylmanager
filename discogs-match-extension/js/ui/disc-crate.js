/**
 * Vinyl Stock Manager • El cajón de discos en 3D (js/ui/disc-crate.js)
 * La escena que comparten el panel de "Al carrito" (cart-progress-panel.js) y el del análisis (scan-crate.js): un disco
 * flota sobre el cajón con el vinilo girando y cae adentro, o rebota si no se pudo. Estilos: cart-panel.css.
 * Con movimiento reducido no hay animación: los discos aparecen en el cajón.
 *
 * const crate = DiscCrate.mount(escena);   info = { id, title, artist, image }
 * crate.hover(info, key)        ese disco flota sobre el cajón (si ya está, no se reinicia)
 * crate.isHovering(key)         ¿es el que está flotando?
 * crate.wait()                  flota una tapa sin datos
 * crate.drop(ok, info, done)    cae (o rebota); done() al terminar. Devuelve el temporizador, para cortarlo
 * crate.settle(info)            termina ya: si estaba cayendo, queda adentro
 * crate.clear()                 cajón vacío;  crate.burst() → papelitos
 */
const DiscCrate = (() => {
  const MAX_STACK = 10;      // discos visibles dentro del cajón; los más viejos se van
  const SLAB_GAP = 8;        // separación (px) entre discos dentro del cajón
  const BACK_Z = -36;        // posición del primer disco (fondo del cajón)
  const DROP_MS = 640, FAIL_MS = 720; // lo que duran cpDrop y cpFail (cart-panel.css)
  const CONFETTI = ['--cp-accent', '--cp-ok', '--cp-bad', '--cp-warn', '--cp-ink'];
  const SCENE = `
    <div class="cp-rig">
      <div class="cp-shadow"></div>
      <div class="cp-crate">
        <div class="cp-face cp-face--back"></div>
        <div class="cp-face cp-face--bottom"></div>
        <div class="cp-face cp-face--left"></div>
        <div class="cp-face cp-face--right"></div>
        <div class="cp-stack"></div>
        <div class="cp-flyer">
          <div class="cp-vinyl"><div class="cp-vinyl__disc"></div></div>
          <div class="cp-cover cp-flyer__sleeve"></div>
        </div>
        <div class="cp-face cp-face--front"><span>VINYL</span></div>
      </div>
    </div>
    <div class="cp-confetti"></div>`;

  const reduced = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const hueOf = (seed) => { let h = 0; for (const c of String(seed)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const initials = (info) => String((info && (info.artist || info.title)) || '♪')
    .split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();

  // Tapa del disco: la imagen de la wantlist (solo https) o un degradé con las iniciales.
  function paintCover(el, info) {
    el.textContent = '';
    const img = info && /^https:\/\//.test(info.image || '') ? info.image : '';
    if (img) {
      el.style.backgroundImage = `url(${JSON.stringify(img)})`;
    } else {
      const h = hueOf((info && (info.title || info.id)) || '?');
      el.style.backgroundImage = `linear-gradient(135deg, hsl(${h} 55% 48%), hsl(${(h + 50) % 360} 60% 28%))`;
      el.textContent = initials(info);
    }
  }

  function mount(stage) {
    stage.innerHTML = SCENE;
    const $ = (sel) => stage.querySelector(sel);
    const rig = $('.cp-rig'), stack = $('.cp-stack'), flyer = $('.cp-flyer'), sleeve = $('.cp-flyer__sleeve'), confetti = $('.cp-confetti');

    const fly = (state) => {
      flyer.classList.remove('is-hover', 'is-drop', 'is-fail');
      void flyer.offsetWidth;
      if (state) flyer.classList.add(state);
    };
    const nextZ = () => BACK_Z + Math.min(stack.children.length, MAX_STACK - 1) * SLAB_GAP;
    const isHovering = (key) => flyer.dataset.key === String(key) && flyer.classList.contains('is-hover');
    const addSlab = (info) => {
      const slab = document.createElement('div');
      slab.className = 'cp-cover cp-slab';
      paintCover(slab, info);
      stack.appendChild(slab);
      while (stack.children.length > MAX_STACK) stack.firstElementChild.remove();
      [...stack.children].forEach((s, i) => s.style.setProperty('--z', `${BACK_Z + i * SLAB_GAP}px`));
      const h = hueOf((info && info.title) || stack.children.length);
      slab.style.setProperty('--dy', `${(h % 13) - 10}px`);
      slab.style.setProperty('--tilt', `${-6 - (h % 7)}deg`);
      slab.style.setProperty('--rz', `${((h % 9) - 4) * 1.2}deg`);
      rig.classList.remove('is-bump');
      void rig.offsetWidth;
      rig.classList.add('is-bump');
    };

    return {
      isHovering,
      hover(info, key) {
        if (isHovering(key)) return;
        flyer.dataset.key = String(key);
        paintCover(sleeve, info);
        flyer.style.setProperty('--z', `${nextZ()}px`);
        flyer.style.setProperty('--label', `hsl(${hueOf((info && info.title) || key)} 70% 55%)`);
        fly('is-hover');
      },
      wait() {
        if (flyer.classList.contains('is-hover')) return;
        paintCover(sleeve, null);
        fly('is-hover');
      },
      drop(ok, info, done) {
        const land = () => { fly(null); if (ok) addSlab(info); if (done) done(); };
        flyer.dataset.key = '';
        if (reduced()) { land(); return null; }
        fly(ok ? 'is-drop' : 'is-fail');
        return setTimeout(land, ok ? DROP_MS : FAIL_MS);
      },
      settle(info) {
        if (info && flyer.classList.contains('is-drop')) addSlab(info);
        fly(null);
      },
      clear() {
        stack.innerHTML = confetti.innerHTML = '';
        flyer.dataset.key = '';
        fly(null);
      },
      burst() {
        if (reduced()) return;
        confetti.innerHTML = Array.from({ length: 22 }, (_, i) => {
          const angle = (Math.PI * 2 * i) / 22 + Math.random() * 0.4;
          const dist = 60 + Math.random() * 70;
          const c = CONFETTI[i % CONFETTI.length];
          return `<i style="--dx:${Math.round(Math.cos(angle) * dist)}px;--dy:${Math.round(Math.sin(angle) * dist * 0.7 - 40)}px;--r:${Math.round(Math.random() * 720 - 360)}deg;--d:${(Math.random() * 0.15).toFixed(2)}s;--c:var(${c})"></i>`;
        }).join('');
      }
    };
  }

  return { mount, reduced };
})();
