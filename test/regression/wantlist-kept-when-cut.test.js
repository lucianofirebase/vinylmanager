/**
 * Una lista de deseos leída a medias no reemplaza a la que había. Antes, si Discogs fallaba en el medio, la app tomaba la
 * página que no pudo leer como el final: la lista quedaba cortada, se guardaba así, y "actualizar" borraba además las
 * ofertas de los discos que faltaban. Las respuestas de Discogs están simuladas.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('lista de deseos leída a medias', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      const realTimeout = window.setTimeout;
      window.setTimeout = (fn, ms, ...args) => realTimeout(fn, Math.min(ms || 0, 5), ...args); // sin las pausas entre páginas
      window.syncCartOnce = () => {};
      window.enrichWantlistStats = () => {};
      window.toasts = []; window.alerts = [];
      window.showToast = (msg, type) => { toasts.push(type + ': ' + msg); };
      window.alert = (msg) => { alerts.push(msg); };
      const fail = (status) => { throw Object.assign(new Error('HTTP Error ' + status), { status }); };
      const item = (id) => ({ id, basic_information: { id, title: 'D' + id, artists: [{ name: 'A' }], labels: [], formats: [{ name: 'Vinyl' }] } });
      const filler = '<p>' + 'x'.repeat(600) + '</p>';
      const web = (ids, range = '') => `<html><body><strong class="pagination_total">${range}</strong><table>${ids.map(id => `<tr class="shortcut_navigable"><td class="item_description"><a href="/release/${id}-x">A - D${id}</a></td></tr>`).join('')}</table>${filler}</body></html>`;
      // api / site: { página: ids | { ids, range: '1 – 2 de 4' } | número de error | texto crudo }. pages: cuántas dice la API que hay.
      window.discogs = ({ api = {}, pages = 1, site = {} }) => {
        const answer = async (url) => {
          const page = Number(new URL(url).searchParams.get('page'));
          const isApi = url.includes('api.discogs.com');
          const a = (isApi ? api : site)[page];
          if (typeof a === 'string') return a;
          if (a && a.range) return web(a.ids, a.range);
          if (!Array.isArray(a)) return fail(a || 500);
          return isApi ? JSON.stringify({ pagination: { pages, items: pages * 2 }, wants: a.map(item) }) : web(a);
        };
        window.fetchThroughTab = answer; window.fetchDirect = answer;
      };
      window.setup = (ids = [1, 2, 3]) => {
        toasts.length = 0; alerts.length = 0;
        document.getElementById('private-wantlist-modal').style.display = 'none';
        state.username = 'tester';
        state.wants = ids.map(id => ({ id, title: 'D' + id, artist: 'A', dateAdded: 'x', media: [] }));
        state.allListings = ids.map(id => ({ releaseId: id, sellerName: 'tienda', sellerId: 7, listingId: 'v' + id, priceVal: 20, shippingVal: 10, shipsFrom: 'Germany', currency: 'EUR',
          mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 99.6, ratingCount: 120, thresholds: {} }));
        groupListingsBySeller();
        localStorage.removeItem('discogs_wants_cache_tester');
        if (ids.length) persistWantsCache();
      };
      window.now = () => ({ wants: state.wants.map(w => w.id), offers: state.allListings.map(l => l.releaseId), saved: JSON.parse(localStorage.getItem('discogs_wants_cache_tester') || '[]').map(w => w.id),
        shops: state.groupedSellers.length, privateNotice: document.getElementById('private-wantlist-modal').style.display !== 'none', free: !loadWantsBtn.disabled });
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  const load = (answers, ids) => ctx.page.evaluate(async ([answers, ids]) => { setup(ids); discogs(answers); await loadWantlist(); return { ...now(), toasts }; }, [answers, ids]);
  const refresh = (answers) => ctx.page.evaluate(async (answers) => { setup(); discogs(answers); await refreshWantlistIncremental(); return { ...now(), toasts, alerts }; }, answers);
  const KEPT = { wants: [1, 2, 3], offers: [1, 2, 3], saved: [1, 2, 3], shops: 1, privateNotice: false, free: true,
    toasts: ['warning: No pudimos leer tu lista completa en Discogs. Seguís viendo la que ya tenías.'] };

  test('si no se puede leer entera por ningún camino, queda la que había y lo dice', async () => {
    assert.deepStrictEqual(await load({ api: { 1: [1, 4] }, pages: 2 }), KEPT, 'falla la segunda página y después la web');
    assert.deepStrictEqual(await load({ api: { 1: [1, 4] }, pages: 2, site: { 1: [1, 4] } }), KEPT, 'la web también se corta en la segunda');
    assert.deepStrictEqual(await load({ api: { 1: [1, 4], 2: [], 3: [5] }, pages: 3 }), KEPT, 'una página vacía en el medio no es el final');
    assert.deepStrictEqual(await load({ api: { 1: '{"message":"error"}' } }), KEPT, 'la respuesta no trae la lista');
  });

  test('una lista completa entra, por la API o por la web, y limpia los resultados de antes', async () => {
    const DONE = { wants: [1, 4, 5], offers: [], saved: [1, 4, 5], shops: 0, privateNotice: false, free: true, toasts: ['success: Lista actualizada: 3 discos (+2 nuevos, −2 quitados).'] };
    assert.deepStrictEqual(await load({ api: { 1: [1, 4], 2: [5] }, pages: 2 }), DONE);
    assert.deepStrictEqual(await load({ site: { 1: [1, 4], 2: [5], 3: 404 } }), DONE, 'pasado el final, la web contesta 404');
    assert.deepStrictEqual(await load({ site: { 1: [1, 4], 2: [5], 3: [] } }), DONE, 'o una página sin discos');
    assert.deepStrictEqual(await load({ site: { 1: [1, 4], 2: [5], 3: [5] } }), DONE, 'o repite la última');
  });

  test('por la web, si la página dice cuántos discos hay, se sabe si está entera', async () => {
    const page = (ids, range) => ({ ids, range });
    const other = `<html><title>Discogs</title><body>${'x'.repeat(600)}</body></html>`;
    assert.deepStrictEqual(await load({ site: { 1: page([1, 4], '1 – 2 de 1.003'), 2: other } }), KEPT, 'la segunda no es la lista: no es el final');
    assert.deepStrictEqual(await load({ site: { 1: page([1, 4], '1 – 2 of 3'), 2: 404 } }), KEPT);
    const r = await load({ site: { 1: page([1, 4], '1 – 2 of 3'), 2: page([5], '3 – 3 of 3') } });
    assert.deepStrictEqual({ wants: r.wants, toasts: r.toasts.length }, { wants: [1, 4, 5], toasts: 1 }, 'completa: no pide otra página');
  });

  test('un disco que se llama como el aviso de "no existe" no corta la lectura', async () => {
    const odd = `<html><body><table><tr class="shortcut_navigable"><td class="item_description"><a href="/release/9-x">A - Page Not Found</a></td></tr></table></body></html>`;
    assert.deepStrictEqual((await load({ site: { 1: odd, 2: 404 } })).wants, [9]);
  });

  test('si se desconecta la cuenta mientras descarga, esa lista no vuelve ni avisa nada', async () => {
    const r = await ctx.page.evaluate(async () => {
      setup(); discogs({ api: { 1: [1, 4], 2: [5] }, pages: 2 });
      const answer = window.fetchThroughTab;
      window.fetchThroughTab = async (url) => { const text = await answer(url); if (url.includes('page=2')) disconnectUserSession(false); return text; };
      await loadWantlist();
      const gone = { ...now(), toasts: [...toasts], view: window.currentAppView, loading: state.wantsLoading };
      // Con otra cuenta conectada antes de que termine: vale la lista de la nueva.
      setup();
      let go; const wait = new Promise(res => { go = res; });
      window.fetchThroughTab = async (url) => { if (url.includes('/tester/')) await wait; return answer(url); };
      const old = loadWantlist();
      disconnectUserSession(false); state.username = 'otra';
      await loadWantlist();
      go(); await old;
      return { gone, other: { wants: now().wants, toasts, loading: state.wantsLoading } };
    });
    assert.deepStrictEqual({ wants: r.gone.wants, toasts: r.gone.toasts, view: r.gone.view, loading: r.gone.loading }, { wants: [], toasts: [], view: 'wizard-1', loading: null });
    assert.deepStrictEqual(r.other, { wants: [1, 4, 5], toasts: ['success: Lista cargada: 3 discos.'], loading: null });
  });

  test('sin una lista anterior, avisa que no se pudo leer; no dice que es privada', async () => {
    const r = await load({}, []);
    assert.deepStrictEqual(r, { wants: [], offers: [], saved: [], shops: 0, privateNotice: false, free: true,
      toasts: ['error: No pudimos leer tu lista completa en Discogs. Probá de nuevo en un rato.'] });
  });

  test('si de verdad es privada lo dice, y conserva la que había', async () => {
    const r = await load({ site: { 1: `<html><body>This wantlist is private.${'x'.repeat(600)}</body></html>` } });
    assert.deepStrictEqual({ wants: r.wants, offers: r.offers, saved: r.saved, privateNotice: r.privateNotice, toasts: r.toasts }, { wants: [1, 2, 3], offers: [1, 2, 3], saved: [1, 2, 3], privateNotice: true, toasts: [] });
  });

  test('mientras se descarga sigue la lista de antes, y no se puede analizar ni volver a leer discos', async () => {
    const r = await ctx.page.evaluate(async () => {
      setup(); discogs({ api: { 1: [1, 4] }, pages: 1 });
      const answer = window.fetchThroughTab;
      let go; const wait = new Promise(res => { go = res; });
      window.fetchThroughTab = async (url) => { await wait; return answer(url); };
      const loading = loadWantlist();
      const during = now().wants;
      await startMarketplaceScan(0);
      await runRescanFromButton(document.createElement('button'), state.wants, () => 'listo');
      const btn = document.createElement('button'); btn.dataset.cartReleases = '1'; btn.dataset.seller = 'tienda';
      await addSellerToCart(btn);
      const said = [...toasts], scanning = state.isScanning;
      go(); await loading;
      return { during, scanning, said, after: now().wants, loading: state.wantsLoading };
    });
    const wait = 'info: Estamos descargando tu lista de deseos. Esperá a que termine.';
    assert.deepStrictEqual(r, { during: [1, 2, 3], scanning: false, said: [wait, wait, wait], after: [1, 4], loading: null });
  });

  test('mientras se releen discos no se descarga la lista: reemplazaría las ofertas en el medio', async () => {
    const r = await ctx.page.evaluate(async () => {
      setup(); discogs({ api: { 1: [1, 4] } });
      state.isScanning = true; await loadWantlist(); state.isScanning = false;
      return { ...now(), toasts };
    });
    assert.deepStrictEqual({ wants: r.wants, offers: r.offers, toasts: r.toasts.length }, { wants: [1, 2, 3], offers: [1, 2, 3], toasts: 1 });
  });

  test('actualizar la lista: si se corta no borra discos ni ofertas; completa, sí', async () => {
    const kept = { ...KEPT, alerts: [] };
    assert.deepStrictEqual(await refresh({ api: { 1: [1] }, pages: 2 }), kept);
    assert.deepStrictEqual(await refresh({ site: { 1: [1], 2: 500 } }), kept);
    assert.deepStrictEqual(await refresh({ site: { 1: [1], 2: '' } }), kept, 'una respuesta vacía tampoco es el final');
    const r = await refresh({ site: { 1: [1], 2: [2], 3: 404 } });
    assert.deepStrictEqual({ wants: r.wants, offers: r.offers, alerts: r.alerts }, { wants: [1, 2], offers: [1, 2], alerts: [] });
    assert.deepStrictEqual(ctx.errors, []);
  });
});
