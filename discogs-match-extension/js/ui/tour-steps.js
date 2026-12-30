/**
 * Vinyl Stock Manager • Pasos de la guía de primer uso (js/ui/tour-steps.js)
 * Una guía por sección. La dibuja js/ui/first-tour.js; los textos son tour.<id>.title, .text y .do (qué tocar).
 * Cada paso: { id, at } → qué señala, en orden de preferencia. Los que hay que hacer para seguir suman:
 *   until()  ya está hecho. Si lo estaba al llegar, el paso solo explica.
 *   tap      qué parte de lo señalado responde (si no, toda).
 *   from     ilumina también desde ahí hasta lo señalado.
 *   undo()   deja las cosas como estaban, después de mostrar el resultado (tour.<id>.done).
 *   busy()   ya se tocó, pero todavía trabaja (tour.<id>.busy).
 *   button   el texto del botón, para nombrarlo igual que en pantalla.
 * after: aparece recién al terminar ese otro paso. leads: tocarlo lleva a otra sección, que sigue con su guía.
 * go: "Siguiente" toca lo señalado y termina.
 * Solo se pide hacer lo que queda acá: nada que cambie el carrito ni la lista de Discogs.
 */
(function (global) {
  const OPEN = '.seller-card.is-expanded';
  const ROW = `${OPEN} .seller-listing-row`;
  const PICK = `${OPEN} [data-pick-shop]`;
  const $ = (sel) => document.querySelector(sel);

  const STAGES = {
    start: [
      { id: 'fav', at: ['#wants-list-grid'], until: () => (state.wants || []).some(w => w.isPriority) },
      { id: 'start', at: ['#start-scan-btn', '#manager-start-scan-top-btn', '#mobile-start-scan-btn'], go: true }
    ],
    results: [
      { id: 'shops', at: ['#sort-tabs'] },
      { id: 'open', at: [`${OPEN} .shop-head`, '.seller-card .shop-head'], until: () => Boolean($(OPEN)) },
      { id: 'pick', at: [ROW], after: 'open', from: `${OPEN} .shop-head`, tap: 'input', until: () => !$(`${ROW} input`)?.checked, undo: () => $(`${ROW} input`)?.click() },
      { id: 'add', at: [PICK], after: 'open', until: () => $(PICK)?.getAttribute('aria-pressed') === 'true', button: 'buy.pick' },
      { id: 'buy', at: ['#buy-toggle', '#purchase-panel'] },
      { id: 'budget', at: ['#budget-planner .budget-bar'] },
      { id: 'filters', at: ['#filter-toolbar'] },
      { id: 'sections', at: ['#tab-navigation'], leads: true }
    ],
    recos: [
      { id: 'from', at: ['.recos-from'] },
      { id: 'mix', at: ['.recos-mix:not([data-recos-panel]) .recos-mix__fields'] },
      { id: 'mates', at: ['[data-recos-panel]'] },
      { id: 'search', at: ['.recos-mix:not([data-recos-panel]) [data-recos-go]'], until: () => !recos.busy && Boolean(recosData()), busy: () => recos.busy, button: 'recos.go' },
      { id: 'cards', at: ['.reco'], after: 'search' }
    ],
    stats: [
      { id: 'stock', at: ['.st-hero'] },
      { id: 'cheap', at: ['#card-cheapest-ranking'] },
      { id: 'missing', at: ['#stats-not-for-sale-card'] }
    ],
    local: [
      { id: 'sheet', at: ['#btn-open-local-modal-empty', '#btn-reopen-local-modal'] },
      { id: 'order', at: ['#btn-copy-local-matches'] }
    ]
  };
  const VIEWS = { wantlist: 'start', 'results-sellers': 'results', 'results-recos': 'recos', 'results-stats': 'stats', 'results-local': 'local' };

  const isShown = (el) => Boolean(el) && el.checkVisibility() && el.getBoundingClientRect().height > 0;
  const place = (step) => step.at.map($).find(isShown);

  // Los pasos que se pueden mostrar ahora, más los que van a aparecer al hacer uno de esos.
  function available(stage) {
    const now = [];
    (STAGES[stage] || []).forEach(step => { if (place(step) || now.some(s => s.id === step.after)) now.push(step); });
    return now;
  }

  global.TourSteps = { STAGES, isShown, place, available, stageOf: (view) => VIEWS[view] || '', viewOf: (stage) => Object.keys(VIEWS).find(v => VIEWS[v] === stage) };
})(window);
