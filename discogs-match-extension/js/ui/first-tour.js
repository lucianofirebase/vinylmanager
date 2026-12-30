/**
 * Vinyl Stock Manager • Guía de primer uso (js/ui/first-tour.js)
 * Una por sección (js/ui/tour-steps.js), que sale sola la primera vez que se entra. Señala un lugar y lo explica; en los
 * pasos para hacer no hay "Siguiente": se avanza al tocar lo señalado, y es lo único que responde. "Saltar" y Escape
 * apagan todas. Quien ya usaba la app no la ve sola. Desde la rueda ([data-tour-open]) se ve la de la sección abierta.
 * Espera a que no haya nada abierto ni un análisis en marcha. Estilos: tour.css. Textos: tour.*
 */
(function (global) {
  const KEY = 'first_tour'; // guías ya vistas, separadas por comas
  const ALL = 'start,results,recos,stats,local';
  const TICK_MS = 900, GLIDE_MS = 260;
  const SEE_MS = 350, UNDO_MS = 1600; // cuánto se deja ver lo que se acaba de hacer
  const LOST_MS = 1200; // cuánto se espera a que vuelva lo señalado (una lista que se vuelve a dibujar)
  const GEAR = '[data-menu-toggle="hdr-settings-menu"]';
  const GAP = 16, PAD = 8, EDGE = 8, MARGIN = 16;
  const CONTROLS = 'button:not(:disabled), input:not(.sr-only)';
  let current = null; // la que está en pantalla: { root, stop }

  const { isShown, place, available, stageOf, viewOf } = TourSteps;
  const hasResults = () => (state.groupedSellers || []).length > 0;
  const hasList = () => (state.wants || []).length > 0;

  function read() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  // Devuelve false si no se pudo guardar: sin poder recordar que ya se vio, no se muestra sola.
  function write(seen) { try { localStorage.setItem(KEY, seen); return true; } catch (e) { return false; } }
  const seen = () => (read() || '').split(',').filter(Boolean);
  const allSeen = () => ALL.split(',').every(s => seen().includes(s));
  // Con resultados a la vista ya no hace falta la guía para llegar a ellos.
  const mark = (stage) => write([...new Set([...seen(), ...(stage === 'results' ? ['start'] : []), stage])].join(','));

  function tick() {
    if (current || document.hidden || read() == null || state.isScanning || TipReminder.isScreenBusy()) return;
    const stage = stageOf(currentAppView);
    if (!stage || seen().includes(stage) || (stage === 'start' && hasResults()) || !hasSomething(stage)) return;
    if (available(stage).length && mark(stage)) show(stage);
  }
  const hasSomething = (stage) => stage === 'start' ? hasList() : stage === 'results' ? hasResults() : true;

  // La guía para mostrar desde la rueda: la de esta sección o, si no tiene, la de las tiendas o la de la lista.
  function offered() {
    if (state.isScanning) return '';
    const here = stageOf(currentAppView);
    if (here && hasSomething(here) && available(here).length) return here;
    return hasResults() ? 'results' : hasList() ? 'start' : '';
  }

  // El foco pasa a la rueda, y ahí vuelve al cerrar la guía. El menú se cierra solo un instante después (js/ui/header-chrome.js):
  // si no se cierra ya, se queda con el primer Escape.
  function open() {
    const stage = offered();
    if (!stage) return;
    document.querySelector('[data-tour-open]').closest('.hdr-menu').hidden = true;
    document.querySelector(GEAR).focus({ preventScroll: true });
    if (currentAppView !== viewOf(stage)) navigateToView(viewOf(stage));
    show(stage);
  }

  // Lo que se ilumina: lo señalado y, si el paso lo pide, desde otro lugar que conviene ver a la vez.
  function lit(step, target) {
    const r = target.getBoundingClientRect(), from = step.from && document.querySelector(step.from);
    if (!from) return r;
    const f = from.getBoundingClientRect();
    return { left: Math.min(f.left, r.left), top: Math.min(f.top, r.top), right: Math.max(f.right, r.right), bottom: Math.max(f.bottom, r.bottom) };
  }

  // Lo trae a la vista, sin que lo tapen la barra de arriba ni la de abajo.
  function reveal(step, target) {
    if (target.closest('header')) { target.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' }); return; }
    const bar = document.getElementById('mobile-action-bar'), r = lit(step, target);
    const top = document.querySelector('header').getBoundingClientRect().bottom;
    const bottom = isShown(bar) ? bar.getBoundingClientRect().top : document.documentElement.clientHeight;
    if (r.top < top + 12 || r.bottom > bottom - 12) scrollBy({ top: r.top - top - 24, behavior: 'instant' });
  }

  // Marco alrededor de lo señalado y tarjeta al lado: abajo, arriba o a un costado, donde entre entera. Devuelve el lado:
  // mientras siga entrando ahí, no salta a otro porque cambie el texto.
  function layout(r, spot, card, was) {
    const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
    const w = card.offsetWidth, h = card.offsetHeight;
    const left = Math.max(r.left - PAD, EDGE), top = Math.max(r.top - PAD, EDGE);
    const right = Math.min(r.right + PAD, W - EDGE), bottom = Math.min(r.bottom + PAD, H - EDGE);
    const inside = (v, size, total) => Math.max(MARGIN, Math.min(v, total - MARGIN - size));
    const x = inside(left, w, W), y = inside(top + 24, h, H);
    const sides = {
      below: bottom + GAP + h <= H - EDGE && [x, bottom + GAP],
      above: top - GAP - h >= EDGE && [x, top - GAP - h],
      left: left - GAP - w >= EDGE && [left - GAP - w, y],
      right: right + GAP + w <= W - EDGE && [right + GAP, y],
      over: [inside((W - w) / 2, w, W), H - MARGIN - h]
    };
    const side = sides[was] ? was : Object.keys(sides).find(s => sides[s]), [cx, cy] = sides[side];
    Object.assign(spot.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${Math.max(bottom - top, 0)}px` });
    Object.assign(card.style, { left: `${cx}px`, top: `${cy}px` });
    return side;
  }

  // Lo oscuro frena los clics; el hueco deja pasar los de lo que hay que tocar.
  function holeAt(el) {
    if (!el) return 'none';
    const { left: l, top: t, right: r, bottom: b } = el.getBoundingClientRect();
    return `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${l}px ${t}px, ${r}px ${t}px, ${r}px ${b}px, ${l}px ${b}px, ${l}px ${t}px)`;
  }

  function show(stage) {
    const steps = available(stage);
    if (!steps.length) return;
    close();
    const root = document.createElement('div'), before = document.activeElement;
    root.className = 'tour';
    root.popover = 'manual'; // por encima de todo, sin apagar la página: en algunos pasos hay que tocarla
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-labelledby', 'tour-title');
    root.innerHTML = `<div class="tour__scrim"></div><div class="tour__spot"></div>
      <div class="tour__card">
        <div aria-live="polite"><h2 id="tour-title" class="tour__title"></h2><p class="tour__text"></p><p class="tour__do"></p></div>
        <div class="tour__acts"><span class="tour__count"></span>
          <button type="button" class="tour__skip" data-tour="skip"></button>
          <button type="button" class="tour__next" data-tour="next"></button></div>
      </div>`;
    const $ = (sel) => root.querySelector(sel);
    const scrim = $('.tour__scrim'), spot = $('.tour__spot'), card = $('.tour__card'), skip = $('[data-tour="skip"]'), next = $('[data-tour="next"]');
    let at = 0, glide = 0, lostAt = 0, side = '';
    let turn = '';     // de quién es el turno: 'you' (falta hacerlo), 'done' (hecho, se deja ver) o '' (con "Siguiente")
    let doneAt = 0, undone = false;

    const tapped = (target) => !target || !(turn === 'you' || steps[at].leads) ? null : steps[at].tap ? target.querySelector(steps[at].tap) : target;
    const controls = () => {
      const el = tapped(place(steps[at]));
      return el ? (el.matches(CONTROLS) ? [el] : [...el.querySelectorAll(CONTROLS)]).filter(isShown) : [];
    };

    // Solo se escribe si cambió: el lector de pantalla lee lo nuevo.
    function say(sel, text) { const el = $(sel); el.hidden = !text; if (el.textContent !== text) el.textContent = text; }
    function sayWhatToDo() {
      const step = steps[at], key = turn === 'you' ? (step.busy && step.busy() ? 'busy' : 'do') : turn === 'done' && step.undo ? 'done' : step.leads ? 'do' : '';
      if (key) say('.tour__do', t(`tour.${step.id}.${key}`, step.button && { button: t(step.button) }));
      else if (turn !== 'done') say('.tour__do', '');
    }

    function goTo(i) {
      if (i) {
        root.classList.add('is-gliding'); // solo al cambiar de paso: siguiendo un desplazamiento, el marco va pegado
        clearTimeout(glide);
        glide = setTimeout(() => root.classList.remove('is-gliding'), GLIDE_MS);
      }
      at = i; lostAt = 0; undone = false; side = '';
      const step = steps[at], last = at === steps.length - 1;
      turn = step.until && !step.until() ? 'you' : '';
      say('.tour__title', t(`tour.${step.id}.title`));
      say('.tour__text', t(`tour.${step.id}.text`, { n: (state.wants || []).length }));
      say('.tour__count', steps.length > 1 ? t('tour.count', { n: at + 1, total: steps.length }) : '');
      sayWhatToDo();
      skip.textContent = t(step.go ? 'tour.later' : 'tour.skip');
      skip.hidden = last && !turn && !step.go;
      next.textContent = t(step.go ? 'h.iniciar_analisis' : last ? 'tour.done' : 'tour.next');
      next.hidden = Boolean(turn);
      const target = place(step);
      if (target) { reveal(step, target); draw(target); }
      (turn ? controls()[0] || skip : next).focus({ preventScroll: true });
    }

    function draw(target) {
      side = layout(lit(steps[at], target), spot, card, side);
      if (side === 'over' && steps[at].from) side = layout(target.getBoundingClientRect(), spot, card, ''); // no entra todo: que se vea lo que hay que tocar
      scrim.style.clipPath = holeAt(tapped(target));
    }

    // Al que sigue; si no está en pantalla, al primero que esté.
    function onward() {
      const to = steps.findIndex((s, i) => i > at && place(s));
      if (to < 0) finish(); else goTo(to);
    }
    function finish() { close(); if (stage === 'results') showToast(t('tour.where'), 'info', 5000); }
    function leave() {
      if (steps[at].go) { close(); return; } // "Ahora no" es no iniciar el análisis, no dejar la guía
      if (skip.hidden) { finish(); return; }
      write(ALL);
      close();
      showToast(t('tour.where'), 'info', 5000);
    }

    // Lo de atrás puede moverse o volver a dibujarse: el marco lo sigue, y acá se nota cuándo se hizo lo pedido.
    function follow(now) {
      if (!current || current.root !== root) return;
      if (TipReminder.isWindowOpen()) { close(); return; }
      requestAnimationFrame(follow);
      const step = steps[at], target = place(step);
      if (step.leads && stageOf(currentAppView) !== stage) { changeSection(now); return; }
      if (turn === 'you' && step.until()) { turn = 'done'; doneAt = now; }
      sayWhatToDo();
      if (target) { lostAt = 0; draw(target); } else if (turn !== 'done') { lostAt = lostAt || now; if (now - lostAt > LOST_MS) onward(); return; }
      if (turn !== 'done' || now - doneAt < (step.undo ? UNDO_MS : SEE_MS)) return;
      putBack();
      if ((steps[at + 1] && place(steps[at + 1])) || now - doneAt > LOST_MS + UNDO_MS) onward();
    }

    // Lo que se hizo solo para mostrarlo vuelve a como estaba, también si se corta la guía en el medio.
    function putBack() { if (turn === 'done' && steps[at].undo && !undone) { undone = true; steps[at].undo(); } }

    // Se fue a otra sección: sigue con la guía de ahí, si tiene algo para mostrar.
    function changeSection(now) {
      const to = stageOf(currentAppView);
      if (available(to).length) { mark(to); show(to); return; }
      lostAt = lostAt || now;
      if (now - lostAt > LOST_MS) close();
    }

    function onKey(e) {
      e.stopImmediatePropagation(); // los atajos de la app esperan
      if (e.key === 'Escape') { e.preventDefault(); leave(); return; }
      if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault(); // dejar apretado Enter no pasa todos los pasos
      if (e.key !== 'Tab') return;
      e.preventDefault();
      const stops = [...controls(), skip, next].filter(isShown), i = stops.indexOf(document.activeElement);
      stops[(i + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus({ preventScroll: true });
    }

    next.addEventListener('click', () => {
      if (!steps[at].go) { onward(); return; }
      const btn = place(steps[at]);
      close();
      if (btn) btn.click();
    });
    skip.addEventListener('click', leave);
    window.addEventListener('keydown', onKey, true);
    document.body.appendChild(root);
    root.showPopover();
    goTo(0);
    current = { root, stop() {
      putBack();
      clearTimeout(glide);
      window.removeEventListener('keydown', onKey, true);
      if (root.contains(document.activeElement) && before && before !== document.body && isShown(before)) before.focus({ preventScroll: true });
      root.remove();
    } };
    requestAnimationFrame(follow);
  }

  function close() { const c = current; current = null; if (c) c.stop(); }

  // Primera vez con esta versión: con país elegido, la persona ya usaba la app.
  if (read() == null) write(localStorage.getItem('buyer_country') ? ALL : '');
  const timer = setInterval(() => { if (allSeen()) clearInterval(timer); else tick(); }, TICK_MS);
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-tour-open]')) open();
    else if (e.target.closest(GEAR)) document.querySelector('[data-tour-open]').hidden = !offered(); // sin nada para recorrer no se ofrece
  }, true); // antes que el menú, que corta el clic

  global.FirstTour = { KEY, tick, close };
})(window);
