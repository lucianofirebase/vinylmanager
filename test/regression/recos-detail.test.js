/**
 * "Para vos": escuchar un disco en su detalle y decidir ahí mismo si va a la lista o no interesa, sin volver a la tarjeta.
 * La red está simulada.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('decidir desde el detalle de un disco recomendado', () => {
  let ctx, page;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    page = ctx.page;
    await page.evaluate(() => {
      window.saveCompletedScanResults = () => {};
      DiscogsOAuth.isConnected = () => true;
      DiscogsOAuth.getUsername = () => 'yo';
      const reco = (id, title) => ({ id, title, artist: 'Artista', year: 1999, image: '', label: 'Sello', catno: '', formats: 'Vinyl', styles: [], want: 10, have: 5, reasons: [], score: 1 });
      state.wants = [{ id: 1, title: 'Uno', artist: 'A' }];
      localStorage.vsm_recos = JSON.stringify({ user: 'yo', at: 1, criteria: recosCriteria(), items: [reco(20, 'Nuevo'), reco(21, 'Otro')], failed: 0 });
      window.sent = []; window.gate = Promise.resolve();
      DiscogsOAuth.sendApi = async (method, url) => {
        sent.push(method + ' ' + new URL(url).pathname);
        await gate;
        return new Response(method === 'PUT' ? JSON.stringify({ id: 20, basic_information: { id: 20, title: 'Nuevo', artists: [{ name: 'Artista' }] } }) : null, { status: method === 'PUT' ? 201 : 204 });
      };
      window.press = (sel) => document.querySelector(sel).click();
      window.isOpen = () => document.getElementById('quick-inspector-modal').style.display === 'flex';
      window.bar = () => (document.getElementById('inspector-reco').offsetParent ? [...document.querySelectorAll('#inspector-reco button')].map(b => b.textContent.trim() + (b.disabled ? ' (fijo)' : '')) : null);
      window.cards = () => [...document.querySelectorAll('.reco')].map(c => c.dataset.reco);
      navigateToView('results-sellers', false);
      press('#tab-btn-recos');
    });
  });
  after(async () => { if (ctx) await ctx.close(); });
  const until = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 5000 });

  test('agregar desde el detalle: queda abierto, sigue sonando y la tarjeta también se marca', async () => {
    const opened = await page.evaluate(() => {
      window.closes = 0; const close = InspectorPlayer.close; InspectorPlayer.close = () => { closes++; close(); };
      press('.reco__open[data-inspect-release="20"]');
      let go; window.gate = new Promise(r => { go = r; }); window.letGo = go;
      const before = bar(); document.querySelector('#inspector-reco [data-reco-add]').focus(); press('#inspector-reco [data-reco-add]');
      press('#inspector-reco [data-reco-no]'); press('.reco [data-reco-no="20"]'); // mientras se agrega no se puede descartar
      return { before, during: bar(), focus: document.activeElement.id, open: isOpen() };
    });
    assert.deepStrictEqual(opened, { before: ['Agregar a mi lista', 'No me interesa'], during: ['Agregando… (fijo)', 'No me interesa (fijo)'], focus: 'btn-close-inspector-modal', open: true });
    await page.evaluate(() => letGo());
    await until(() => document.querySelector('#inspector-reco .is-added'));
    assert.deepStrictEqual(await page.evaluate(() => ({ bar: bar(), sent, open: isOpen(), closes, card: document.querySelector('.reco [data-reco-add="20"]').className })),
      { bar: ['En tu lista (fijo)'], sent: ['PUT /users/yo/wants/20'], open: true, closes: 0, card: 'reco__add is-added' });
  });

  test('Deshacer lo saca y vuelve a ofrecer las dos opciones', async () => {
    await page.evaluate(() => press('.toast-item:last-child .toast-item__action'));
    await until(() => bar().length === 2);
    assert.deepStrictEqual(await page.evaluate(() => ({ bar: bar(), last: sent.pop() })), { bar: ['Agregar a mi lista', 'No me interesa'], last: 'DELETE /users/yo/wants/20' });
  });

  test('si una búsqueda nueva cambia los resultados mientras escuchás, los botones siguen', async () => {
    const r = await page.evaluate(() => {
      const all = recos.data.items; recos.data.items = all.slice(1); renderRecos();
      const out = bar(); recos.data.items = all; renderRecos();
      return out;
    });
    assert.deepStrictEqual(r, ['Agregar a mi lista', 'No me interesa']);
  });

  test('"No me interesa" cierra el detalle, corta el audio y saca la tarjeta; se puede deshacer', async () => {
    const r = await page.evaluate(() => {
      press('#inspector-reco [data-reco-no]');
      const out = { open: isOpen(), closes, cards: cards() };
      press('.toast-item:last-child .toast-item__action');
      return { ...out, back: cards() };
    });
    assert.deepStrictEqual(r, { open: false, closes: 1, cards: ['21'], back: ['20', '21'] });
  });

  test('descartar desde la tarjeta no abre ni cierra nada; en otra pestaña el detalle no lleva estos botones', async () => {
    const r = await page.evaluate(() => {
      press('.reco [data-reco-no="21"]');
      const out = { closes };
      switchTab('stats'); openQuickInspector(null, '20');
      out.bar = bar(); out.open = isOpen(); closeQuickInspector();
      switchTab('recos'); navigateToView('wantlist', false); openQuickInspector(null, '20');
      out.wantlist = bar(); closeQuickInspector();
      return out;
    });
    assert.deepStrictEqual(r, { closes: 1, bar: null, open: true, wantlist: null });
    assert.deepStrictEqual(ctx.errors, []);
  });
});
