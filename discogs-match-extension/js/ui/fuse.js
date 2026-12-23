/**
 * Vinyl Stock Manager • Mecha (js/ui/fuse.js)
 * Una línea que se consume mientras queda tiempo. La misma animación es el reloj: lo que se ve es lo que queda.
 *   Fuse.burn(el, ms, onEnd) → la agrega a el y avisa al terminar; devuelve { hold(bool), stop() }.
 *   Fuse.undoButton(ms, run, onEnd) → botón "Deshacer" con mecha. run: al tocarlo; onEnd: siempre, al tocarlo, al
 *     vencer o con .cancelUndo(). Es un elemento suelto: se puede volver a colgar al redibujar sin reiniciar el tiempo.
 * Estilos: controls.css.
 */
(function (global) {
  'use strict';

  const DOUBLE_CLICK_MS = 500; // aparece donde estaba el botón que se tocó: el segundo clic de un doble clic no deshace

  function burn(el, ms, onEnd) {
    const line = document.createElement('i');
    line.className = 'fuse';
    line.setAttribute('aria-hidden', 'true');
    el.appendChild(line);
    const clock = line.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: ms, fill: 'forwards' });
    clock.onfinish = onEnd;
    return {
      hold(on) { if (clock.playState !== 'finished' && clock.playState !== 'idle') clock[on ? 'pause' : 'play'](); },
      stop() { clock.onfinish = null; clock.cancel(); }
    };
  }

  function undoButton(ms, run, onEnd) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'undo-fuse';
    btn.textContent = t('trim.undo');
    const born = Date.now();
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      fuse.stop();
      btn.remove();
      onEnd();
    };
    const fuse = burn(btn, ms, end);
    btn.addEventListener('click', () => {
      if (done || Date.now() - born < DOUBLE_CLICK_MS) return;
      end();
      run();
    });
    btn.cancelUndo = end;
    return btn;
  }

  global.Fuse = { burn, undoButton };
})(window);
