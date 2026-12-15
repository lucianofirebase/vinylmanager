#!/usr/bin/env node
/**
 * Compara el estilo computado de toda la app antes y después de un cambio de CSS
 * (etapa 0 de docs/propuesta-limpieza-dashboard-css.md).
 *
 *   node tools/compare-styles.js dump  <archivo.json>   vuelca estilos (vistas × temas × anchos)
 *   node tools/compare-styles.js diff  <antes.json> <después.json>   lista las diferencias; sale con 1 si hay
 *
 * Uso típico: dump antes.json → editar el CSS → dump despues.json → diff. Criterio: 0 diferencias.
 * Usa el mismo arnés que los tests (Chrome/Edge instalado, sin red, `chrome` simulado).
 */
const fs = require('node:fs');
const path = require('node:path');
const { openDashboard } = require(path.join(__dirname, '..', 'test', 'helpers', 'load-dashboard'));

const PROPS = ['display', 'position', 'visibility', 'opacity', 'color', 'background-color', 'background-image',
  'border-top-color', 'border-top-width', 'border-top-style', 'border-left-width', 'border-radius', 'box-shadow',
  'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'text-transform', 'text-align',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'width', 'height', 'max-width', 'gap', 'flex-direction', 'justify-content', 'align-items', 'grid-template-columns',
  'z-index', 'overflow', 'transform', 'cursor', 'outline-style'];

// Datos de prueba: lista de deseos, ofertas y vendedores agrupados.
function seedData() {
  const L = (releaseId, sellerName) => ({ releaseId, sellerName, shipsFrom: 'France', currency: 'EUR', priceVal: 20 + releaseId,
    shippingVal: 8, mediaCondition: 'Near Mint (NM or M-)', sleeveCondition: 'Generic', rating: 99.5, ratingCount: 334,
    thresholds: {}, listingId: releaseId + sellerName });
  state.wants = [1, 2, 3, 4, 5, 6].map(id => ({ id, title: 'Disco ' + id, artist: 'Artista', year: 2022, isPriority: id === 1 }));
  state.allListings = [L(1, 'jeff'), L(2, 'jeff'), L(3, 'jeff'), L(4, 'decks'), L(5, 'decks')];
  groupListingsBySeller();
}

// Cada vista recibe la página ya cargada con datos.
const VIEWS = {
  inicio: () => {},
  'wizard-2': () => navigateToView('wizard-2', false),
  deseos: () => showWantlistManager(false),
  escaneo: () => { const c = document.getElementById('status-card'); if (c) c.style.display = 'block'; },
  vendedores: () => {
    navigateToView('results-sellers', false); renderResults(); flushSellerCards();
    const b = document.querySelector('.btn-collapse'); if (b) b.click();
  },
  stats: () => { navigateToView('results-sellers', false); renderResults(); switchTab('stats'); },
  ajustes: () => openSettingsModal(),
  restaurar: () => showRestoreOffer({ dateText: '15 dic', ageText: '1 hora', sellers: 2, offers: 5, alone: true }, () => {}, () => {})
};

async function dump(out) {
  const res = {};
  for (const width of [1300, 375]) {
    for (const theme of ['light', 'noir']) {
      for (const [name, fn] of Object.entries(VIEWS)) {
        const ctx = await openDashboard({ mode: 'extension', settleMs: 600 });
        try {
          await ctx.page.setViewportSize({ width, height: 900 });
          // Sin transiciones ni animaciones: el volcado no depende de en qué cuadro se tomó.
          await ctx.page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' });
          res[`${width}/${theme}/${name}`] = await ctx.page.evaluate(async ([seed, view, theme, props]) => {
            if (theme === 'noir') document.documentElement.setAttribute('data-theme', 'noir');
            (0, eval)('(' + seed + ')')();
            (0, eval)('(' + view + ')')();
            await new Promise(r => setTimeout(r, 400));
            document.getAnimations().forEach(a => a.cancel()); // las que arranca el JS (Web Animations)
            const rows = {};
            const seen = new Map();
            document.querySelectorAll('body *').forEach(el => {
              const base = el.tagName + (el.id ? '#' + el.id : '') + '.' + String(el.getAttribute('class') || '').trim().split(/\s+/).slice(0, 3).join('.');
              const n = (seen.get(base) || 0) + 1; seen.set(base, n);
              const cs = getComputedStyle(el);
              rows[base + '[' + n + ']'] = props.map(p => (p === 'transform' && el.style.transform) ? 'inline (JS)' : cs.getPropertyValue(p)).join('|');
            });
            return rows;
          }, [seedData.toString(), fn.toString(), theme, PROPS]);
        } finally { await ctx.close(); }
      }
    }
  }
  fs.writeFileSync(out, JSON.stringify(res));
  const n = Object.values(res).reduce((s, r) => s + Object.keys(r).length, 0);
  console.log(`compare-styles: ${Object.keys(res).length} pantallas, ${n} elementos → ${out}`);
}

function diff(a, b) {
  const A = JSON.parse(fs.readFileSync(a, 'utf8'));
  const B = JSON.parse(fs.readFileSync(b, 'utf8'));
  let count = 0;
  for (const screen of new Set([...Object.keys(A), ...Object.keys(B)])) {
    const x = A[screen] || {}, y = B[screen] || {};
    for (const el of new Set([...Object.keys(x), ...Object.keys(y)])) {
      if (x[el] === y[el]) continue;
      count++;
      if (count > 60) continue;
      if (!x[el] || !y[el]) { console.log(`${screen} ${el}: ${x[el] ? 'desapareció' : 'apareció'}`); continue; }
      const xa = x[el].split('|'), ya = y[el].split('|');
      const props = PROPS.filter((_, i) => xa[i] !== ya[i]).map(p => `${p}: ${xa[PROPS.indexOf(p)]} → ${ya[PROPS.indexOf(p)]}`);
      console.log(`${screen} ${el}: ${props.join('; ')}`);
    }
  }
  console.log(`compare-styles: ${count} diferencias`);
  return count;
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'dump' && args[0]) dump(args[0]).catch(e => { console.error(e); process.exit(1); });
else if (cmd === 'diff' && args[1]) process.exit(diff(args[0], args[1]) ? 1 : 0);
else { console.error('Uso: compare-styles.js dump <out.json> | diff <antes.json> <después.json>'); process.exit(2); }
