/**
 * Pestaña "Para vos": busca a partir de la lista, agrega a la lista de Discogs, deshace y descarta. La red está simulada.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('pestaña de recomendaciones', () => {
  let ctx, page;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    page = ctx.page;
    await page.evaluate(() => {
      window.saveCompletedScanResults = () => {};
      const info = (id, artist, title, label) => ({ id, basic_information: { id, title, artists: [{ name: artist }], labels: [{ name: label, catno: 'C1' }], styles: ['House'], formats: [{ name: 'Vinyl' }] } });
      const wants = [info(1, 'Swayzak', 'Uno', 'Pagan'), info(2, 'Swayzak', 'Dos', 'Pagan')];
      state.wants = wants.map(WantlistSync.fromApiItem);
      state.allListings = [{ releaseId: 1, sellerName: 'x', shipsFrom: 'Germany', currency: 'USD', priceVal: 10, shippingVal: 5, mediaCondition: 'NM', sleeveCondition: 'NM', rating: 100, ratingCount: 10, thresholds: {}, listingId: '9' }];
      groupListingsBySeller(); navigateToView('results-sellers', false); renderResults();
      window.sent = []; window.fail = null; window.connected = true;
      DiscogsOAuth.isConnected = () => connected;
      DiscogsOAuth.getUsername = () => 'yo';
      const hit = (id, title) => ({ id, type: 'release', title, label: ['Pagan'], style: ['House'], format: ['Vinyl'], year: '1999', cover_image: '', community: { want: 10, have: 5 } });
      window.fetchDirect = async (url) => {
        const u = new URL(url);
        if (u.pathname.endsWith('/wants')) return JSON.stringify({ wants, pagination: { pages: 1 } });
        if (u.pathname.includes('/collection/')) { if (fail === 'collection') throw new Error('403'); return JSON.stringify({ releases: [info(7, 'Swayzak', 'Tengo', 'Pagan')], pagination: { pages: 1 } }); }
        return JSON.stringify({ results: [hit(1, 'Swayzak - Uno'), hit(7, 'Swayzak - Tengo'), hit(20, 'Swayzak - Nuevo <b>'), hit(21, 'Swayzak - Otro')] });
      };
      DiscogsOAuth.sendApi = async (method, url) => {
        if (fail === 'down') throw new Error('Failed to fetch');
        if (fail === 'old') throw Object.assign(new Error('x'), { code: 'unsupported' });
        sent.push(method + ' ' + new URL(url).pathname);
        return new Response(method === 'PUT' ? JSON.stringify(info(20, 'Swayzak', 'Nuevo <b>', 'Pagan')) : null, { status: method === 'PUT' ? 201 : 204 });
      };
      window.opened = []; window.open = (u) => { opened.push(u); };
      window.cards = () => [...document.querySelectorAll('.reco')].map(c => c.dataset.reco);
      window.toast = () => document.querySelector('.toast-item:last-child')?.textContent.replace(/\s+/g, ' ').trim() || '';
      window.press = (sel) => document.querySelector(sel).click();
    });
  });
  after(async () => { if (ctx) await ctx.close(); });
  const until = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 5000 });

  test('la pestaña muestra solo su pantalla; sin cuenta pide conectarla', async () => {
    const r = await page.evaluate(() => {
      connected = false;
      press('#tab-btn-recos');
      const shown = ['results-view-wrapper', 'stats-view', 'local-view', 'recos-view'].filter(id => getComputedStyle(document.getElementById(id)).display !== 'none');
      const out = { shown, active: [...document.querySelectorAll('#tab-navigation .active')].map(b => b.id), go: !!document.querySelector('[data-recos-go]'), filters: getComputedStyle(document.getElementById('filter-toolbar')).display };
      connected = true; renderRecos();
      return out;
    });
    assert.deepStrictEqual(r, { shown: ['recos-view'], active: ['tab-btn-recos'], go: false, filters: 'none' });
  });

  test('busca y muestra lo que no está en la lista ni en la colección, con el motivo', async () => {
    await page.evaluate(() => press('[data-recos-go]'));
    await until(() => cards().length > 0);
    const r = await page.evaluate(() => ({ cards: cards(), why: document.querySelector('.reco__why').textContent, escaped: !document.querySelector('.reco__title b'), saved: JSON.parse(localStorage.vsm_recos).items.length }));
    assert.deepStrictEqual(r.cards.sort(), ['20', '21']);
    assert.strictEqual(r.why, 'Tenés 2 discos de Swayzak en tu lista. Tenés 2 discos del sello Pagan.');
    assert.ok(r.escaped);
    assert.strictEqual(r.saved, 2);
  });

  test('el detalle muestra sus datos', async () => {
    const r = await page.evaluate(() => { press('[data-inspect-release="20"]'); const out = document.getElementById('inspector-release-title').textContent + ' / ' + document.getElementById('inspector-release-artist').textContent; closeAllModals(); return out; });
    assert.strictEqual(r, 'Nuevo <b> / Swayzak');
  });

  test('agregar lo manda a Discogs y a la lista; Deshacer lo saca', async () => {
    await page.evaluate(() => press('[data-reco-add="20"]'));
    await until(() => document.querySelector('[data-reco-add="20"].is-added'));
    assert.deepStrictEqual(await page.evaluate(() => ({ sent, wants: state.wants.map(w => w.id), cards: cards().length })), { sent: ['PUT /users/yo/wants/20'], wants: [1, 2, 20], cards: 2 });
    await page.evaluate(() => press('.toast-item:last-child .toast-item__action'));
    await until(() => document.querySelector('[data-reco-add="20"]:not(:disabled)'));
    assert.deepStrictEqual(await page.evaluate(() => ({ sent, wants: state.wants.map(w => w.id) })), { sent: ['PUT /users/yo/wants/20', 'DELETE /users/yo/wants/20'], wants: [1, 2] });
  });

  test('si el servidor todavía no firma cambios, abre el disco en Discogs y no lo da por agregado', async () => {
    await page.evaluate(() => { fail = 'old'; press('[data-reco-add="20"]'); });
    await until(() => opened.length);
    await until(() => document.querySelector('[data-reco-add="20"]:not(:disabled)'));
    assert.deepStrictEqual(await page.evaluate(() => ({ opened, wants: state.wants.length })), { opened: ['https://www.discogs.com/release/20'], wants: 2 });
  });

  test('si falla por cualquier otro motivo, también abre Discogs y lo dice; no lo da por agregado', async () => {
    await page.evaluate(() => { opened.length = 0; fail = 'down'; press('[data-reco-add="20"]'); });
    await until(() => opened.length && document.querySelector('[data-reco-add="20"]:not(:disabled)'));
    const r = await page.evaluate(() => ({ opened: [...opened], wants: state.wants.length, waiting: [...recos.waiting.keys()], toast: document.querySelector('.toast-item:last-child').textContent }));
    assert.deepStrictEqual([r.opened, r.wants, r.waiting], [['https://www.discogs.com/release/20'], 2, ['20']]);
    assert.match(r.toast, /No pudimos agregarlo desde acá: te abrimos la página del disco en Discogs\. Si lo agregás ahí, queda marcado al volver\./);
  });

  test('si la sesión venció, no manda a Discogs: hay que conectar de nuevo', async () => {
    const r = await page.evaluate(async () => {
      const waiting = [...recos.waiting];
      recos.waiting.clear(); opened.length = 0;
      const { sendApi, isConnected } = DiscogsOAuth;
      let alive = true;
      DiscogsOAuth.isConnected = () => alive;
      DiscogsOAuth.sendApi = async () => { alive = false; throw new Error('Sesión vencida'); };
      await addReco('20');
      const out = [opened.length, recos.waiting.size, document.getElementById('recos-view').textContent.includes(t('recos.connect'))];
      Object.assign(DiscogsOAuth, { sendApi, isConnected });
      waiting.forEach(([id, at]) => recos.waiting.set(id, at)); // lo que esperaban los tests siguientes
      renderRecos();
      return out;
    });
    assert.deepStrictEqual(r, [0, 0, true]);
  });

  // Discogs con un disco más en la lista, primero el último agregado. asked: cuántas veces se le preguntó por la lista.
  const discogsList = (ids) => page.evaluate((ids) => {
    window.realFetch = window.realFetch || fetchDirect;
    window.asked = 0;
    window.fetchDirect = async (url) => {
      const u = new URL(url);
      if (!u.pathname.endsWith('/wants')) return realFetch(url);
      asked++;
      return JSON.stringify({ wants: ids.map((id, i) => ({ id, date_added: `2026-12-${28 - i}T10:00:00-08:00`, basic_information: { id, title: 'Disco ' + id, artists: [{ name: 'A' }] } })), pagination: { pages: 9 } });
    };
  }, ids);
  const back = () => page.evaluate(() => { window.dispatchEvent(new Event('focus')); });
  const mark = () => page.evaluate(() => document.querySelector('[data-reco-add="20"]').className);

  test('lo que agregás en la página de Discogs queda marcado al volver', async () => {
    await discogsList([2, 1]);
    await back(); // todavía no lo agregaste
    await until(() => asked === 1 && !recos.checking);
    assert.strictEqual(await mark(), 'reco__add');
    await discogsList([20, 2, 1]);
    await back();
    await until(() => document.querySelector('[data-reco-add="20"].is-added'));
    assert.deepStrictEqual(await page.evaluate(() => ({ asked, wants: state.wants.map(w => w.id), saved: recosRead('vsm_recos_added', {}).ids.includes('20') })), { asked: 1, wants: [1, 2, 20], saved: true });
    await back(); // ya no espera nada: no pregunta de nuevo
    assert.strictEqual(await page.evaluate(() => asked), 1);
  });

  test('al entrar a la pestaña también se marca lo que agregaste antes en Discogs', async () => {
    await page.evaluate(() => { saveRecosAdded(new Set(['1', '2'])); state.wants = state.wants.filter(w => w.id !== 20); renderRecos(); });
    assert.strictEqual(await mark(), 'reco__add');
    await page.evaluate(() => { recos.checkedAt = 0; switchTab('stats'); switchTab('recos'); });
    await until(() => document.querySelector('[data-reco-add="20"].is-added'));
    await page.evaluate(() => { window.fetchDirect = realFetch; saveRecosAdded(new Set(['1', '2'])); state.wants = state.wants.filter(w => w.id !== 20); renderRecos(); });
    assert.deepStrictEqual(ctx.errors, []);
  });

  const unmark = () => page.evaluate(() => { saveRecosAdded(new Set(['1', '2'])); state.wants = state.wants.filter(w => w.id !== 20); recos.waiting.clear(); renderRecos(); });

  test('si lo agregás directo en Discogs, sin el botón de la app, también se marca al volver', async () => {
    await discogsList([20, 2, 1]);
    await unmark();
    await page.evaluate(() => { recos.checkedAt = Date.now(); });
    await back(); // recién se miró
    assert.strictEqual(await page.evaluate(() => asked), 0);
    await page.evaluate(() => { recos.checkedAt = Date.now() - 11000; });
    await back();
    await until(() => document.querySelector('[data-reco-add="20"].is-added'));
    await unmark();
  });

  test('si Discogs tarda en mostrarlo, vuelve a mirar sola hasta encontrarlo', async () => {
    await discogsList([2, 1]);
    await page.evaluate(() => { window.recheck = RECOS_RECHECK.splice(0, 9, 30, 30, 30); recos.waiting.set('20', Date.now()); });
    // Recién aparece la tercera vez que se le pregunta.
    await page.evaluate(() => {
      const early = fetchDirect;
      window.fetchDirect = async (url) => { const text = await early(url); return asked < 3 || !new URL(url).pathname.endsWith('/wants') ? text : text.replace('"wants":[', '"wants":[{"id":20,"date_added":"2026-12-29T10:00:00-08:00","basic_information":{"id":20,"title":"Disco 20","artists":[{"name":"A"}]}},'); };
    });
    await back();
    await until(() => document.querySelector('[data-reco-add="20"].is-added'));
    assert.strictEqual(await page.evaluate(() => asked), 3);
    await unmark();
    // Si no lo agregaste, deja de mirar.
    await discogsList([2, 1]);
    await page.evaluate(() => { recos.waiting.set('20', Date.now()); });
    await back();
    await until(() => asked === 4);
    await page.waitForTimeout(150);
    assert.strictEqual(await page.evaluate(() => { RECOS_RECHECK.length = 0; recos.waiting.clear(); return asked; }), 4);
  });

  test('al volver pregunta solo mientras espera ese disco: no si lo descartaste, si pasó un rato o si la lista se está bajando', async () => {
    await discogsList([2, 1]);
    const asksOnBack = async (setUp = '') => {
      const n = await page.evaluate((setUp) => {
        const now = Date.now;
        if (setUp === 'later') Date.now = () => now() + 11 * 60000;
        state.wantsLoading = setUp === 'loading' ? 'yo' : null;
        recos.checkedAt = Date.now();
        asked = 0;
        window.dispatchEvent(new Event('focus'));
        Date.now = now;
        state.wantsLoading = null;
        return asked;
      }, setUp);
      await until(() => !recos.checking);
      return n;
    };
    await page.evaluate(() => { opened.length = 0; fail = 'old'; press('[data-reco-add="20"]'); });
    await until(() => opened.length && document.querySelector('[data-reco-add="20"]:not(:disabled)'));
    assert.strictEqual(await asksOnBack(), 1);
    assert.strictEqual(await asksOnBack(), 1, 'todavía no lo agregaste: sigue esperando');
    assert.strictEqual(await asksOnBack('loading'), 0, 'la lista se está bajando');
    assert.strictEqual(await asksOnBack('later'), 0, 'pasó un rato');
    await page.evaluate(() => press('[data-reco-no="20"]'));
    assert.strictEqual(await asksOnBack(), 0, 'lo descartaste');
    await page.evaluate(() => { press('.toast-item:last-child .toast-item__action'); window.fetchDirect = realFetch; recos.checkedAt = Date.now(); });
    await until(() => document.querySelector('[data-reco-add="20"]'));
    await page.evaluate(() => { RECOS_RECHECK.push(...recheck); });
    assert.deepStrictEqual(ctx.errors, []);
  });

  test('"No me interesa" lo saca, también en la próxima búsqueda; sin colección avisa', async () => {
    await page.evaluate(() => { fail = 'collection'; press('[data-reco-no="21"]'); press('[data-recos-go]'); });
    await until(() => !recos.busy && cards().includes('7'));
    const r = await page.evaluate(() => ({ cards: cards().sort(), note: document.querySelector('.recos__note').textContent }));
    assert.deepStrictEqual(r.cards, ['20', '7']);
    assert.match(r.note, /No pudimos leer tu colección/);
    assert.deepStrictEqual(ctx.errors, []);
  });

  test('el botón se va llenando con lo que ya buscó, aunque la pantalla se redibuje', async () => {
    const button = () => page.evaluate(() => {
      const go = document.querySelector('[data-recos-go]'), css = getComputedStyle(go);
      go.getAnimations().forEach(a => a.finish());
      return { text: go.textContent, filled: css.backgroundSize.split(',')[0].split(' ')[0], opacity: css.opacity };
    });
    await page.evaluate(() => {
      fail = null;
      window.realFetch = fetchDirect; window.gates = [];
      window.fetchDirect = async (url) => { if (url.includes('/database/search')) await new Promise(go => gates.push(go)); return realFetch(url); };
      press('[data-recos-go]');
    });
    await until(() => gates.length === 1);
    assert.deepStrictEqual(await button(), { text: 'Buscando discos: 1 de 2', filled: '0%', opacity: '1' });
    await page.evaluate(() => gates[0]());
    await until(() => gates.length === 2);
    assert.deepStrictEqual(await button(), { text: 'Buscando discos: 2 de 2', filled: '50%', opacity: '1' });
    await page.evaluate(() => renderRecos());
    assert.strictEqual((await button()).filled, '50%');
    await page.evaluate(() => { window.fetchDirect = realFetch; gates[1](); });
    await until(() => !recos.busy);
    assert.strictEqual((await button()).text, 'Buscar de nuevo');
    assert.strictEqual(await page.evaluate(() => document.querySelector('[data-recos-go]').matches('.is-busy')), false);
    assert.deepStrictEqual(ctx.errors, []);
  });

  test('si todavía no se guardó qué está en tu lista, se marca según la lista cargada', async () => {
    const seen = await page.evaluate(() => {
      const wants = state.wants;
      recos.added = null; localStorage.removeItem('vsm_recos_added'); state.wants = [...wants, { id: 20, title: 'Nuevo', artist: 'Swayzak' }]; renderRecos();
      const out = document.querySelector('[data-reco-add="20"]')?.className;
      state.wants = wants; renderRecos();
      return out;
    });
    assert.strictEqual(seen, 'reco__add is-added');
  });

  test('lo agregado queda marcado al volver a abrir la app, aunque se restaure un análisis con la lista de antes', async () => {
    await page.evaluate(() => press('[data-reco-add="20"]'));
    await until(() => document.querySelector('[data-reco-add="20"].is-added'));
    const mark = (id) => page.evaluate((id) => { const b = document.querySelector(`[data-reco-add="${id}"]`); return b && b.textContent + (b.disabled ? '' : ' (se puede tocar)'); }, id);
    await page.evaluate(() => { recos.data = null; recos.added = null; state.wants = state.wants.filter(w => w.id !== 20); renderRecos(); });
    assert.strictEqual(await mark(20), 'En tu lista');
  });

  test('la lista recién leída de Discogs manda: si ya no está, se puede agregar; si lo agregaste allá, queda marcado', async () => {
    const mark = () => page.evaluate(() => document.querySelector('[data-reco-add="20"]')?.className);
    const read = (extra) => page.evaluate(async (extra) => {
      state.username = 'yo';
      const real = fetchDirect;
      window.fetchDirect = async (url) => {
        if (!extra || !new URL(url).pathname.endsWith('/wants')) return real(url);
        const data = JSON.parse(await real(url));
        return JSON.stringify({ ...data, wants: [...data.wants, { ...data.wants[0], id: 20 }] });
      };
      try { await downloadWantlist({ fetchPage: (url) => fetchDirect(url), onPage() {}, onLoaded() {}, onFallback() {} }); } finally { window.fetchDirect = real; }
    }, extra);
    await read(false);
    assert.strictEqual(await mark(), 'reco__add');
    await read(true);
    assert.strictEqual(await mark(), 'reco__add is-added');
    assert.deepStrictEqual(ctx.errors, []);
  });

  test('lo que agregás mientras busca de nuevo también queda marcado', async () => {
    await page.evaluate(() => {
      saveRecosAdded(new Set()); renderRecos();
      window.realFetch = fetchDirect; window.gates = [];
      window.fetchDirect = async (url) => { if (url.includes('/database/search')) await new Promise(go => gates.push(go)); return realFetch(url); };
      press('[data-recos-go]');
    });
    await until(() => gates.length === 1);
    await page.evaluate(() => press('[data-reco-add="20"]'));
    await until(() => document.querySelector('[data-reco-add="20"].is-added'));
    await page.evaluate(() => { window.fetchDirect = realFetch; gates[0](); });
    await until(() => !recos.busy);
    assert.strictEqual(await page.evaluate(() => document.querySelector('[data-reco-add="20"]')?.className), 'reco__add is-added');
    assert.deepStrictEqual(ctx.errors, []);
  });

  test('lo que agregás o deshacés mientras se lee la lista no lo pisa esa lectura; una lista vacía desmarca todo', async () => {
    const readWhile = (wants, then) => page.evaluate(async ([ids, then]) => {
      const real = WantlistReader.read;
      WantlistReader.read = async () => { saveRecosAdded(new Set(then)); return ids.map(id => ({ id })); };
      try { await downloadWantlist({ onPage() {} }); } finally { WantlistReader.read = real; }
      return document.querySelector('[data-reco-add="20"]').className;
    }, [wants, then]);
    await page.evaluate(() => { saveRecosAdded(new Set()); });
    assert.strictEqual(await readWhile([1, 2], ['20']), 'reco__add is-added', 'agregado mientras leía');
    assert.strictEqual(await readWhile([1, 2, 20], []), 'reco__add', 'deshecho mientras leía');
    assert.strictEqual(await readWhile([1, 2, 20], []), 'reco__add is-added', 'sin cambios vale la lista');
    assert.strictEqual(await readWhile([], ['20']), 'reco__add', 'lista vacía');
    assert.deepStrictEqual(ctx.errors, []);
  });
});
