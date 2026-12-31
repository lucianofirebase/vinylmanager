/**
 * Imágenes de la ficha de la Chrome Web Store, con datos inventados (tools/store-demo.js) y sin red:
 *   - captura-1..5 (1280×800): la app de verdad, con un análisis terminado.
 *   - promo-440x280: el mosaico promocional (tools/store-promo.js).
 * Uso: node tools/capture-store.js [carpeta de salida]   (por defecto, store-assets/)
 */
const path = require('node:path');
const { openDashboard, ORIGIN } = require('../test/helpers/load-dashboard');
const { DEMO, coverSvg, seedDemo } = require('./store-demo');
const { PROMO_SIZE, promoHtml } = require('./store-promo');

const OUT = path.resolve(process.argv[2] || path.join(__dirname, '../store-assets'));

const showShops = () => { navigateToView('results-sellers', false); renderResults(); flushSellerCards(); };
// El panel de compra termina en el campo del presupuesto, para que la foto no corte por la mitad los botones que siguen.
const endPanelAtBudget = () => {
  const box = document.querySelector('.buy-col__in');
  box.style.maxHeight = document.getElementById('budget-amount').parentElement.getBoundingClientRect().bottom - box.getBoundingClientRect().top + 20 + 'px';
};
// Nombre, tema, datos de más (seedDemo), vista y, con la vista ya dibujada, lo que falta para la foto.
const SHOTS = [
  { name: 'captura-1-vendedores', theme: 'light', shortPanel: true, justScanned: true, view: showShops,
    then: () => state.groupedSellers.slice(0, 2).forEach(s => togglePurchaseShop(s.name)) },
  { name: 'captura-2-vendedor-abierto', theme: 'light', shortPanel: true, paid: true, view: showShops,
    then: () => {
      const names = state.groupedSellers.slice(0, 2).map(s => s.name);
      names.forEach(togglePurchaseShop);
      expandSellerCard(names[0]);
      window.scrollTo({ top: document.getElementById('seller-card-' + names[0]).getBoundingClientRect().top + scrollY - 160, behavior: 'instant' });
    } },
  { name: 'captura-3-deseos', theme: 'light', view: () => { navigateToView('results-sellers', false); renderResults(); showWantlistManager(false); } },
  { name: 'captura-4-estadisticas', theme: 'noir', view: () => { navigateToView('results-sellers', false); renderResults(); switchTab('stats'); } },
  { name: 'captura-5-presupuesto', theme: 'light', budget: { amount: 250, currency: 'USD', priority: 'count', stores: 3 }, view: showShops,
    then: () => {
      document.querySelector('.sort-tab:nth-child(2)').click();
      document.activeElement.blur();
      const box = document.querySelector('.buy-col__in');
      box.scrollTop += document.querySelector('.budget-bar').getBoundingClientRect().top - box.getBoundingClientRect().top - 28;
    } }
];

async function capture({ name, view, then, shortPanel, ...data }) {
  const ctx = await openDashboard({ settleMs: 800 });
  try {
    await ctx.page.route('https://i.discogs.com/tapa-*', (r) => r.fulfill({ contentType: 'image/svg+xml', body: coverSvg(Number(/tapa-(\d+)/.exec(r.request().url())[1])) }));
    await ctx.page.setViewportSize({ width: 1280, height: 800 });
    await ctx.page.evaluate(seedDemo, { demo: DEMO, ...data });
    await ctx.page.evaluate(view);
    await ctx.page.waitForTimeout(700);
    if (then) await ctx.page.evaluate(then);
    if (shortPanel) await ctx.page.evaluate(endPanelAtBudget);
    await ctx.page.waitForTimeout(1200);
    await ctx.page.screenshot({ path: path.join(OUT, name + '.png') });
    if (ctx.errors.length) throw new Error(name + ': ' + ctx.errors.join('; '));
  } finally { await ctx.close(); }
}

async function capturePromo() {
  const ctx = await openDashboard({ settleMs: 0 });
  try {
    await ctx.page.route(ORIGIN + '/promo.html', (r) => r.fulfill({ contentType: 'text/html', body: promoHtml() }));
    await ctx.page.setViewportSize(PROMO_SIZE);
    await ctx.page.goto(ORIGIN + '/promo.html');
    await ctx.page.evaluate(() => document.fonts.ready);
    await ctx.page.screenshot({ path: path.join(OUT, `promo-${PROMO_SIZE.width}x${PROMO_SIZE.height}.png`) });
  } finally { await ctx.close(); }
}

(async () => {
  await Promise.all([...SHOTS.map(capture), capturePromo()]);
  console.log('Imágenes en ' + OUT);
})().catch(e => { console.error(e); process.exit(1); });
