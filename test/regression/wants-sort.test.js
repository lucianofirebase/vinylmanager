/**
 * Lista de deseos ("Marcá tus favoritos"): por defecto, los últimos agregados primero, como la lista de deseos de
 * Discogs (comprobado el 21/12/2026); también los primeros agregados. La elección se recuerda,
 * y si la lista guardada no trae fechas (se cargó antes de este cambio) se avisa que hay que actualizarla.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('orden de la lista de deseos', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  const titles = () => ctx.page.evaluate(() => [...document.querySelectorAll('#wants-list-grid .record-card')].map(c => c.dataset.title));
  const choose = (v) => ctx.page.evaluate((v) => { const s = document.getElementById('wants-sort'); s.value = v; s.dispatchEvent(new Event('change')); }, v);

  test('ordena por fecha de agregado y lo recuerda', async () => {
    await ctx.page.evaluate(() => {
      state.wants = [['viejo', '2022-01-01T00:00:00Z'], ['nuevo', '2025-01-01T00:00:00Z'], ['medio', '2024-01-01T00:00:00Z']]
        .map(([title, dateAdded], i) => ({ id: i + 1, title, artist: 'X', dateAdded }));
      navigateToView('wantlist', false);
    });
    assert.deepStrictEqual(await titles(), ['nuevo', 'medio', 'viejo'], 'por defecto, como en Discogs');
    await choose('added-asc');
    assert.deepStrictEqual(await titles(), ['viejo', 'medio', 'nuevo']);
    assert.strictEqual(await ctx.page.evaluate(() => localStorage.getItem('wants_sort')), 'added-asc');
    assert.deepStrictEqual(await ctx.page.evaluate(() => state.wants.map(w => w.title)), ['viejo', 'nuevo', 'medio'], 'no cambia el orden guardado');
  });

  test('sin fechas avisa que hay que actualizar la lista', async () => {
    await ctx.page.evaluate(() => { state.wants = [{ id: 1, title: 'a', artist: 'X' }]; renderWantsListInManager(true); });
    await choose('added-desc');
    const toasts = await ctx.page.evaluate(() => [...document.querySelectorAll('.toast-item')].map(t => t.textContent));
    assert.ok(toasts.some(t => /Actualizar lista/.test(t)), JSON.stringify(toasts));
  });

  test('el buscador ignora tildes y mayúsculas', async () => {
    const r = await ctx.page.evaluate(() => {
      state.wants = [{ id: 1, title: 'Début', artist: 'Björk' }, { id: 2, title: 'Otro', artist: 'Banda' }];
      wantsSearchInput.value = 'BJORK';
      renderWantsListInManager(true);
      const out = [...document.querySelectorAll('#wants-list-grid .record-card')].map(c => c.dataset.wantId);
      wantsSearchInput.value = '';
      return out;
    });
    assert.deepStrictEqual(r, ['1']);
  });
});
