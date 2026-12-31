/**
 * Vinyl Stock Manager • Panel de progreso de "Al carrito" (js/ui/cart-progress-panel.js)
 * cart-button.js agrega los discos de a uno (uno o dos segundos cada uno). Mientras tanto, un panel flotante abajo
 * a la izquierda muestra un cajón de discos en 3D: el disco que se está agregando flota sobre el cajón, con el vinilo
 * girando, y cae adentro cuando Discogs lo confirma (o rebota si no se pudo). No bloquea la app y se minimiza a una
 * pastilla. El cajón: disc-crate.js. Al terminar no abre Discogs solo: ofrece "Abrir carrito", así el usuario decide cuándo salir de la app.
 * Estilos: cart-panel.css (colores de Noir en theme-noir.css). Con movimiento reducido no hay animación.
 *
 * const panel = CartProgressPanel.open({ seller, total });
 * panel.refresh(done, total)       releyendo ofertas sin id antes de agregar
 * panel.start(total, skipped, queue)   empieza a agregar (skipped: discos que ya no están en venta; queue: la info
 *                                  de cada disco en orden, para mostrar el siguiente apenas cae el anterior)
 * panel.item(i, info)              disco i en curso; info = { id, title, artist, image }
 * panel.result(ok)                 resultado del disco en curso
 * panel.finish({ added, failed, message })   estado final; panel.close() lo saca
 */
const CartProgressPanel = (() => {
  function template() {
    return `
      <button type="button" class="cart-panel__pill" data-cp="expand" aria-label="${escapeHTML(t('cart.panel.expand'))}">
        <span class="cp-mini-vinyl" aria-hidden="true"></span>
        <span class="cart-panel__pill-text"></span>
        <span class="cart-panel__pill-bar" aria-hidden="true"></span>
      </button>
      <div class="cart-panel__card">
        <div class="cart-panel__head">
          <div class="cart-panel__heading">
            <span class="cart-panel__eyebrow">${escapeHTML(t('cart.panel.eyebrow'))}</span>
            <strong class="cart-panel__title" aria-live="polite"></strong>
          </div>
          <button type="button" class="cart-panel__icon-btn" data-cp="min" aria-label="${escapeHTML(t('cart.panel.minimize'))}" data-tooltip="${escapeHTML(t('cart.panel.minimize'))}" data-tooltip-pos="top">
            <span class="material-symbols-outlined" aria-hidden="true">remove</span>
          </button>
          <button type="button" class="cart-panel__icon-btn" data-cp="close" aria-label="${escapeHTML(t('cart.panel.close'))}" hidden>
            <span class="material-symbols-outlined" aria-hidden="true">close</span>
          </button>
        </div>
        <div class="cart-panel__stage" aria-hidden="true"></div>
        <div class="cart-panel__now">
          <span class="cart-panel__now-title"></span>
          <span class="cart-panel__now-artist"></span>
        </div>
        <div class="cart-panel__meter"><span class="cart-panel__count"></span><span class="cart-panel__eta"></span></div>
        <div class="cart-panel__track"><span class="cart-panel__bar"></span></div>
        <div class="cart-panel__tally"><span class="is-ok"></span><span class="is-bad"></span></div>
        <p class="cart-panel__hint">${escapeHTML(t('cart.panel.hint'))}</p>
        <div class="cart-panel__actions" hidden>
          <button type="button" class="cart-panel__primary" data-cp="open">
            <span class="material-symbols-outlined" aria-hidden="true">shopping_cart_checkout</span>${escapeHTML(t('cart.panel.open'))}
          </button>
          <button type="button" class="cart-panel__secondary" data-cp="close">${escapeHTML(t('cart.panel.close'))}</button>
        </div>
      </div>`;
  }

  function open({ seller, total }) {
    document.querySelectorAll('.cart-panel').forEach(p => p.remove());
    const panel = document.createElement('section');
    panel.className = 'cart-panel';
    panel.setAttribute('aria-label', t('cart.panel.eyebrow'));
    panel.innerHTML = template();
    document.body.appendChild(panel);
    document.body.classList.add('has-cart-panel');
    requestAnimationFrame(() => { if (!panel.classList.contains('is-out')) panel.classList.add('is-in'); });

    const $ = (sel) => panel.querySelector(sel);
    const el = {
      title: $('.cart-panel__title'), count: $('.cart-panel__count'), eta: $('.cart-panel__eta'),
      bar: $('.cart-panel__bar'), pillText: $('.cart-panel__pill-text'), pillBar: $('.cart-panel__pill-bar'),
      ok: $('.cart-panel__tally .is-ok'), bad: $('.cart-panel__tally .is-bad'), now: $('.cart-panel__now'),
      nowTitle: $('.cart-panel__now-title'), nowArtist: $('.cart-panel__now-artist'), hint: $('.cart-panel__hint'),
      actions: $('.cart-panel__actions')
    };
    const crate = DiscCrate.mount($('.cart-panel__stage'));
    const st = { total, done: 0, ok: 0, bad: 0, skipped: 0, started: 0, item: null, finished: false, timer: null };

    panel.addEventListener('click', (e) => {
      const action = e.target.closest('[data-cp]');
      if (!action) return;
      const what = action.dataset.cp;
      if (what === 'min') panel.classList.add('is-min');
      else if (what === 'expand') panel.classList.remove('is-min');
      else if (what === 'open') { openDiscogsCart(); api.close(); }
      else if (what === 'close') api.close();
    });

    const setProgress = (done, all) => {
      const pct = `${Math.round((done / Math.max(all, 1)) * 100)}%`;
      el.bar.style.width = pct;
      el.pillBar.style.width = pct;
    };
    const setTally = () => {
      el.ok.textContent = st.ok ? t('cart.panel.added', { n: st.ok }) : '';
      el.bad.textContent = st.bad ? t('cart.panel.failed', { n: st.bad }) : '';
    };
    const setEta = () => {
      const results = st.ok + st.bad - st.skipped;
      const left = st.total - st.done;
      if (results < 2 || left <= 0) { el.eta.textContent = ''; return; }
      const s = Math.round(((Date.now() - st.started) / results) * left / 1000);
      el.eta.textContent = s >= 90 ? t('cart.panel.etaMin', { n: Math.round(s / 60) }) : t('cart.panel.eta', { n: Math.max(s, 1) });
    };
    const showNow = (info) => {
      el.nowTitle.textContent = (info && info.title) || '';
      el.nowArtist.textContent = (info && info.artist) || '';
      el.now.classList.remove('is-swap');
      void el.now.offsetWidth;
      el.now.classList.add('is-swap');
    };
    // Disco i en pantalla: número, título y el disco flotando. Se llama al caer el anterior (con la cola) y otra
    // vez cuando de verdad empieza (item); la segunda vez no repite nada.
    const present = (i, info) => {
      const key = String((info && info.id) || i);
      if (crate.isHovering(key)) return;
      el.count.textContent = t('cart.progressCount', { n: i + 1, total: st.total });
      el.pillText.textContent = t('cart.panel.pill', { n: i + 1, total: st.total });
      showNow(info);
      crate.hover(info, key);
    };

    const api = {
      refresh(done, all) {
        panel.classList.add('is-refreshing');
        el.title.textContent = t('cart.refreshTitle', { n: all });
        el.count.textContent = t('cart.refreshCount', { n: Math.min(done, all), total: all });
        el.pillText.textContent = t('cart.refreshCount', { n: Math.min(done, all), total: all });
        setProgress(done, all);
        crate.wait();
      },
      start(all, skipped = 0, queue = []) {
        panel.classList.remove('is-refreshing');
        Object.assign(st, { total: all, done: 0, ok: 0, bad: skipped, skipped, queue, started: Date.now() });
        el.title.textContent = t('cart.progressTitle', { seller });
        setProgress(0, all);
        setTally();
      },
      item(i, info) {
        st.done = i;
        st.item = info;
        clearTimeout(st.timer);
        setProgress(i, st.total);
        present(i, info);
      },
      result(ok) {
        if (ok) st.ok++; else st.bad++;
        st.done++;
        setProgress(st.done, st.total);
        setTally();
        setEta();
        st.timer = crate.drop(ok, st.item, () => {
          const next = st.queue && st.queue[st.done];
          if (next && st.done < st.total) present(st.done, next);
        });
      },
      finish({ added, failed, message }) {
        st.finished = true;
        clearTimeout(st.timer);
        crate.settle(st.item);
        panel.classList.remove('is-refreshing');
        panel.classList.add('is-done');
        if (failed) panel.classList.add('is-partial');
        el.title.textContent = t('cart.panel.doneTitle', { n: added });
        el.nowTitle.textContent = message;
        el.nowArtist.textContent = '';
        el.count.textContent = '';
        el.eta.textContent = '';
        el.pillText.textContent = t('cart.panel.pillDone', { n: added });
        setProgress(1, 1);
        el.hint.hidden = true;
        el.actions.hidden = false;
        panel.querySelector('[data-cp="min"]').hidden = true;
        panel.querySelector('.cart-panel__head [data-cp="close"]').hidden = false;
        crate.burst();
      },
      close() {
        clearTimeout(st.timer);
        panel.classList.remove('is-in');
        panel.classList.add('is-out');
        document.body.classList.remove('has-cart-panel');
        setTimeout(() => panel.remove(), DiscCrate.reduced() ? 0 : 320);
      }
    };
    return api;
  }

  return { open };
})();
