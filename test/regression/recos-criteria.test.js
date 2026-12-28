/**
 * "Para vos": elegir qué buscar. Artistas y sellos de tu lista, nuevos o cualquiera; y el estilo. La red está simulada.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('criterio de "Para vos"', () => {
  let ctx, page;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    page = ctx.page;
    await page.evaluate(() => {
      const info = (id, artist, title, label, styles) => ({ id, basic_information: { id, title, year: 1997, artists: [{ name: artist }], labels: [{ name: label, catno: 'C1' }], styles, formats: [{ name: 'Vinyl' }] } });
      const wants = [info(1, 'Swayzak', 'Uno', 'Pagan', ['House']), info(2, 'Swayzak', 'Dos', 'Pagan', ['House', 'Dub <i>'])];
      state.wants = wants.map(WantlistSync.fromApiItem);
      DiscogsOAuth.isConnected = () => true;
      DiscogsOAuth.getUsername = () => 'yo';
      window.asked = [];
      const hit = (id, title, label) => ({ id, type: 'release', title, label: [label], style: ['House'], format: ['Vinyl'], year: '1999', cover_image: '', community: { want: 10, have: 5 } });
      window.fetchDirect = async (url) => {
        const u = new URL(url);
        if (u.pathname.endsWith('/wants')) return JSON.stringify({ wants, pagination: { pages: 1 } });
        if (u.pathname.includes('/collection/')) return JSON.stringify({ releases: [], pagination: { pages: 1 } });
        asked.push(['artist', 'label', 'style', 'year'].filter(k => u.searchParams.has(k)).map(k => k + '=' + u.searchParams.get(k)).join('&'));
        return JSON.stringify({ results: [hit(20, 'Swayzak - Nuevo', 'Pagan'), hit(21, 'Nadie - Del sello', 'Pagan'), hit(22, 'Nadie Dos - Suelto', 'Otro'), hit(23, 'Swayzak - Afuera', 'Otro Más')] });
      };
      navigateToView('results-sellers', false);
      window.press = (sel) => document.querySelector(sel).click();
      window.pick = (axis, value) => press(`[data-recos-axis="${axis}"][data-value="${value}"]`);
      window.style = (value) => { const el = document.getElementById('recos-style'); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
      window.look = () => ({
        artists: document.querySelector('[data-recos-axis="artists"][aria-pressed="true"]').dataset.value,
        labels: document.querySelector('[data-recos-axis="labels"][aria-pressed="true"]').dataset.value,
        says: document.querySelector('.recos-mix__says').textContent, go: document.querySelector('[data-recos-go]').textContent, off: document.querySelector('[data-recos-go]').disabled,
        cards: [...document.querySelectorAll('.reco')].map(c => c.dataset.reco).sort()
      });
      press('#tab-btn-recos');
    });
  });
  after(async () => { if (ctx) await ctx.close(); });
  const run = (fn) => page.evaluate(fn);
  const search = async () => { await run(() => { asked.length = 0; press('[data-recos-go]'); }); await page.waitForFunction(() => !recos.busy); };

  test('arranca como siempre: artistas o sellos de tu lista', async () => {
    assert.deepStrictEqual(await run(() => look()), { artists: 'any', labels: 'any', says: 'Discos de los artistas o de los sellos de tu lista.', go: 'Buscar recomendaciones', off: false, cards: [] });
    await search();
    assert.deepStrictEqual(await run(() => [asked, look().cards]), [['artist=Swayzak', 'label=Pagan'], ['20', '21', '23']]);
  });

  test('artistas y sellos nuevos: busca por tus estilos y dice por qué', async () => {
    await run(() => { pick('artists', 'new'); pick('labels', 'new'); });
    const before = await run(() => ({ ...look(), note: document.querySelector('.recos__stale')?.textContent, focus: document.activeElement.dataset.value + ' ' + document.activeElement.dataset.recosAxis }));
    assert.strictEqual(before.says, 'Artistas y sellos que no tenés, en los estilos de tu lista.');
    assert.strictEqual(before.go, 'Buscar con este criterio');
    assert.strictEqual(before.note, 'Estos discos son de tu búsqueda anterior.');
    assert.strictEqual(before.focus, 'new labels', 'con el teclado seguís donde estabas');
    assert.deepStrictEqual(before.cards, ['20', '21', '23']);
    await search();
    const r = await run(() => ({ asked, cards: look().cards, why: document.querySelector('.reco__why').textContent, stale: !!document.querySelector('.recos__stale'), go: look().go }));
    assert.deepStrictEqual(r, { asked: ['style=House', 'style=Dub <i>', 'style=House&year=1997', 'style=Dub <i>&year=1997'], cards: ['22'], why: 'Es House, como 2 discos de tu lista.', stale: false, go: 'Buscar de nuevo' });
  });

  test('el estilo sale de tu lista y se suma a la búsqueda', async () => {
    const options = await run(() => [...document.getElementById('recos-style').options].map(o => o.textContent));
    assert.deepStrictEqual(options, ['Cualquiera', 'Nuevos', 'House (2)', 'Dub <i> (1)']);
    await run(() => { pick('artists', 'mine'); pick('labels', 'any'); style('House'); });
    assert.strictEqual(await run(() => look().says), 'Discos de los artistas de tu lista, en cualquier sello. Solo House.');
    await search();
    assert.deepStrictEqual(await run(() => [asked, look().cards]), [['artist=Swayzak&style=House'], ['20', '23']]);
  });

  test('todo nuevo no tiene de dónde partir: lo dice y no busca', async () => {
    await run(() => { pick('artists', 'new'); pick('labels', 'new'); style('*new'); });
    const r = await run(() => look());
    assert.deepStrictEqual([r.off, r.says], [true, 'Con todo nuevo no hay de dónde partir: elegí artistas, sellos o un estilo de tu lista.']);
  });

  test('se acuerda de lo elegido y se traduce', async () => {
    await run(() => { style(''); });
    const saved = await run(() => JSON.parse(localStorage.vsm_recos_criteria));
    assert.deepStrictEqual(saved, { artists: 'new', labels: 'new', style: '' });
    const en = await run(() => { I18n.setLanguage('en'); const out = look().says; I18n.setLanguage('es'); return out; });
    assert.strictEqual(en, "Artists and labels you don't have, in the styles on your list.");
    assert.deepStrictEqual(ctx.errors, []);
  });
});
