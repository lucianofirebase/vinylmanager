/**
 * Regresión C1 (auditoría): los favoritos (★) no deben perderse al recargar la wantlist
 * ni al recargar la página. Usa el dashboard real, un clic real en la estrella y una
 * respuesta simulada de la API de Discogs (sin red).
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const USER = 'fav_tester';
const API_WANTS = {
  pagination: { pages: 1 },
  wants: [101, 102, 103].map(id => ({
    id,
    basic_information: { id, title: `Fav Disco ${id}`, artists: [{ name: `Artista ${id}` }], year: 1970, formats: [], labels: [] }
  }))
};

describe('favoritos (★) persisten', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(([user, apiWants]) => {
      localStorage.setItem('discogs_username', user);
      state.username = user;
      // Discogs simulado: loadWantlist pide la wantlist por fetchThroughTab.
      window.fetchThroughTab = async () => JSON.stringify(apiWants);
      window.fetchDirect = async () => JSON.stringify(apiWants);
    }, [USER, API_WANTS]);
  });
  after(async () => { if (ctx) await ctx.close(); });

  const loadWants = () => ctx.page.evaluate(async () => { await loadWantlist(); });
  const priorities = () => ctx.page.evaluate(() =>
    (state.wants || []).filter(w => w.isPriority).map(w => w.id).sort());

  async function clickStar(title) {
    await ctx.page.evaluate(() => renderWantsListInManager(true));
    const ok = await ctx.page.evaluate((t) => {
      const card = [...document.querySelectorAll('#wants-list-grid .record-card')].find(c => c.textContent.includes(t));
      const btn = card && card.querySelector('.record-star-btn');
      if (!btn) return false;
      btn.click();
      return true;
    }, title);
    assert.ok(ok, `no encontré la estrella de "${title}" en la grilla`);
  }

  test('marcar ★ y recargar la wantlist conserva el favorito', async () => {
    await loadWants();
    assert.deepStrictEqual(await priorities(), []);
    await clickStar('Fav Disco 102');
    assert.deepStrictEqual(await priorities(), [102]);

    await loadWants(); // vuelve a bajar todo de "Discogs", que no conoce los favoritos
    assert.deepStrictEqual(await priorities(), [102]);

    const cached = await ctx.page.evaluate((u) =>
      JSON.parse(localStorage.getItem(`discogs_wants_cache_${u}`)).filter(w => w.isPriority).map(w => w.id), USER);
    assert.deepStrictEqual(cached, [102], 'el caché de la wantlist debe guardar la ★');
  });

  test('desmarcar ★ también persiste', async () => {
    await clickStar('Fav Disco 102');
    await clickStar('Fav Disco 101');
    await loadWants();
    assert.deepStrictEqual(await priorities(), [101]);
  });

  test('marcar ★ y recargar la página (sin escanear) conserva el favorito', async () => {
    await clickStar('Fav Disco 103');
    assert.deepStrictEqual(await priorities(), [101, 103]);
    await ctx.page.reload({ waitUntil: 'load' });
    await ctx.page.waitForTimeout(1000);
    assert.deepStrictEqual(await priorities(), [101, 103]);
  });
});
