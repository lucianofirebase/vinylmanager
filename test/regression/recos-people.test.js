/**
 * "Para vos", gente con tu gusto: lee la página abierta de quiénes tienen un disco, mira sus colecciones y muestra lo que
 * se repite entre quienes comparten discos con vos. Discogs está simulado; la página tiene la forma de la real.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('recomendaciones de gente con tu gusto', () => {
  let ctx, page;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    page = ctx.page;
    await page.evaluate(() => {
      window.saveCompletedScanResults = () => {};
      const info = (id, artist, title, format = 'Vinyl') => ({ id, basic_information: { id, title, master_id: 0, year: 1999, artists: [{ name: artist }], labels: [{ name: 'Sello ' + id, catno: 'C1' }], styles: ['House'], formats: [{ name: format }] } });
      const mine = [1, 2, 3, 4].map(n => info(n, 'Mío ' + n, 'Disco ' + n));
      const raro = info(20, 'Raro', 'Uno <b>'), famoso = info(21, 'Famoso', 'Dos'), callado = info(22, 'Callado', 'Tres'), partida = info(30, 'Partida', 'Cero');
      window.collections = { yo: [mine[3]], zz_ana: [...mine, raro, famoso, callado, partida], zz_beto: [...mine.slice(0, 3), raro, famoso, callado, partida], zz_caro: [mine[0], raro, famoso], zz_dani: null };
      const people = { 20: { want: 141, have: 124 }, 21: { want: 20000, have: 9000 }, 22: {} };
      state.wants = mine.slice(0, 3).map(WantlistSync.fromApiItem);
      DiscogsOAuth.isConnected = () => true;
      DiscogsOAuth.getUsername = () => 'yo';
      window.asked = [];
      window.fetchDirect = async (url) => {
        const u = new URL(url), name = decodeURIComponent(u.pathname.split('/')[2] || '');
        asked.push(u.pathname + u.search);
        if (u.pathname.endsWith('/wants')) return JSON.stringify({ wants: mine.slice(0, 3), pagination: { pages: 1 } });
        if (u.pathname.startsWith('/releases/')) return JSON.stringify({ community: people[name] });
        if (!collections[name]) throw new Error('HTTP Error 403');
        return JSON.stringify({ releases: collections[name], pagination: { pages: 1 } });
      };
      const user = (name) => `<a href="/es/user/${encodeURIComponent(name)}"><span>${name}</span></a>`;
      const group = (title, names) => `<div class="release_stats_group"><h2>${title}</h2><div class="release_stats_group_list"><ul>${names.map(n => `<li>${user(n)}</li>`).join('')}</ul></div></div>`;
      window.statsPage = (have) => `<div id="page_content"><h1>Estadísticas para <a href="/es/release/30-x">Partida - Cero</a></h1>${group('1 Valoraciones', ['zz_zoe'])}${group(have, ['zz_ana', 'Yo', 'zz_beto', 'zz_caro', 'zz_dani'])}${group('9 miembros quieren esto', ['zz_zoe'])}</div>`;
      window.html = statsPage('124 miembros tienen esto');
      window.tabs = [];
      chrome.tabs.query = async () => tabs;
      chrome.scripting.executeScript = async ({ target, func }) => {
        if (target.tabId !== 7) throw new Error('No tab');
        const doc = new DOMParser().parseFromString(html, 'text/html');
        return [{ result: new Function('document', `return (${func})()`)(doc) }];
      };
      window.press = (sel) => document.querySelector(sel).click();
      window.slide = (value) => { const bar = document.querySelector('[data-recos-reach]'); bar.value = RECOS_REACH.indexOf(value); ['input', 'change'].forEach(type => bar.dispatchEvent(new Event(type, { bubbles: true }))); };
      localStorage.vsm_recos_from = JSON.stringify({ from: 'list', reach: 1000 }); // lo guardaba solo, sin que lo eligieras
      window.text = (sel) => (document.querySelector(sel)?.textContent || '').replace(/\s+/g, ' ').trim();
      window.look = () => ({ start: text('.recos-start'), go: text('[data-recos-go]'), off: document.querySelector('[data-recos-go]').disabled });
      window.notes = () => [...document.querySelectorAll('.recos__note')].map(n => n.textContent);
      window.cards = () => [...document.querySelectorAll('.reco')].map(c => c.dataset.reco);
      navigateToView('results-sellers', false);
      press('#tab-btn-recos');
    });
  });
  after(async () => { if (ctx) await ctx.close(); });
  const until = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 5000 });
  const search = async () => { await page.evaluate(() => press('[data-recos-go]')); await until(() => !recos.busy); };

  const picks = () => page.evaluate(() => [...document.querySelectorAll('[data-recos-pick]')].map(a => `${text(`[data-recos-pick="${a.dataset.recosPick}"] .recos-pick__text`)} /${a.dataset.kind}/stats/${a.dataset.page}`));
  const type = (value) => page.evaluate((value) => { const i = document.querySelector('#recos-pick-search'); i.focus(); i.value = value; i.dispatchEvent(new Event('input', { bubbles: true })); }, value);
  const pickNote = () => page.evaluate(() => text('.recos-pick__note'));

  test('para empezar elegís un disco tuyo, de tu lista o de tu colección', async () => {
    await page.evaluate(() => press('[data-recos-from="people"]'));
    assert.strictEqual(await page.evaluate(() => document.activeElement.dataset.recosFrom), 'people');
    await until(() => document.querySelector('[data-recos-pick]'));
    assert.deepStrictEqual(await picks(), ['Disco 1 Mío 1 De tu lista /release/stats/1', 'Disco 2 Mío 2 De tu lista /release/stats/2', 'Disco 3 Mío 3 De tu lista /release/stats/3', 'Disco 4 Mío 4 De tu colección /release/stats/4']);
    assert.strictEqual(await page.evaluate(() => document.querySelector('[data-recos-go]')), null, 'todavía no hay qué buscar');
    assert.strictEqual(await pickNote(), '');
    await type('mio 4');
    assert.deepStrictEqual(await picks(), ['Disco 4 Mío 4 De tu colección /release/stats/4']);
    await page.evaluate(() => { document.querySelector('#recos-pick-search').setSelectionRange(2, 2); renderRecos(); });
    assert.deepStrictEqual(await page.evaluate(() => { const i = document.activeElement; return [i.id, i.value, i.selectionStart]; }), ['recos-pick-search', 'mio 4', 2], 'al redibujar se sigue escribiendo en el mismo lugar');
    await type('zzz');
    assert.deepStrictEqual([await picks(), await pickNote()], [[], 'Ninguno de tus discos coincide.']);
    await type('');
  });

  test('con muchos discos muestra algunos y dice cuántos faltan; si no pudo leer algo, lo dice', async () => {
    const reload = (change) => page.evaluate(async (change) => {
      const real = { ...DiscogsLibrary };
      const many = Array.from({ length: 9 }, (_, i) => ({ id: 50 + i, basic_information: { id: 50 + i, title: 'T' + i, artists: [{ name: 'A' }] } }));
      if (change === 'many') DiscogsLibrary.wants = async () => many;
      if (change === 'private') DiscogsLibrary.collection = async () => { throw new Error('HTTP Error 403'); };
      if (change === 'down') DiscogsLibrary.wants = async () => { throw new Error('HTTP Error 500'); };
      recos.own = null;
      renderRecos();
      const reading = text('.recos-pick__note');
      while (recos.own.loading) await new Promise(go => setTimeout(go, 10));
      Object.assign(DiscogsLibrary, real);
      return { reading, rows: document.querySelectorAll('[data-recos-pick]').length, note: text('.recos-pick__note') };
    }, change);
    assert.deepStrictEqual(await reload('many'), { reading: 'Leyendo tu lista y tu colección…', rows: 6, note: 'Hay 4 más: escribí para encontrarlos.' });
    assert.deepStrictEqual(await reload('private'), { reading: 'Leyendo tu lista y tu colección…', rows: 3, note: 'No pudimos leer tu colección: acá están solo los de tu lista.' });
    assert.deepStrictEqual(await reload('down'), { reading: 'Leyendo tu lista y tu colección…', rows: 0, note: 'No pudimos leer tus discos de Discogs. Probá de nuevo en un rato.' });
    await reload('');
  });

  test('no quedan a la vista los discos de otra cuenta, y si falló la colección la vuelve a leer', async () => {
    const r = await page.evaluate(async () => {
      const real = DiscogsLibrary.collection, me = DiscogsOAuth.getUsername, rows = () => document.querySelectorAll('[data-recos-pick]').length;
      const ready = async () => { while (recos.own.loading) await new Promise(go => setTimeout(go, 10)); };
      const out = [rows()];
      recos.query = 'mio'; recos.picked = { kind: 'release', id: 4, at: Date.now() };
      DiscogsOAuth.getUsername = () => 'zz_ana';
      renderRecos(); out.push(rows(), recos.query, recos.picked); await ready();
      DiscogsOAuth.getUsername = me;
      DiscogsLibrary.collection = async () => { throw new Error('HTTP Error 500'); };
      renderRecos(); await ready(); out.push(rows());
      DiscogsLibrary.collection = real;
      renderRecos(); out.push(Boolean(recos.own.loading)); // recién falló: espera
      recos.own.failedAt -= 61000;
      renderRecos(); out.push(rows()); await ready(); out.push(rows());
      return out;
    });
    assert.deepStrictEqual(r, [4, 0, '', null, 3, false, 3, 4]);
  });

  test('se leen también durante un análisis', async () => {
    const r = await page.evaluate(async () => {
      state.isScanning = true; recos.own = null; renderRecos();
      while (recos.own.loading) await new Promise(go => setTimeout(go, 10));
      state.isScanning = false;
      return document.querySelectorAll('[data-recos-pick]').length;
    });
    assert.strictEqual(r, 4);
  });

  // Discogs con una pestaña que abre la app: steps es lo que muestra cada vez que la mira (null: todavía no cargó).
  const pick = (id, steps) => page.evaluate(async ({ id, steps }) => {
    const real = { get: chrome.tabs.get, create: chrome.tabs.create, remove: chrome.tabs.remove, script: chrome.scripting.executeScript, html };
    const done = { created: [], closed: [], progress: [] }, left = [...steps];
    chrome.tabs.create = async (o) => { done.created.push(o); return { id: 77 }; };
    chrome.tabs.get = async () => { if (left[0] === 'closed') throw new Error('No tab with id: 77'); return { id: 77, active: left[0] === 'mine' }; };
    chrome.tabs.remove = async (tab) => { done.closed.push(tab); };
    chrome.scripting.executeScript = async (o) => {
      if (o.target.tabId !== 77) return window.asleep ? new Promise(() => {}) : real.script(o);
      const step = left.length > 1 ? left.shift() : left[0];
      if (step === null || step === 'mine') throw new Error('Cannot access contents of the page');
      if (step === 'hangs') return new Promise(() => {});
      html = step;
      const out = await real.script({ ...o, target: { tabId: 7 } });
      html = real.html;
      return out;
    };
    Object.assign(DiscogsOwners.WAIT, { every: 5, answer: 100, most: 300 });
    press(`[data-recos-pick="${id}"]`);
    done.focus = document.activeElement.className; done.start = text('.recos-start'); done.opening = text('[data-recos-go]');
    const began = Date.now(), paint = paintRecosProgress;
    paintRecosProgress = (...a) => { done.progress.push(a[0]); paint(...a); };
    while (recos.busy) await new Promise(go => setTimeout(go, 5));
    paintRecosProgress = paint;
    done.took = Date.now() - began;
    done.toast = document.querySelector('.toast-item:last-child')?.textContent.replace(/\s+/g, ' ').trim() || '';
    Object.assign(chrome.tabs, { get: real.get, create: real.create, remove: real.remove }); chrome.scripting.executeScript = real.script;
    return done;
  }, { id, steps });
  const forget = () => page.evaluate(() => { document.querySelectorAll('.toast-item').forEach(x => x.remove()); delete localStorage.vsm_recos_people; Object.assign(recos, { data: null, page: null, choosing: false, startedAt: 0 }); renderRecos(); });

  test('al elegir uno, la app abre esa página por detrás, la lee, la cierra y busca; no hay que ir a Discogs', async () => {
    const r = await pick(4, [null, '<h1>Un momento…</h1>', await page.evaluate(() => html)]);
    assert.deepStrictEqual(r.created, [{ url: 'https://www.discogs.com/release/stats/4', active: false }], 'una sola, sin sacarte de la app');
    assert.deepStrictEqual(r.closed, [77]);
    assert.deepStrictEqual([r.start, r.opening, r.focus], ['Mío 4 - Disco 4', 'Mirando quiénes lo tienen…', 'recos-mix'], 'el foco no se pierde');
    assert.deepStrictEqual(r.progress.slice(0, 2), ['Leyendo tu lista y tu colección…', 'Mirando colecciones: 1 de 4']);
    assert.deepStrictEqual(await page.evaluate(() => [recos.data.from, recos.data.people, text('.recos-start'), text('.recos-mix__foot [data-page]')]),
      [{ kind: 'release', id: 4, title: 'Mío 4 - Disco 4' }, 3, 'Mío 4 - Disco 4', 'Buscar de nuevo']);
    await forget();
  });

  test('si esa página ya está abierta, lee esa y no la cierra; y una vieja de otro disco no tapa lo que elegiste', async () => {
    await page.evaluate(() => { tabs = [{ id: 7, url: 'https://www.discogs.com/es/release/stats/4', title: 'Estadísticas de Mío 4 - Disco 4', lastAccessed: 5 }]; });
    const same = await pick(4, [null]);
    assert.deepStrictEqual([same.created, same.closed], [[], []]);
    assert.strictEqual(await page.evaluate(() => recos.data.from.id), 4);
    await forget();
    // Si esa pestaña está dormida o no contesta, no se queda esperándola.
    await page.evaluate(() => { asleep = true; });
    const slow = await pick(4, [await page.evaluate(() => { asleep = false; const out = html; asleep = true; return out; })]);
    assert.deepStrictEqual([slow.created.length, slow.closed], [1, [77]]);
    assert.strictEqual(await page.evaluate(() => { asleep = false; return recos.data.from.id; }), 4);
    await forget();
    const other = await pick(3, [await page.evaluate(() => html)]);
    assert.strictEqual(other.created.length, 1);
    await page.waitForTimeout(50);
    assert.strictEqual(await page.evaluate(() => text('.recos-start')), 'Mío 3 - Disco 3');
    await page.evaluate(() => { tabs = []; });
    await forget();
  });

  test('si no la puede leer, la cierra, lo dice y ofrece abrirla; al volver con la página abierta, la búsqueda empieza sola', async () => {
    const failed = /^No pudimos leer quiénes tienen ese disco\. Abrilo en Discogs, esperá a que cargue y volvé: la búsqueda empieza sola\. Abrir en Discogs$/;
    for (const steps of [[null], ['<h1>Un momento…</h1>'], ['hangs']]) {
      const r = await pick(4, steps);
      assert.match(r.toast, failed);
      assert.deepStrictEqual(r.closed, [77]);
      assert.ok(r.took < 2000);
      assert.strictEqual(await page.evaluate(() => document.querySelectorAll('[data-recos-pick]').length), 4, 'se puede elegir de nuevo');
    }
    const mine = await pick(4, ['mine']);
    assert.match(mine.toast, failed);
    assert.deepStrictEqual(mine.closed, [], 'si entraste en ella, es tuya: no se cierra');
    const gone = await pick(4, ['closed']);
    assert.match(gone.toast, failed);
    assert.ok(gone.took < 250, 'si la cerraste vos, no espera');
    const back = () => page.evaluate(() => { window.realSearch = window.realSearch || searchRecos; window.started = 0; searchRecos = async (picked) => { started++; window.startedWith = picked.title; }; window.dispatchEvent(new Event('focus')); });
    await back();
    assert.strictEqual(await page.evaluate(() => started), 0, 'no la abriste');
    const opened = await page.evaluate(() => { const real = window.open, out = []; window.open = (...a) => { out.push(a); }; press('.toast-item:last-child .toast-item__action'); window.open = real; return out; });
    assert.deepStrictEqual(opened, [['https://www.discogs.com/release/stats/4', '_blank', 'noopener']]);
    await back();
    await page.evaluate(() => { tabs = [{ id: 7, url: 'https://www.discogs.com/es/release/stats/4', title: 'www.discogs.com/es/release/stats/4', lastAccessed: Date.now() }]; }); // recién empieza a cargar
    await page.waitForTimeout(200);
    assert.strictEqual(await page.evaluate(() => started), 0);
    await page.evaluate(() => { tabs = [{ ...tabs[0], title: 'Estadísticas de Mío 4 - Disco 4' }]; });
    await until(() => started === 1);
    assert.strictEqual(await page.evaluate(() => startedWith), 'Mío 4 - Disco 4', 'el que elegiste, diga lo que diga la página');
    // Una elección de hace rato ya no vale.
    await page.evaluate(() => { recos.picked = { kind: 'release', id: 4, at: Date.now() - 11 * 60000 }; window.dispatchEvent(new Event('focus')); });
    await page.waitForTimeout(100);
    assert.strictEqual(await page.evaluate(() => started), 1);
    await page.evaluate(() => { tabs = []; START_WAIT.every = 10; recos.picked = { kind: 'release', id: 4, at: Date.now() }; window.dispatchEvent(new Event('focus')); });
    await until(() => /No encontramos abierta la página/.test(document.querySelector('.toast-item:last-child')?.textContent || ''));
    assert.strictEqual(await page.evaluate(() => { searchRecos = realSearch; return started; }), 1);
    await forget();
    assert.deepStrictEqual(ctx.errors, []);
  });

  test('si desconectás la cuenta mientras la lee, no sigue', async () => {
    await page.evaluate(() => { window.realConnected = DiscogsOAuth.isConnected; let n = 0; asked.length = 0; const wait = setInterval(() => { if (recos.busy && ++n) { DiscogsOAuth.isConnected = () => false; clearInterval(wait); } }, 1); });
    const r = await pick(4, [null, null, null, await page.evaluate(() => html)]);
    assert.deepStrictEqual(r.closed, [77]);
    assert.deepStrictEqual(await page.evaluate(() => { DiscogsOAuth.isConnected = realConnected; return asked.filter(u => /\/wants/.test(u)); }), []);
    await forget();
  });

  test('si en esa página no figura nadie más, lo dice', async () => {
    const r = await pick(4, ['<div class="release_stats_group"><h2>1 miembros tienen esto</h2><a href="/es/user/Yo">Yo</a></div>']);
    assert.match(r.toast, /^En Discogs no figura nadie más que tenga ese disco\. Probá con otro\.$/);
    assert.deepStrictEqual(r.closed, [77]);
    await forget();
  });

  test('al volver encuentra la página abierta: la última que miraste', async () => {
    await page.evaluate(() => {
      tabs = [{ id: 3, title: 'Cargando' }, { id: 4, url: '', title: '' }, { id: 5, url: 'https://www.discogs.com/es/master/stats/99', title: 'Estadísticas de Otro - Disco', lastAccessed: 1 }, { id: 6, url: 'https://www.discogs.com/es/release/30-Partida', title: 'Partida', lastAccessed: 9 },
        { id: 7, url: 'https://www.discogs.com/es/release/stats/30', title: 'Estadísticas de Partida - Cero', lastAccessed: 5 }];
      window.dispatchEvent(new Event('focus'));
    });
    await until(() => document.querySelector('[data-recos-go]'));
    assert.deepStrictEqual(await page.evaluate(() => look()), { start: 'Partida - Cero', go: 'Buscar en sus colecciones', off: false });
    assert.strictEqual(await page.evaluate(() => text('.recos-start__what')), 'Vamos a mirar qué más tiene la gente que tiene este disco.');
    assert.strictEqual((await picks()).length, 4, 'para elegir otro');
    assert.match(await page.evaluate(() => text('.recos-mix__start')), /Partida - Cero.*O elegí otro disco tuyo/);
  });

  test('busca en las colecciones y muestra lo que se repite, con el motivo; lo que pasa del límite se dice', async () => {
    assert.strictEqual(await page.evaluate(() => text('.recos-reach__now')), 'Hasta 200', 'arranca en 200');
    await page.evaluate(() => { slide(1000); asked.length = 0; });
    await search();
    const r = await page.evaluate(() => ({ cards: cards(), why: text('.reco__why'), title: text('.reco__title'), community: text('.reco__meta:nth-of-type(2)'), count: text('.recos__bar'), notes: notes(), go: look().go, asked }));
    assert.deepStrictEqual(r.cards, ['20']);
    assert.strictEqual(r.title, 'Uno <b>');
    assert.strictEqual(r.why, 'Lo tienen 2 personas con tu gusto. La más parecida a vos comparte al menos 4 discos.');
    assert.strictEqual(r.count, '1 disco, a partir de Partida - Cero');
    assert.deepStrictEqual(r.notes, ['2 de 3 personas comparten 3 discos o más con vos. Hay 1 disco más que pasa de 1.000 personas. De 1 disco no sabemos cuánta gente lo tiene: aparece con "Cualquiera". No pudimos leer una colección: puede ser privada.']);
    assert.strictEqual(r.go, 'Buscar de nuevo');
    // Con la página cerrada se sigue viendo de qué disco salieron, y el buscador no tapa los resultados.
    const closed = await page.evaluate(async () => {
      const open = recos.page, panel = () => text('.recos-mix__start');
      const out = [panel()];
      const keep = tabs, again = () => { const a = document.querySelector('.recos-mix__foot [data-page]'); return a && `${a.textContent} ${a.dataset.kind} ${a.dataset.page} ${a.dataset.title}`; };
      out.push(again());
      recos.page = null; tabs = []; renderRecos(); out.push(panel(), Boolean(document.querySelector('[data-recos-go]')), again());
      press('[data-recos-pick-other]'); out.push(document.querySelectorAll('.recos-pick [data-recos-pick]').length, document.activeElement.id);
      tabs = keep; recos.page = open; recos.choosing = false; renderRecos();
      return out;
    });
    assert.deepStrictEqual(closed, ['Disco elegido Partida - Cero Elegir otro disco', null, 'Disco elegido Partida - Cero Elegir otro disco', false, 'Buscar de nuevo release 30 Partida - Cero', 4, 'recos-pick-search']);
    assert.ok(!r.asked.some(u => /zoe/.test(u)), 'solo quienes lo tienen');
    assert.strictEqual(r.asked.filter(u => /\/users\/yo\/collection/i.test(u)).length, 1, 'no se compara con vos');
    assert.ok(r.asked.includes('/users/zz_ana/collection/folders/0/releases?sort=added&sort_order=desc&per_page=100&page=1'));
  });

  test('no guarda quiénes son', async () => {
    const saved = await page.evaluate(() => JSON.stringify(localStorage));
    assert.ok(saved.includes('vsm_recos_people'));
    assert.ok(!saved.includes('zz_'), 'ningún nombre');
  });

  test('cambiar el límite muestra el resto sin buscar de nuevo; lo que no se sabe no se da por 0', async () => {
    const before = await page.evaluate(() => asked.length);
    await page.evaluate(() => slide(0));
    const r = await page.evaluate(() => ({ cards: cards().sort(), unknown: document.querySelector('[data-reco="22"]').textContent, asked: asked.length }));
    assert.deepStrictEqual(r.cards, ['20', '21', '22']);
    assert.match(r.unknown, /No sabemos cuánta gente lo tiene/);
    assert.strictEqual(r.asked, before);
    await page.evaluate(() => slide(1000));
  });

  test('con un límite más bajo que el de la búsqueda, avisa que se puede buscar mejor', async () => {
    await page.evaluate(() => slide(200));
    assert.match(await page.evaluate(() => notes()[0]), /Buscaste con un límite más alto/);
    await page.evaluate(() => slide(1000));
    assert.doesNotMatch(await page.evaluate(() => notes()[0]), /Buscaste con un límite más alto/);
  });

  test('usa la página que está abierta al buscar, y la lee antes que tu lista', async () => {
    const r = await page.evaluate(async () => {
      const real = { fetchDirect, tabs, html }, order = [];
      tabs = [{ ...tabs[4], url: 'https://www.discogs.com/es/release/stats/31', title: 'Estadísticas de Nueva - Partida' }];
      const script = chrome.scripting.executeScript;
      chrome.scripting.executeScript = (o) => { order.push('nombres'); return script(o); };
      window.fetchDirect = (url) => { if (/\/wants/.test(url)) { order.push('lista'); html = '<h1>Otra</h1>'; } return real.fetchDirect(url); };
      press('[data-recos-go]');
      while (recos.busy) await new Promise(go => setTimeout(go, 10));
      const out = { order, from: recos.data.from };
      window.fetchDirect = real.fetchDirect; tabs = real.tabs; html = real.html; chrome.scripting.executeScript = script;
      recos.page = await DiscogsOwners.openPage();
      return out;
    });
    assert.deepStrictEqual(r, { order: ['nombres', 'lista'], from: { kind: 'release', id: 31, title: 'Nueva - Partida' } });
    await search();
  });

  test('revisa discos hasta juntar los que entran en el límite, no solo los primeros', async () => {
    const r = await page.evaluate(async () => {
      const real = fetchDirect, keep = localStorage.vsm_recos_people, most = { ana: collections.zz_ana, beto: collections.zz_beto };
      const many = Array.from({ length: 130 }, (_, i) => ({ id: 5000 + i, basic_information: { id: 5000 + i, title: 'T' + i, master_id: 0, artists: [{ name: 'A' + i }], labels: [{ name: 'S' + i }], formats: [{ name: 'Vinyl' }] } }));
      collections.zz_ana = [...most.ana.slice(0, 4), ...many]; collections.zz_beto = [...most.beto.slice(0, 3), ...many];
      let checks = 0;
      // Los primeros 50 son conocidos; después, poco comunes.
      window.fetchDirect = async (url) => { const id = Number((url.match(/\/releases\/(\d+)/) || [])[1]); if (id < 5000 || !id) return real(url); checks++; return JSON.stringify({ community: id < 5050 ? { want: 3000, have: 9 } : { want: 9, have: 9 } }); };
      press('[data-recos-go]');
      while (recos.busy) await new Promise(go => setTimeout(go, 10));
      const out = { checks, shown: SharedTaste.within(recos.data.items, 1000).length };
      window.fetchDirect = real; Object.assign(collections, { zz_ana: most.ana, zz_beto: most.beto }); localStorage.vsm_recos_people = keep; recos.data = null; renderRecos();
      return out;
    });
    assert.deepStrictEqual(r, { checks: 90, shown: 40 });
  });

  test('otra pestaña de la app en la otra forma de buscar no la rompe; al redibujar, el foco sigue en su lugar', async () => {
    const r = await page.evaluate(() => {
      localStorage.vsm_recos_from = JSON.stringify({ from: 'list', limit: 1000 });
      document.querySelector('[data-recos-reach]').focus();
      renderRecos();
      return { cards: cards(), focus: document.activeElement.getAttribute('aria-valuetext') };
    });
    assert.deepStrictEqual(r, { cards: ['20'], focus: 'Hasta 1.000' });
  });

  test('cada forma de buscar guarda lo suyo, y lo que está en tu lista queda marcado en las dos', async () => {
    const r = await page.evaluate(() => {
      saveRecosAdded(new Set(['1', '2', '3', '20'])); press('[data-recos-from="list"]');
      const list = { cards: cards(), axis: document.querySelectorAll('[data-recos-axis]').length };
      press('[data-recos-from="people"]');
      return { list, cards: cards(), added: document.querySelector('[data-reco-add="20"]').className };
    });
    assert.deepStrictEqual(r, { list: { cards: [], axis: 6 }, cards: ['20'], added: 'reco__add is-added' });
  });

  test('en otros idiomas de Discogs también; una página que no se puede leer lo dice y deja lo que había', async () => {
    const names = await page.evaluate(async () => {
      const out = [];
      for (const have of ['124 members have this', '124 Mitglieder besitzen es', '124 membres qui ont ça', '124 membri lo posseggono', '124 membros possuem isto', '124 メンバーがこれを持っています', '124 miembros tienen esto']) { html = statsPage(have); out.push((await DiscogsOwners.names(7)).join()); }
      html = '<h1>Otra cosa</h1>';
      return out;
    });
    assert.deepStrictEqual(names, Array(7).fill('zz_ana,Yo,zz_beto,zz_caro,zz_dani'));
    await search();
    const r = await page.evaluate(() => ({ cards: cards(), toast: text('.toast-item:last-child') }));
    assert.deepStrictEqual(r.cards, ['20']);
    assert.match(r.toast, /No pudimos leer quiénes tienen el disco/);
  });

  test('si nadie comparte lo suficiente, lo dice; y se traduce', async () => {
    await page.evaluate(() => { html = statsPage('3 members have this'); collections.zz_ana = collections.zz_ana.slice(3); collections.zz_beto = collections.zz_beto.slice(2); });
    await search();
    assert.deepStrictEqual(await page.evaluate(() => ({ cards: cards(), last: notes().pop() })), { cards: [], last: 'Ninguna comparte tantos discos con vos. Probá con otro disco.' });
    const en = await page.evaluate(() => { I18n.setLanguage('en'); renderRecos(); const out = [notes()[0], look().go]; I18n.setLanguage('es'); return out; });
    assert.deepStrictEqual(en, ["0 of 3 people share 3 records or more with you. We couldn't read one collection: it may be private.", 'Search again']);
    assert.deepStrictEqual(ctx.errors, []);
  });
});
