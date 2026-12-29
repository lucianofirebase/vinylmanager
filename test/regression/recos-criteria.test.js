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
      window.asked = []; window.pages = [];
      const hit = (id, title, label) => ({ id, type: 'release', title, label: [label], style: ['House'], format: ['Vinyl'], year: '1999', cover_image: '', community: { want: 10, have: 5 } });
      window.fetchDirect = async (url) => {
        const u = new URL(url);
        if (u.pathname.endsWith('/wants')) return JSON.stringify({ wants, pagination: { pages: 1 } });
        if (u.pathname.includes('/collection/')) return JSON.stringify({ releases: [], pagination: { pages: 1 } });
        asked.push(['artist', 'label', 'style', 'year'].filter(k => u.searchParams.has(k)).map(k => k + '=' + u.searchParams.get(k)).join('&'));
        pages.push(Number(u.searchParams.get('page') || 1));
        return JSON.stringify({ pagination: { pages: 1 }, results: [hit(20, 'Swayzak - Nuevo', 'Pagan'), hit(21, 'Nadie - Del sello', 'Pagan'), hit(22, 'Nadie Dos - Suelto', 'Otro'), hit(23, 'Swayzak - Afuera', 'Otro Más'),
          { ...hit(24, 'Swayzak - Famoso', 'Pagan'), community: { want: 900, have: 700 } }, { ...hit(25, 'Swayzak - Muy famoso', 'Pagan'), community: { want: 20000, have: 9000 } }] });
      };
      navigateToView('results-sellers', false);
      window.press = (sel) => document.querySelector(sel).click();
      window.pick = (axis, value) => press(`[data-recos-axis="${axis}"][data-value="${value}"]`);
      window.slide = (value) => { const bar = document.querySelector('[data-recos-reach]'); bar.value = RECOS_REACH.indexOf(value); ['input', 'change'].forEach(type => bar.dispatchEvent(new Event(type, { bubbles: true }))); };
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

  test('arranca con los artistas o sellos de tu lista, y solo lo poco conocido', async () => {
    assert.deepStrictEqual(await run(() => look()), { artists: 'any', labels: 'any', says: 'Discos de los artistas o de los sellos de tu lista. Solo los que tienen o quieren hasta 200 personas.', go: 'Buscar recomendaciones', off: false, cards: [] });
    await search();
    assert.deepStrictEqual(await run(() => [asked, look().cards]), [['artist=Swayzak', 'label=Pagan'], ['20', '21', '23']]);
  });

  test('artistas y sellos nuevos: busca por tus estilos y dice por qué', async () => {
    await run(() => { pick('artists', 'new'); pick('labels', 'new'); });
    const before = await run(() => ({ ...look(), note: document.querySelector('.recos__stale')?.textContent, focus: document.activeElement.dataset.value + ' ' + document.activeElement.dataset.recosAxis }));
    assert.strictEqual(before.says, 'Artistas y sellos que no tenés, en los estilos de tu lista. Solo los que tienen o quieren hasta 200 personas.');
    assert.strictEqual(before.go, 'Buscar con este criterio');
    assert.strictEqual(before.note, 'Estos discos son de tu búsqueda anterior.');
    assert.strictEqual(before.focus, 'new labels', 'con el teclado seguís donde estabas');
    assert.deepStrictEqual(before.cards, ['20', '21', '23']);
    await search();
    const r = await run(() => ({ asked, cards: look().cards, why: document.querySelector('.reco__why').textContent, stale: !!document.querySelector('.recos__stale'), go: look().go }));
    assert.deepStrictEqual(r, { asked: ['style=House&year=1997', 'style=Dub <i>&year=1997'], cards: ['22'], why: 'Es House, como 2 discos de tu lista.', stale: false, go: 'Buscar de nuevo' });
  });

  test('el estilo sale de tu lista y se suma a la búsqueda', async () => {
    const options = await run(() => [...document.getElementById('recos-style').options].map(o => o.textContent));
    assert.deepStrictEqual(options, ['Cualquiera', 'Nuevos', 'House (2)', 'Dub <i> (1)']);
    await run(() => { pick('artists', 'mine'); pick('labels', 'any'); style('House'); });
    assert.strictEqual(await run(() => look().says), 'Discos de los artistas de tu lista, en cualquier sello. Solo House. Solo los que tienen o quieren hasta 200 personas.');
    await search();
    assert.deepStrictEqual(await run(() => [asked, look().cards]), [['artist=Swayzak&style=House'], ['20', '23']]);
  });

  test('cuánta gente lo tiene o lo quiere: una barra que arranca en 200 y, pasando los 2.000, es cualquiera', async () => {
    const bar = () => run(() => { const el = document.querySelector('[data-recos-reach]'); return [document.querySelector('.recos-reach__now').textContent, el.getAttribute('aria-valuetext'), recosCriteria().reach, document.activeElement === el]; });
    await run(() => { pick('artists', 'mine'); pick('labels', 'any'); style(''); });
    assert.deepStrictEqual(await bar(), ['Hasta 200', 'Hasta 200', 200, false]);
    assert.strictEqual(await run(() => document.querySelector('[data-recos-reach]').getAttribute('aria-label')), 'Cuánta gente lo tiene o lo quiere');
    // Con el teclado, de punta a punta; el foco sigue en la barra aunque la pestaña se redibuje.
    await page.focus('[data-recos-reach]');
    await page.keyboard.press('End');
    assert.deepStrictEqual(await bar(), ['Cualquiera', 'Cualquiera', 0, true]);
    await page.keyboard.press('ArrowLeft');
    assert.deepStrictEqual(await bar(), ['Hasta 2.000', 'Hasta 2.000', 2000, true]);
    await page.keyboard.press('Home');
    assert.deepStrictEqual(await bar(), ['Hasta 50', 'Hasta 50', 50, true]);
    // Mientras se arrastra se ve el número; se elige al soltar.
    const { x, y, width, height } = await page.locator('[data-recos-reach]').boundingBox();
    await page.mouse.move(x + 9, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + width - 2, y + height / 2, { steps: 4 });
    assert.deepStrictEqual((await bar()).slice(0, 3), ['Cualquiera', 'Cualquiera', 50]);
    await page.mouse.up();
    assert.deepStrictEqual((await bar()).slice(0, 3), ['Cualquiera', 'Cualquiera', 0]);
    await run(() => slide(1000));
    assert.match(await run(() => look().says), /Solo los que tienen o quieren hasta 1\.000 personas\.$/);
    await search();
    assert.deepStrictEqual(await run(() => look().cards), ['20', '23', '24']);
    await run(() => slide(0));
    assert.strictEqual(await run(() => look().says), 'Discos de los artistas de tu lista, en cualquier sello.');
    assert.strictEqual(await run(() => look().go), 'Buscar con este criterio');
    await search();
    assert.strictEqual((await run(() => look().cards)).includes('25'), true);
    await run(() => slide(200));
  });

  test('lo que se buscó antes de que hubiera límite queda como de una búsqueda anterior', async () => {
    const go = await run(() => {
      const kept = recos.data;
      recos.data = { ...kept, criteria: { artists: 'mine', labels: 'any', style: '' } }; renderRecos();
      const out = look().go;
      recos.data = kept; renderRecos();
      return out;
    });
    assert.strictEqual(go, 'Buscar con este criterio');
  });

  test('si una búsqueda se corta por la mitad, muestra lo que llegó a leer y avisa', async () => {
    await run(() => {
      window.realSearch = DiscogsLibrary.search;
      DiscogsLibrary.search = async (...args) => { const items = await realSearch(...args); throw Object.assign(new Error('HTTP Error 500'), { items }); };
      pick('artists', 'any');
      const broken = DiscogsLibrary.search;
      DiscogsLibrary.search = (query, reach) => (query.kind === 'artist' ? broken(query, reach) : Promise.resolve([]));
    });
    await search();
    const r = await run(() => { DiscogsLibrary.search = realSearch; pick('artists', 'mine'); return { cards: look().cards, note: document.querySelector('.recos__note').textContent }; });
    assert.deepStrictEqual(r.cards, ['20', '21', '23']);
    assert.match(r.note, /Una búsqueda falló/);
  });

  test('todo nuevo no tiene de dónde partir: lo dice y no busca', async () => {
    await run(() => { pick('artists', 'new'); pick('labels', 'new'); style('*new'); });
    const r = await run(() => look());
    assert.deepStrictEqual([r.off, r.says], [true, 'Con todo nuevo no hay de dónde partir: elegí artistas, sellos o un estilo de tu lista.']);
  });

  test('se acuerda de lo elegido y se traduce', async () => {
    await run(() => { style(''); });
    const saved = await run(() => JSON.parse(localStorage.vsm_recos_criteria));
    assert.deepStrictEqual(saved, { artists: 'new', labels: 'new', style: '', reach: 200 });
    const en = await run(() => { I18n.setLanguage('en'); const out = look().says; I18n.setLanguage('es'); return out; });
    assert.strictEqual(en, "Artists and labels you don't have, in the styles on your list. Only records that up to 200 people have or want.");
    assert.deepStrictEqual(ctx.errors, []);
  });
});
