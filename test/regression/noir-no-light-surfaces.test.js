/**
 * En Noir ninguna superficie grande queda con fondo claro (dashboard.css fija blancos con
 * !important que Noir tiene que pisar): panel de escaneo, menú de cuenta, pestañas de
 * "Discos sin stock directo", ajustes y resultados.
 */
const { test, describe } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const VIEWS = {
  'panel de escaneo': () => { document.getElementById('status-card').style.display = 'block'; },
  'menú de cuenta': () => { document.getElementById('input-fallback').style.display = 'block'; },
  'ajustes': () => openSettingsModal(),
  'resultados': () => { navigateToView('results-sellers', false); switchTab('sellers'); renderResults(); },
  'estadísticas': () => { navigateToView('results-sellers', false); switchTab('stats'); }
};

describe('Noir sin superficies claras', () => {
  for (const [name, show] of Object.entries(VIEWS)) {
    test(name, async () => {
      const ctx = await openDashboard({ mode: 'extension' });
      try {
        await ctx.page.setViewportSize({ width: 1300, height: 900 });
        await ctx.page.evaluate((src) => {
          document.documentElement.setAttribute('data-theme', 'noir');
          const L = (releaseId) => ({ releaseId, sellerName: 'jeff', shipsFrom: 'France', currency: 'EUR', priceVal: 20, shippingVal: 8,
            mediaCondition: 'M', sleeveCondition: 'M', rating: 100, ratingCount: 10, thresholds: {}, listingId: String(releaseId) });
          state.wants = [1, 2, 3].map(id => ({ id, title: 'Disco ' + id, artist: 'A', totalWorldListings: id === 3 ? 0 : undefined }));
          state.allListings = [L(1), L(2)];
          groupListingsBySeller();
          (0, eval)('(' + src + ')')();
        }, show.toString());
        await ctx.page.waitForTimeout(400);
        const light = await ctx.page.evaluate(() => {
          const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(',').map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] }; };
          const lum = ({ r, g, b }) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
          return [...document.querySelectorAll('body *')].filter(el => {
            const rc = el.getBoundingClientRect();
            if (rc.width < 30 || rc.height < 14 || rc.bottom < 0 || rc.top > innerHeight) return false;
            const cs = getComputedStyle(el);
            // Imágenes y gráficos (role="img", p. ej. la barra de disponibilidad de Estadísticas) usan colores de dato, no son superficies.
            if (cs.visibility === 'hidden' || +cs.opacity === 0 || el.closest('img, .scan-cover-image, [role="img"]')) return false;
            const bg = parse(cs.backgroundColor);
            return bg && bg.a > 0.4 && lum(bg) > 0.55;
          }).map(el => (el.id ? '#' + el.id : '') + '.' + String(el.className).split(' ').slice(0, 3).join('.'));
        });
        assert.deepStrictEqual(light, []);
      } finally {
        await ctx.close();
      }
    });
  }
});
