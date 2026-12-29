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

  test('sin la página abierta explica qué hacer y no deja buscar', async () => {
    await page.evaluate(() => press('[data-recos-from="people"]'));
    assert.deepStrictEqual(await page.evaluate(() => look()), { start: 'Abrí en Discogs un disco que te guste, tocá el número de "Lo tienen" y volvé acá.', go: 'Buscar en sus colecciones', off: true });
    assert.strictEqual(await page.evaluate(() => text('.recos-start__what')), '');
    assert.strictEqual(await page.evaluate(() => document.activeElement.dataset.recosFrom), 'people');
  });

  test('al volver encuentra la página abierta: la última que miraste', async () => {
    await page.evaluate(() => {
      tabs = [{ id: 3, title: 'Cargando' }, { id: 4, url: '', title: '' }, { id: 5, url: 'https://www.discogs.com/es/master/stats/99', title: 'Estadísticas de Otro - Disco', lastAccessed: 1 }, { id: 6, url: 'https://www.discogs.com/es/release/30-Partida', title: 'Partida', lastAccessed: 9 },
        { id: 7, url: 'https://www.discogs.com/es/release/stats/30', title: 'Estadísticas de Partida - Cero', lastAccessed: 5 }];
      window.dispatchEvent(new Event('focus'));
    });
    await until(() => !look().off);
    assert.deepStrictEqual(await page.evaluate(() => look()), { start: 'Partida - Cero', go: 'Buscar en sus colecciones', off: false });
    assert.strictEqual(await page.evaluate(() => text('.recos-start__what')), 'Vamos a mirar qué más tiene la gente que tiene este disco. Para usar otro, abrí su página en Discogs y tocá el número de "Lo tienen".');
  });

  test('busca en las colecciones y muestra lo que se repite, con el motivo; lo que pasa del límite se dice', async () => {
    await search();
    const r = await page.evaluate(() => ({ cards: cards(), why: text('.reco__why'), title: text('.reco__title'), community: text('.reco__meta:nth-of-type(2)'), count: text('.recos__bar'), notes: notes(), go: look().go, asked }));
    assert.deepStrictEqual(r.cards, ['20']);
    assert.strictEqual(r.title, 'Uno <b>');
    assert.strictEqual(r.why, 'Lo tienen 2 personas con tu gusto. La más parecida a vos comparte al menos 4 discos.');
    assert.strictEqual(r.count, '1 disco, a partir de Partida - Cero');
    assert.deepStrictEqual(r.notes, ['2 de 3 personas comparten 3 discos o más con vos. Hay 1 disco más que pasa de 1.000 personas. De 1 disco no sabemos cuánta gente lo tiene: aparece con "Cualquiera". No pudimos leer una colección: puede ser privada.']);
    assert.strictEqual(r.go, 'Buscar de nuevo');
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
    await page.evaluate(() => press('[data-people-reach="0"]'));
    const r = await page.evaluate(() => ({ cards: cards().sort(), unknown: document.querySelector('[data-reco="22"]').textContent, asked: asked.length }));
    assert.deepStrictEqual(r.cards, ['20', '21', '22']);
    assert.match(r.unknown, /No sabemos cuánta gente lo tiene/);
    assert.strictEqual(r.asked, before);
    await page.evaluate(() => press('[data-people-reach="1000"]'));
  });

  test('con un límite más bajo que el de la búsqueda, avisa que se puede buscar mejor', async () => {
    await page.evaluate(() => press('[data-people-reach="200"]'));
    assert.match(await page.evaluate(() => notes()[0]), /Buscaste con un límite más alto/);
    await page.evaluate(() => press('[data-people-reach="1000"]'));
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
      localStorage.vsm_recos_from = JSON.stringify({ from: 'list', reach: 1000 });
      document.querySelector('[data-people-reach="1000"]').focus();
      renderRecos();
      return { cards: cards(), focus: document.activeElement.dataset.peopleReach };
    });
    assert.deepStrictEqual(r, { cards: ['20'], focus: '1000' });
  });

  test('cada forma de buscar guarda lo suyo, y lo que está en tu lista queda marcado en las dos', async () => {
    const r = await page.evaluate(() => {
      saveRecosAdded(new Set(['1', '2', '3', '20'])); press('[data-recos-from="list"]');
      const list = { cards: cards(), axis: document.querySelectorAll('[data-recos-axis]').length };
      press('[data-recos-from="people"]');
      return { list, cards: cards(), added: document.querySelector('[data-reco-add="20"]').className };
    });
    assert.deepStrictEqual(r, { list: { cards: [], axis: 9 }, cards: ['20'], added: 'reco__add is-added' });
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
