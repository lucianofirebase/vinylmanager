/**
 * Diálogos con el estilo de la app en lugar de alert()/confirm() del navegador.
 * - window.alert(msg) se reemplaza: muestra el aviso y no bloquea (todas las llamadas de la app
 *   son avisos finales, sin código que dependa de esperar).
 * - appConfirm(msg, { confirmLabel, cancelLabel, danger }) devuelve una Promise<boolean>.
 * Escape o clic fuera cancela; Enter confirma.
 */
(function (global) {
  let queue = Promise.resolve();

  function show(message, { confirm = false, confirmLabel = t('dialog.ok'), cancelLabel = t('dialog.cancel'), danger = false } = {}) {
    return new Promise(resolve => {
      const back = document.createElement('div');
      back.className = 'app-dialog-backdrop';
      back.innerHTML = `
        <div class="app-dialog" role="${confirm ? 'alertdialog' : 'dialog'}" aria-modal="true">
          <p class="app-dialog__text"></p>
          <div class="app-dialog__actions">
            ${confirm ? '<button type="button" class="app-dialog__btn" data-act="cancel"></button>' : ''}
            <button type="button" class="app-dialog__btn app-dialog__btn--primary${danger ? ' is-danger' : ''}" data-act="ok"></button>
          </div>
        </div>`;
      back.querySelector('.app-dialog__text').textContent = String(message == null ? '' : message);
      back.querySelector('[data-act="ok"]').textContent = confirm ? confirmLabel : t('dialog.ok');
      const cancelBtn = back.querySelector('[data-act="cancel"]');
      if (cancelBtn) cancelBtn.textContent = cancelLabel;
      const previous = document.activeElement;

      const done = (value) => {
        document.removeEventListener('keydown', onKey, true);
        back.classList.remove('is-open');
        setTimeout(() => back.remove(), 160);
        if (previous && previous.focus) previous.focus({ preventScroll: true });
        resolve(value);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); done(false); }
        else if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); done(true); }
      };
      back.addEventListener('click', e => {
        const act = e.target.closest('[data-act]');
        if (act) done(act.getAttribute('data-act') === 'ok');
        else if (e.target === back) done(false);
      });
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(back);
      requestAnimationFrame(() => back.classList.add('is-open'));
      back.querySelector('[data-act="ok"]').focus({ preventScroll: true });
    });
  }

  // Uno por vez: si llegan dos avisos seguidos, el segundo espera al primero.
  function enqueue(message, opts) {
    const p = queue.then(() => show(message, opts));
    queue = p.catch(() => {});
    return p;
  }

  global.alert = function (message) { enqueue(message); };
  global.appConfirm = function (message, opts = {}) { return enqueue(message, Object.assign({ confirm: true, confirmLabel: t('dialog.accept') }, opts)); };
})(typeof window !== 'undefined' ? window : globalThis);
