/**
 * Vinyl Stock Manager • Guía de primer uso (js/ui/first-tour.js)
 * Dos momentos, una sola vez cada uno: con la lista recién cargada señala "Iniciar análisis"; con los primeros resultados
 * recorre la pantalla en cinco pasos. Quien ya usaba la app no la ve sola. Se vuelve a ver desde el menú de la rueda ([data-tour-open]).
 * Espera a que no haya nada abierto ni un análisis en marcha (TipReminder.isScreenBusy). Mientras está, no se puede tocar
 * lo de atrás. Un paso cuyo lugar no está en pantalla se saltea. Estilos: tour.css. Textos: tour.*
 */
(function (global) {
  const KEY = 'first_tour'; // etapas ya vistas ("", "start" o "start,results")
  const ALL_SEEN = 'start,results';
  const TICK_MS = 900;
  const GEAR = '[data-menu-toggle="hdr-settings-menu"]';
  const GAP = 16, PAD = 8, EDGE = 8, MARGIN = 16, GLIDE_MS = 260;

  // Por etapa, cada paso: sus textos (tour.<paso>.title y .text) y qué señala, en orden de preferencia.
  const STAGES = {
    start: [['start', '#start-scan-btn', '#manager-start-scan-top-btn', '#mobile-start-scan-btn']],
    results: [
      ['shops', '#sort-tabs'],
      ['open', '.seller-card .shop-head'],
      ['buy', '#buy-toggle', '.buy-col__in'],
      ['filters', '#filter-toolbar'],
      ['recos', '#tab-btn-recos']
    ]
  };

  const isShown = (el) => Boolean(el) && el.checkVisibility() && el.getBoundingClientRect().height > 0;
  const findTarget = ([, ...places]) => places.map(sel => document.querySelector(sel)).find(isShown);
  const hasResults = () => (state.groupedSellers || []).length > 0;
  const hasList = () => (state.wants || []).length > 0;

  function read() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  // Devuelve false si no se pudo guardar: sin poder recordar que ya se vio, no se muestra sola.
  function write(seen) { try { localStorage.setItem(KEY, seen); return true; } catch (e) { return false; } }

  // La etapa que toca mostrar ahora, si toca alguna.
  function dueStage() {
    const seen = read();
    if (seen == null || seen === ALL_SEEN || state.isScanning || TipReminder.isScreenBusy()) return null;
    if (currentAppView === 'results-sellers' && hasResults() && isShown(document.getElementById('sort-tabs'))) return 'results';
    if (seen === '' && currentAppView === 'wantlist' && hasList() && !hasResults() && findTarget(STAGES.start[0])) return 'start';
    return null;
  }

  function tick() {
    if (document.hidden) return;
    const stage = dueStage();
    if (stage && write(stage === 'start' ? 'start' : ALL_SEEN)) show(stage);
  }

  const available = () => !state.isScanning && (hasResults() || hasList());

  // Desde el menú de la rueda: va a la pantalla que explica y empieza. El foco pasa a la rueda, y ahí vuelve al cerrar la guía.
  function open() {
    if (!available()) return;
    document.querySelector(GEAR).focus({ preventScroll: true });
    const stage = hasResults() ? 'results' : 'start';
    const view = stage === 'results' ? 'results-sellers' : 'wantlist';
    if (currentAppView !== view) navigateToView(view);
    show(stage);
  }

  // Trae a la vista lo que se señala, sin que lo tape la barra de arriba.
  function reveal(el) {
    const header = el.closest('header');
    if (header) { el.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' }); return; }
    const top = document.querySelector('header').getBoundingClientRect().bottom, r = el.getBoundingClientRect();
    if (r.top < top + 12 || r.bottom > document.documentElement.clientHeight - 12) scrollBy({ top: r.top - top - 24, behavior: 'instant' });
  }

  // Marco alrededor de lo señalado y tarjeta al lado: abajo, arriba o a un costado, donde entre entera.
  function layout(target, spot, card) {
    const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
    const r = target.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
    const left = Math.max(r.left - PAD, EDGE), top = Math.max(r.top - PAD, EDGE);
    const right = Math.min(r.right + PAD, W - EDGE), bottom = Math.min(r.bottom + PAD, H - EDGE);
    const inside = (v, size, total) => Math.max(MARGIN, Math.min(v, total - MARGIN - size));
    const x = inside(left, w, W), y = inside(top + 24, h, H);
    const [cx, cy] = bottom + GAP + h <= H - EDGE ? [x, bottom + GAP]
      : top - GAP - h >= EDGE ? [x, top - GAP - h]
      : left - GAP - w >= EDGE ? [left - GAP - w, y]
      : right + GAP + w <= W - EDGE ? [right + GAP, y]
      : [inside((W - w) / 2, w, W), H - MARGIN - h];
    Object.assign(spot.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${Math.max(bottom - top, 0)}px` });
    Object.assign(card.style, { left: `${cx}px`, top: `${cy}px` });
  }

  function show(stage) {
    const steps = STAGES[stage].filter(findTarget);
    if (!steps.length) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'tour';
    dialog.setAttribute('aria-labelledby', 'tour-title');
    dialog.innerHTML = `<div class="tour__spot"></div>
      <div class="tour__card">
        <div aria-live="polite"><h2 id="tour-title" class="tour__title"></h2><p class="tour__text"></p></div>
        <div class="tour__acts"><span class="tour__count"></span>
          <button type="button" class="tour__skip" data-tour="skip"></button>
          <button type="button" class="tour__next" data-tour="next"></button></div>
      </div>`;
    const $ = (sel) => dialog.querySelector(sel);
    const spot = $('.tour__spot'), card = $('.tour__card'), skip = $('[data-tour="skip"]'), next = $('[data-tour="next"]');
    let at = 0, skipped = false, glide = 0;

    function paint() {
      const [name] = steps[at], last = at === steps.length - 1;
      $('.tour__title').textContent = t(`tour.${name}.title`);
      $('.tour__text').textContent = t(`tour.${name}.text`, { n: (state.wants || []).length });
      $('.tour__count').textContent = steps.length > 1 ? t('tour.count', { n: at + 1, total: steps.length }) : '';
      $('.tour__count').hidden = steps.length < 2;
      skip.textContent = t(stage === 'start' ? 'tour.later' : 'tour.skip');
      skip.hidden = last && stage !== 'start';
      next.textContent = t(stage === 'start' ? 'h.iniciar_analisis' : last ? 'tour.done' : 'tour.next');
      const target = findTarget(steps[at]);
      if (target) { reveal(target); layout(target, spot, card); }
    }

    // Lo de atrás puede moverse o volver a dibujarse (llegan envíos, cambia el tamaño de la ventana): el marco lo sigue.
    function follow() {
      if (!dialog.open) return;
      const target = findTarget(steps[at]);
      if (!target) { dialog.close(); return; }
      layout(target, spot, card);
      requestAnimationFrame(follow);
    }

    function advance() {
      if (stage === 'start') { const btn = findTarget(steps[0]); dialog.close(); if (btn) btn.click(); return; }
      if (at === steps.length - 1) { dialog.close(); return; }
      at++;
      dialog.classList.add('is-gliding'); // solo al cambiar de paso: siguiendo un desplazamiento, el marco va pegado
      clearTimeout(glide);
      glide = setTimeout(() => dialog.classList.remove('is-gliding'), GLIDE_MS);
      paint();
    }

    next.addEventListener('click', advance);
    skip.addEventListener('click', () => { skipped = true; dialog.close(); });
    dialog.addEventListener('cancel', () => { skipped = true; }); // Escape
    dialog.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault(); // dejar apretado Enter no pasa todos los pasos
    });
    dialog.addEventListener('close', () => {
      clearTimeout(glide);
      dialog.remove();
      if (skipped && stage === 'results') showToast(t('tour.where'), 'info', 5000);
    });
    document.body.appendChild(dialog);
    dialog.showModal();
    paint();
    next.focus({ preventScroll: true });
    requestAnimationFrame(follow);
  }

  // Primera vez con esta versión: con país elegido, la persona ya usaba la app.
  if (read() == null) write(localStorage.getItem('buyer_country') ? ALL_SEEN : '');
  const timer = setInterval(() => { if (read() === ALL_SEEN) clearInterval(timer); else tick(); }, TICK_MS);
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-tour-open]')) open();
    else if (e.target.closest(GEAR)) document.querySelector('[data-tour-open]').hidden = !available(); // sin nada para recorrer no se ofrece
  }, true); // antes que el menú, que corta el clic

  global.FirstTour = { KEY, tick };
})(window);
