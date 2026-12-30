/**
 * Todas las pantallas de la app, una por una y con datos inventados, para mirar algo en cada una (test/regression/type-sizes.test.js).
 * prepare(page, theme) carga los datos; cada pantalla de SCREENS es una función que se ejecuta en la página y la deja a la vista.
 */
async function prepare(page, theme = 'light') {
  await page.evaluate((theme) => {
    document.documentElement.dataset.theme = theme;
    for (const f of ['verifyDisplayedSellersAsp', 'syncCartOnce', 'saveCompletedScanResults', 'markAddedInDiscogs']) window[f] = () => {};
    window.loadSellerShippingPolicies = async () => {};
    window.getApplePreviews = async () => [];
    window.buildYouTubeEmbedUrl = (id) => 'about:blank#' + id;
    DiscogsOAuth.isConnected = () => true; DiscogsOAuth.getUsername = () => 'coleccionista_del_sur';
    DiscogsLibrary.wants = async () => [];
    document.getElementById('buyer-country').value = state.buyerCountry = 'Uruguay';
    state.displayCurrency = 'USD'; appStore.setState({ displayCurrency: 'USD' });
    const TITLES = ['Trabalho De Conclusão De Curso: Música Para Dançar Em Casas Vacías Durante El Invierno', 'Kind Of Blue', 'Spirit Of Eden', 'The Noise Made By People'];
    state.wants = Array.from({ length: 16 }, (_, i) => ({ id: i + 1, title: TITLES[i % 4] + (i > 3 ? ' ' + i : ''), artist: ['Alice Coltrane', 'Os Mutantes', 'The Durutti Column'][i % 3], year: 1970 + i, isPriority: i % 5 === 0, formats: 'LP, Album', label: 'Sello Del Puerto', catno: 'S-' + i, dateAdded: '2026-01-10T00:00:00Z' }));
    const SHOPS = [['Disquería de la Estación Central', 'Portugal', 'EUR', 99.8, 12310, 9, 17], ['Surco Lento', 'Germany', 'EUR', 100, 5420, 7, 19], ['Lado B Discos', 'United States', 'USD', 99.6, 1180, 5, 15], ['Mesa de Saldos', 'Japan', 'JPY', null, null, 3, 2400]];
    const songs = ['Uno', 'Late Night Driving (Original Mix)', 'Tres', 'Cuatro', 'Cinco'];
    window.getReleaseDetails = async (id) => ({ artists: [{ name: 'Various', join: '', anv: '' }], genres: ['Electronic'], styles: ['House', 'Deep House'],
      tracklist: songs.map((title, i) => ({ position: 'A' + (i + 1), title, duration: '5:20', type_: 'track', artists: [{ name: 'Artista ' + i, join: '', anv: '' }] })),
      videos: songs.map((title, i) => ({ uri: 'https://youtu.be/AAAAAAAA' + id + i + 'x', title: 'Artista - ' + title, duration: 200 })) });
    window.showShops = () => {
      state.allListings = SHOPS.flatMap(([sellerName, shipsFrom, currency, rating, ratingCount, n, base], s) => state.wants.slice(s, s + n).map((w, k) => ({ releaseId: w.id, listingId: `${s + 1}${w.id}`, sellerName, sellerId: s + 1, shipsFrom, currency, rating, ratingCount, thresholds: {},
        priceVal: base * (1 + ((w.id * 7) % 5) / 10), shippingVal: s === 3 ? null : 14, mediaCondition: ['Near Mint (NM or M-)', 'Very Good Plus (VG+)', 'Mint (M)'][k % 3], sleeveCondition: 'Very Good Plus (VG+)' })));
      filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = false;
      groupListingsBySeller();
      state.groupedSellers.forEach(s => { s.aspChecked = true; s.shippingPolicy = { status: 'success', country: 'Uruguay', currency: s.currency, shipsToCountry: true, freeShipping: false, methods: [] }; });
      navigateToView('results-sellers', false); renderResults(); flushSellerCards();
    };
    window.clearScreen = () => {
      if (typeof closeAllModals === 'function') closeAllModals();
      document.querySelectorAll('dialog[open]').forEach(d => d.close());
      document.querySelectorAll('.toast-item').forEach(x => x.remove());
      PreviewPlayer.stop(); hideRestoreOffer(); window.scrollTo(0, 0);
    };
  }, theme);
}

// Nombre → qué hacer en la página. El orden importa: las primeras son de antes de analizar.
const SCREENS = {
  inicio: () => navigateToView('wizard-2', false),
  deseos: () => showWantlistManager(false),
  restaurar: () => showRestoreOffer({ dateText: '15 dic', ageText: '1 hora', sellers: 214, offers: 1250, alone: true }, () => {}, () => {}),
  analizar: () => openScanCacheModal(),
  tiendas: () => showShops(),
  tienda: () => { showShops(); expandSellerCard(state.groupedSellers[0].name); },
  compra: () => {
    localStorage.setItem(BUDGET_STORAGE_KEY, JSON.stringify({ amount: 250, currency: 'USD' })); showShops();
    document.getElementById('budget-amount').value = '250'; renderBudgetResults(); state.groupedSellers.slice(0, 2).forEach(s => togglePurchaseShop(s.name));
  },
  detalle: () => openQuickInspector(state.groupedSellers[0].name, 1),
  reproductor: () => { PreviewPlayer.start({ releaseId: '2', title: 'Kind Of Blue', artist: 'Os Mutantes', seller: 'Surco Lento', listingId: '22', cover: '' }); showToast('Se copió el nombre del tema', 'success', 60000); },
  estadisticas: () => { switchTab('stats'); calculateAndRenderStats(); },
  'para vos': () => {
    recos.busy = false;
    recos.data = { user: DiscogsOAuth.getUsername(), at: Date.now(), criteria: recosCriteria(), failed: 0, items: Array.from({ length: 6 }, (_, i) => ({ id: 900 + i, title: 'Nuevo ' + i, artist: 'Otra Banda', year: 1999, label: 'Sello', catno: 'S1', formats: [], reasons: [{ kind: 'label', n: 3, name: 'Sello' }], want: 5, have: 3 })) };
    switchTab('recos'); renderRecos();
  },
  'ayuda de para vos': () => openRecosHelp(),
  'listado propio': () => {
    switchTab('local', true); openLocalSheetModal();
    processParsedLocalMatrix([['Artista', 'Disco', 'Precio'], ['Alice Coltrane', 'Kind Of Blue', '20'], ['Os Mutantes', 'Kind Of Blue', '30']]);
  },
  'coincidencias propias': () => handleRunLocalMatch(),
  ajustes: () => openSettingsModal(),
  exportar: () => openExportSheetsModal(),
  engranaje: () => document.querySelector('[data-menu-toggle="hdr-settings-menu"]').click(),
  pregunta: () => { appConfirm('¿Vaciar la lista de esta compra?'); }
};

// Recorre las pantallas y llama a look(nombre) con cada una a la vista.
async function visit(page, look, only = Object.keys(SCREENS)) {
  for (const name of Object.keys(SCREENS).filter(n => only.includes(n))) {
    await page.evaluate(() => clearScreen());
    await page.evaluate(SCREENS[name]);
    await page.waitForTimeout(600);
    await look(name);
  }
}

module.exports = { prepare, visit, SCREENS };
