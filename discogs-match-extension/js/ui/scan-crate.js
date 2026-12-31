/**
 * Vinyl Stock Manager • Los discos que se van leyendo (js/ui/scan-crate.js)
 * Durante el análisis cada disco flota sobre el cajón del panel (disc-crate.js) y cae adentro. Se leen de a varios
 * juntos: caen de a uno, y si llegan más rápido de lo que caen se muestran los últimos.
 *
 * ScanCrate.show(info)   ese disco se está leyendo; info = { id, title, artist, image }
 * ScanCrate.stop()       no caen más (terminó o se canceló)
 * ScanCrate.finish()     papelitos: terminó bien
 * ScanCrate.reset()      cajón vacío
 */
const ScanCrate = (() => {
  const WAITING_MAX = 3;
  const HOLD_MS = 260; // lo que se lo ve flotando antes de que caiga
  let crate = null, waiting = [], current = null, busy = false, timer = null;

  const scene = () => crate || (crate = DiscCrate.mount(document.getElementById('scan-stage')));

  function present(info) {
    current = info;
    scanningTitle.textContent = info.title || '';
    scanningArtist.textContent = info.artist || '';
    const now = scanningTitle.parentElement;
    now.classList.remove('is-swap');
    void now.offsetWidth;
    now.classList.add('is-swap');
    scene().hover(info, info.id);
    timer = setTimeout(advance, HOLD_MS);
  }

  function advance() {
    const next = waiting.shift();
    busy = Boolean(next);
    if (!next) return;
    if (!current) return present(next);
    const falling = scene().drop(true, current, () => present(next));
    if (falling) timer = falling;
  }

  function show(info) {
    if (statusCard.style.display === 'none') return; // también se leen discos sueltos, sin el panel
    waiting = [...waiting, info].slice(-WAITING_MAX);
    if (!busy) advance();
  }

  function stop() {
    clearTimeout(timer);
    scene().settle(current);
    waiting = [];
    current = null;
    busy = false;
  }

  return { show, stop, finish: () => scene().burst(), reset() { stop(); scene().clear(); } };
})();
