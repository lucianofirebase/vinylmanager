/**
 * Vinyl Stock Manager • Las tiendas mientras se analiza (js/ui/scan-live.js)
 * El análisis lleva varios minutos: en vez de esperar mirando una barra, la lista de tiendas se va armando a la vista.
 * Todavía no se puede usar (inert): son cuentas a medio hacer. No le pide nada a Discogs; dibuja con lo que ya se leyó.
 * El final lo dibuja renderResults (renderers.js), que durante el análisis no corre (state.resultsOnHold).
 *
 * ScanLive.start()     vacía la lista, la muestra y la traba
 * ScanLive.update()    se leyeron más discos: la redibuja, como mucho cada EVERY_MS
 * ScanLive.lock()      solo la traba (se buscan discos nuevos y lo que hay sigue a la vista)
 * ScanLive.stop()      ya se puede usar
 */
const ScanLive = (() => {
  const SHOPS = 20;          // las que entran en pantalla y un poco más
  const EVERY_MS = 2500;
  const EMPTY_MS = 600;      // hasta que aparece la primera
  // Todo menos los dos avisos de que se podrá usar después (.live-note y .buy-wait): un lector de pantalla los tiene que leer.
  const LOCKED = '#nav-back-btn, #header-nav-row, #filter-toolbar, .results-main > :not(#results-view-wrapper), #scan-changes, .buy-col > :not(.buy-wait), .shop-list > :not(.live-note)';
  let active = false, timer = null, due = 0, country = 'all';

  function setLocked(on) {
    document.querySelectorAll(LOCKED).forEach(el => { el.inert = on; });
    document.body.classList.toggle('is-scan-locked', on);
  }

  // Al reagrupar, un país sin tiendas todavía se cae de la lista del filtro: se conserva el elegido.
  function keepCountry() {
    if (filterCountry.value === country) return;
    filterCountry.add(new Option(I18n.countryName(country), country));
    filterCountry.value = country;
  }

  // Con tus filtros y tu orden. Al principio casi ninguna llega al mínimo de discos elegido: van después de las que sí.
  function shopsSoFar() {
    const filters = resultFilters();
    const shops = FilterEngine.sortSellers(FilterEngine.applyFilters(state.groupedSellers, { ...filters, minMatches: 1, searchQuery: '', ...sellerPricing() }), sortBy.value, CURRENCY_MAP);
    const reaches = s => s.displayListings.length >= filters.minMatches;
    const enough = shops.filter(reaches);
    return { enough, all: [...enough, ...shops.filter(s => !reaches(s))] };
  }

  function shopCard(seller) {
    const card = document.createElement('div');
    card.className = 'seller-card';
    card.id = 'seller-card-' + seller.name;
    card.innerHTML = shopSummaryHTML(seller, shopAccount(seller), { shown: [], expanded: false, live: true });
    return card;
  }

  // En segundo plano no hace falta: el próximo lote la pone al día. Si no se puede dibujar, el análisis sigue.
  function paint() {
    if (document.hidden) return;
    try { draw(); } catch (e) { active = false; log(e.message, 'warning'); }
  }

  function draw() {
    const began = performance.now();
    if (currentAppView !== 'results-sellers') navigateToView('results-sellers', false);
    groupListingsBySeller();
    keepCountry();
    const { enough, all } = shopsSoFar(), key = el => el.id;
    const before = MotionPolish.flipCapture(resultsGrid, '.seller-card', key);
    resultsGrid.replaceChildren(...all.slice(0, SHOPS).map(shopCard));
    MotionPolish.flipPlay(resultsGrid, '.seller-card', key, before);
    renderSortTabs(enough.length ? enough : all);
    const offers = state.groupedSellers.reduce((n, s) => n + s.listings.length, 0);
    showScanTally(state.groupedSellers.length, offers);
    document.getElementById('ticker-sellers-count').textContent = I18n.formatNumber(state.groupedSellers.length);
    document.getElementById('ticker-matches-count').textContent = I18n.formatNumber(offers);
    // Con listas enormes, redibujar no puede llevarse más que una parte chica del tiempo.
    due = Date.now() + Math.max(all.length ? EVERY_MS : EMPTY_MS, (performance.now() - began) * 15);
  }

  function start() {
    active = true;
    due = 0;
    country = filterCountry.value;
    rememberExpandedSellers(resultsGrid);
    cancelSellerCardsJob();
    state.visibleSellers = [];
    resultsGrid.replaceChildren();
    renderSortTabs([]);
    navigateToView('results-sellers', false);
    noResultsState.style.display = 'none';
    document.body.classList.add('is-scan-live');
    setLocked(true);
    if (state.allListings.length) paint(); // al reanudar ya hay tiendas
  }

  function update() {
    if (!active || timer) return;
    const wait = due - Date.now();
    if (wait <= 0) return paint();
    timer = setTimeout(() => { timer = null; if (active) paint(); }, wait);
  }

  function stop() {
    active = false;
    clearTimeout(timer);
    timer = null;
    document.body.classList.remove('is-scan-live');
    setLocked(false);
  }

  return { start, update, stop, lock: () => setLocked(true) };
})();
