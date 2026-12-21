/**
 * Vinyl Stock Manager • Batea del análisis (js/ui/scan-crate.js)
 * Durante el análisis, las portadas pasan como en una batea de disquería: el disco que se analiza está al frente
 * (#scanning-cover-art); al pasar al siguiente, el anterior se archiva hacia la izquierda, inclinado, y el nuevo
 * entra desde la derecha, donde esperan los que faltan. Estilos en scan-crate.css.
 *
 * ScanCrate.reset()       vacía la batea y deja la portada vacía (al empezar y al terminar)
 * ScanCrate.show(url)     pone esa portada al frente y archiva la anterior
 */
(function (global) {
  const FILED_MAX = 4; // portadas archivadas a la vista

  const el = (id) => global.document && global.document.getElementById(id);

  function setFront(url) {
    const cover = el('scanning-cover-art');
    const placeholder = el('cover-placeholder');
    if (!cover) return;
    cover.style.backgroundImage = url ? `url("${String(url).replace(/"/g, '%22')}")` : '';
    if (placeholder) placeholder.style.display = url ? 'none' : 'block';
  }

  function reset() {
    const filed = el('scan-crate-filed');
    if (filed) filed.innerHTML = '';
    setFront('');
  }

  function fileCurrent() {
    const cover = el('scanning-cover-art');
    const filed = el('scan-crate-filed');
    if (!cover || !filed) return;
    // Las archivadas corren un lugar; la que pasa el máximo se va.
    [...filed.children].forEach((c) => {
      const slot = Number(c.dataset.slot) + 1;
      if (slot > FILED_MAX) { c.remove(); return; }
      c.dataset.slot = String(slot);
      c.style.setProperty('--slot', slot);
    });
    const card = global.document.createElement('div');
    card.className = 'scan-crate-card is-filed';
    card.style.backgroundImage = cover.style.backgroundImage;
    card.dataset.slot = '0';
    card.style.setProperty('--slot', 0);
    filed.prepend(card);
    void card.offsetWidth; // arranca desde el frente y se desliza a su lugar
    card.dataset.slot = '1';
    card.style.setProperty('--slot', 1);
  }

  function show(url) {
    const sleeve = global.document && global.document.querySelector('.scan-centerpiece .scan-sleeve');
    const cover = el('scanning-cover-art');
    if (cover && cover.style.backgroundImage) fileCurrent();
    setFront(url);
    if (sleeve) {
      sleeve.classList.remove('crate-enter');
      void sleeve.offsetWidth;
      sleeve.classList.add('crate-enter');
    }
  }

  const ScanCrate = { reset, show, FILED_MAX };
  global.ScanCrate = ScanCrate;
  if (typeof module !== 'undefined' && module.exports) module.exports = ScanCrate;
})(typeof window !== 'undefined' ? window : globalThis);
