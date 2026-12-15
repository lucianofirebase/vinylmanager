/**
 * Se quitó "Comprados" (marcar discos como comprados, pestaña, ventana para agregar y sincronización con la
 * colección de Discogs): la lista de deseos sale siempre de Discogs, que ya refleja lo que se compró.
 * La ventana "Agregar disco comprado" no cerraba su <div> exterior y el inspector de discos (pre-escucha,
 * estado del vinilo) quedaba adentro de ella, oculto: abría con tamaño 0.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('sin "Comprados"', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({
      mode: 'extension',
      initScript: () => {
        localStorage.setItem('discogs_collection_cache_coutoff7', '[{"id":1,"title":"Viejo"}]');
        localStorage.setItem('discogs_collection_cache_user', '[]');
      }
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('no hay pestaña, ventana ni botón de comprado en la lista de deseos', async () => {
    const r = await ctx.page.evaluate(() => {
      state.wants = [{ id: 1, title: 'Disco', artist: 'A', image: '' }];
      renderWantsListInManager();
      return {
        tab: !!document.getElementById('tab-btn-collection'),
        view: !!document.getElementById('collection-view'),
        modal: !!document.getElementById('add-collection-modal'),
        purchasedBtns: document.querySelectorAll('.record-purchased-btn').length,
        starBtns: document.querySelectorAll('.record-star-btn').length,
        fns: ['markAsPurchased', 'isReleasePurchased', 'syncDiscogsCollection', 'renderCollectionView'].filter(n => typeof window[n] !== 'undefined')
      };
    });
    assert.deepStrictEqual(r, { tab: false, view: false, modal: false, purchasedBtns: 0, starBtns: 1, fns: [] });
  });

  test('al cargar se borra la lista de comprados que guardaban versiones anteriores', async () => {
    const keys = await ctx.page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('discogs_collection_cache_')));
    assert.deepStrictEqual(keys, []);
  });

  test('el inspector de discos se ve al abrirlo (ya no queda adentro de una ventana oculta)', async () => {
    const r = await ctx.page.evaluate(async () => {
      state.wants = [{ id: 1, title: 'Disco', artist: 'A' }];
      openQuickInspector(null, 1);
      await new Promise(res => setTimeout(res, 300));
      const m = document.getElementById('quick-inspector-modal');
      const rect = m.getBoundingClientRect();
      return { inBody: m.parentElement === document.body, w: rect.width, h: rect.height };
    });
    assert.strictEqual(r.inBody, true);
    assert.ok(r.w > 0 && r.h > 0, `el inspector abre con tamaño ${r.w}x${r.h}`);
  });
});
