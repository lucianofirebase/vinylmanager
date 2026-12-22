/**
 * Capturas de la ficha de la Chrome Web Store (store-assets/captura-*.png, 1280×800), con datos inventados:
 * tiendas y precios ficticios y tapas dibujadas. Uso: node tools/capture-store.js [carpeta de salida]
 */
const path = require('node:path');
const { openDashboard } = require('../test/helpers/load-dashboard');

const OUT = path.resolve(process.argv[2] || path.join(__dirname, '../store-assets'));

const PALETTE = [['#E02B20', '#F3E2C0'], ['#1F3A5F', '#E9C646'], ['#2F5D4B', '#F0ECE4'], ['#5B2A86', '#F59E4B'], ['#0B0B0C', '#E5E1D4'], ['#C65A3A', '#22364A'], ['#E8B04B', '#1A1A1A'], ['#3D7C8C', '#F5F0E8']];
// Tapa inventada: un color y una forma según el número de disco.
function coverSvg(i) {
  const [bg, fg] = PALETTE[i % PALETTE.length];
  const shape = ['<circle cx="50" cy="50" r="28"/>', '<path d="M0 100 100 0V100Z"/>', '<path d="M0 32h100v11H0zM0 56h100v11H0z"/>', '<path d="M18 18h64v40H18z"/>'][(i + Math.floor(i / 4)) % 4];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 100 100"><path fill="${bg}" d="M0 0h100v100H0z"/><g fill="${fg}">${shape}</g></svg>`;
}

function seed(theme) {
  if (theme === 'noir') document.documentElement.setAttribute('data-theme', 'noir');
  const albums = [['Talk Talk', 'Spirit Of Eden', 1988], ['Can', 'Tago Mago', 1971], ['Alice Coltrane', 'Journey In Satchidananda', 1971],
    ['Cocteau Twins', 'Heaven Or Las Vegas', 1990], ['Pharoah Sanders', 'Karma', 1969], ['Broadcast', 'The Noise Made By People', 2000],
    ['Os Mutantes', 'Os Mutantes', 1968], ['Stereolab', 'Dots And Loops', 1997], ['Arthur Russell', 'World Of Echo', 1986],
    ['Slowdive', 'Souvlaki', 1993], ['Neu!', "Neu! '75", 1975], ['Tortoise', 'TNT', 1998], ['Sade', 'Diamond Life', 1984],
    ['Laraaji', 'Day Of Radiance', 1980], ['The Durutti Column', 'LC', 1981], ['Gal Costa', 'Gal Costa', 1969]];
  const cover = (i) => `https://i.discogs.com/tapa-${i}.svg`; // la dibuja coverSvg (sin red)
  state.buyerCountry = 'Uruguay';
  state.displayCurrency = 'USD'; appStore.setState({ displayCurrency: 'USD' });
  state.wants = albums.map(([artist, title, year], i) => ({ id: i + 1, artist, title, year, image: cover(i), isPriority: [0, 3, 8].includes(i), dateAdded: '2026-01-10T00:00:00Z' }));
  const mint = ['Near Mint (NM or M-)', 'Very Good Plus (VG+)', 'Mint (M)'];
  const shops = [['Disquería del Faro', 'Portugal', 'EUR', 99.8, 2310, [1, 2, 3, 4, 5, 6, 7, 8, 9], 17], ['Surco Lento', 'Germany', 'EUR', 100, 5420, [4, 6, 8, 10, 11, 13, 14], 19],
    ['Lado B Discos', 'Spain', 'EUR', 99.6, 1180, [2, 5, 9, 12, 15], 15], ['Púa Fina', 'France', 'EUR', 99.9, 860, [1, 7, 12, 16], 14], ['Vinilos del Puerto', 'Uruguay', 'USD', 100, 210, [3, 10, 13], 12]];
  state.allListings = shops.flatMap(([sellerName, shipsFrom, currency, rating, ratingCount, ids, base], s) => ids.map((id, k) => ({
    releaseId: id, listingId: String(1000 * (s + 1) + id), sellerName, sellerId: s + 1, shipsFrom, currency, rating, ratingCount, thresholds: {},
    priceVal: base + ((id * 7 + s * 3) % 13), shippingVal: shipsFrom === 'Uruguay' ? 5 : 14, mediaCondition: mint[(id + k) % 3], sleeveCondition: mint[(id + k + 1) % 3] })));
  groupListingsBySeller();
  // Envío ya consultado: sin red, si no, las tarjetas quedarían en "consultando".
  state.groupedSellers.forEach(x => { x.aspChecked = true; x.shippingPolicy = { status: 'success', country: 'Uruguay', currency: x.currency, shipsToCountry: true, freeShipping: false, methods: [] }; });
}

const results = () => { navigateToView('results-sellers', false); renderResults(); flushSellerCards(); };
const SHOTS = [
  ['captura-1-vendedores', 'light', results],
  ['captura-2-vendedor-abierto', 'noir', results, () => { const s = state.groupedSellers[0].name; expandSellerCard(s); window.scrollTo({ top: document.getElementById('seller-card-' + s).getBoundingClientRect().top + scrollY - 190, behavior: 'instant' }); }],
  ['captura-3-deseos', 'light', () => { navigateToView('results-sellers', false); renderResults(); showWantlistManager(false); }],
  ['captura-4-estadisticas', 'noir', () => { navigateToView('results-sellers', false); renderResults(); switchTab('stats'); }],
  ['captura-5-presupuesto', 'light', () => { localStorage.setItem('vsm_budget', JSON.stringify({ amount: 400, currency: 'USD', priority: 'count', stores: 3 })); navigateToView('results-sellers', false); renderResults(); },
    () => window.scrollTo({ top: document.getElementById('budget-planner').getBoundingClientRect().top + scrollY - 190, behavior: 'instant' })]
];

(async () => {
  await Promise.all(SHOTS.map(async ([name, theme, view, then]) => {
    const ctx = await openDashboard({ settleMs: 800 });
    try {
      await ctx.page.route('https://i.discogs.com/tapa-*', (r) => r.fulfill({ contentType: 'image/svg+xml', body: coverSvg(Number(/tapa-(\d+)/.exec(r.request().url())[1])) }));
      await ctx.page.setViewportSize({ width: 1280, height: 800 });
      await ctx.page.evaluate(seed, theme);
      await ctx.page.evaluate(view);
      await ctx.page.waitForTimeout(700);
      if (then) await ctx.page.evaluate(then);
      await ctx.page.waitForTimeout(900);
      await ctx.page.screenshot({ path: path.join(OUT, name + '.png') });
      if (ctx.errors.length) throw new Error(name + ': ' + ctx.errors.join('; '));
    } finally { await ctx.close(); }
  }));
  console.log('Capturas en ' + OUT);
})().catch(e => { console.error(e); process.exit(1); });
