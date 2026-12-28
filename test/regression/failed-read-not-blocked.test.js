/**
 * Una lectura fallida no es un "no envía". Si Discogs frenaba los pedidos (429) hasta agotar los reintentos, la app
 * recibía una respuesta vacía: el disco quedaba como "no envía a tu país" con todas sus copias, la tienda como
 * "No envía", y las dos cosas se guardaban (6 y 24 horas). Ahora queda sin verificar y no se guarda.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const row = (seller, id) => `<tr class="shortcut_navigable" data-seller-id="51">
  <td class="item_description"><a href="/sell/item/${id}">Disco</a><p class="item_condition">Media: Near Mint (NM or M-) Sleeve: Very Good Plus (VG+)</p></td>
  <td class="seller_info"><ul><li><a href="/seller/${seller}/profile">${seller}</a></li><li>99.6%, 120 ratings</li><li>Ships From:Germany</li></ul></td>
  <td><span class="price" data-pricevalue="20.00">€20.00</span><span class="item_shipping">+€10.00 shipping</span></td></tr>`;
const FIRST_PAGE = `<html><body><strong class="pagination_total">1 – 250 of 260</strong><table>${row('primera', 900001)}</table></body></html>`;

describe('lectura fallida: sin verificar, y no se guarda', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      document.getElementById('buyer-country').value = 'Uruguay';
      // Las esperas entre reintentos (hasta 45 s) pasan al instante; se anotan para comprobarlas.
      const realTimeout = window.setTimeout;
      window.waits = [];
      window.setTimeout = (fn, ms, ...args) => { if (ms > 1000 && ms !== 10000) window.waits.push(ms); return realTimeout(fn, ms === 10000 ? ms : Math.min(ms || 0, 2), ...args); };
      window.limited = () => { const e = new Error('HTTP Error 429: Too Many Requests'); e.status = 429; e.isRateLimited = true; return e; };
      window.fetch = async () => { window.fetches = (window.fetches || 0) + 1; return new Response('{}', { status: 429 }); };
      // La pestaña de Discogs contesta: la página pedida, o "demasiados pedidos".
      chrome.tabs.query = (_q, cb) => cb([{ id: 9, status: 'complete' }]);
      chrome.tabs.sendMessage = (_id, m, cb) => {
        window.asked = (window.asked || []).concat(m.url);
        const html = (window.pages || {})[/[?&]page=2/.test(m.url) ? 2 : 1];
        cb(html !== undefined ? { success: true, html, status: 200 } : { success: false, error: 'HTTP Error 429: Too Many Requests', status: 429, isRateLimited: true });
      };
      window.savedReads = () => new Promise(res => chrome.storage.local.get(null, all => res(Object.keys(all || {}).filter(k => k.startsWith('release_')))));
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  const scan = (pages) => ctx.page.evaluate(async (pages) => {
    Object.assign(window, { pages, asked: [] });
    state.rateLimitTriggered = false;
    const item = { id: 77, title: 'Disco', artist: 'Banda', forSaleCount: 12 };
    const r = await scanSingleRelease(item, 0, 1, '', { forceLive: true });
    ScanPlan.applyScanResult(item, r);
    const c = classifyWantlistAvailability([item], r.listings, 'Uruguay');
    return { asked: window.asked.length, listings: r.listings.length, failed: !!r.scanFailed, partial: !!item.scanPartial, blocked: item.isBlockedByShipping, unshippable: item.unshippableCount,
      unverified: c.wantsUnverified.length, noShips: c.wantsBlockedByShipping.length, slowDown: state.rateLimitTriggered, saved: await window.savedReads() };
  }, pages);

  test('al agotar los reintentos avisa el error, sin una última espera inútil', async () => {
    const r = await ctx.page.evaluate(async () => {
      window.waits = [];
      let tries = 0, error = null;
      const value = await retryOnRateLimit(async () => { tries++; throw window.limited(); }).catch(e => { error = e.message; return 'error'; });
      return { value: String(value), error, tries, waits: window.waits.length };
    });
    assert.deepStrictEqual(r, { value: 'error', error: 'HTTP Error 429: Too Many Requests', tries: 5, waits: 4 });
  });

  test('sin pestaña de Discogs, el pedido directo no se reintenta 5 veces por cada reintento', async () => {
    const r = await ctx.page.evaluate(async () => {
      const query = chrome.tabs.query, create = chrome.tabs.create;
      chrome.tabs.query = (_q, cb) => cb([]);
      chrome.tabs.create = (_o, cb) => cb(null);
      window.fetches = 0;
      const error = await fetchThroughTab('https://www.discogs.com/sell/release/77').then(v => 'devolvió ' + v, e => e.message);
      Object.assign(chrome.tabs, { query, create });
      return { error, fetches: window.fetches };
    });
    assert.deepStrictEqual(r, { error: 'HTTP Error 429: Too Many Requests', fetches: 5 });
  });

  test('un disco que Discogs no dejó leer queda sin verificar, no como "no envía"', async () => {
    assert.deepStrictEqual(await scan({}), { asked: 5, listings: 0, failed: true, partial: false, blocked: false, unshippable: 0, unverified: 1, noShips: 0, slowDown: true, saved: [] });
  });

  test('una respuesta vacía también es una lectura fallida', async () => {
    const r = await scan({ 1: '' });
    assert.deepStrictEqual({ failed: r.failed, blocked: r.blocked, unverified: r.unverified, saved: r.saved }, { failed: true, blocked: false, unverified: 1, saved: [] });
  });

  test('si falla la segunda página se muestra lo leído, pero no se guarda como si estuviera completo', async () => {
    const r = await scan({ 1: FIRST_PAGE });
    assert.deepStrictEqual({ listings: r.listings, failed: r.failed, partial: r.partial, saved: r.saved }, { listings: 1, failed: false, partial: true, saved: [] });
  });

  test('una lectura correcta sí se guarda', async () => {
    const r = await scan({ 1: FIRST_PAGE, 2: FIRST_PAGE.replace(/primera/g, 'segunda').replace('900001', '900002') });
    assert.deepStrictEqual({ listings: r.listings, partial: r.partial, saved: r.saved }, { listings: 2, partial: false, saved: ['release_77_uruguay'] });
  });

  test('la lista de deseos no vuelve a gastar los reintentos por otro camino: pasa directo a leer la web', async () => {
    const r = await ctx.page.evaluate(async () => {
      Object.assign(window, { pages: {}, asked: [], fetches: 0 });
      state.username = 'alguien';
      await loadWantlist();
      return { direct: window.fetches, api: window.asked.filter(u => u.includes('api.discogs.com')).length, web: window.asked.some(u => u.includes('www.discogs.com')) };
    });
    assert.deepStrictEqual(r, { direct: 0, api: 5, web: true });
  });

  const policy = (id, answer) => ctx.page.evaluate(async ([id, answer]) => {
    window.fetches = 0;
    if (answer !== null) { const fetchDirect = window.fetchDirect; window.fetchDirect = async () => { window.fetches++; return answer; }; window.restoreFetch = () => { window.fetchDirect = fetchDirect; }; }
    const p = await discogsShippingService.getSellerShippingPolicy(id, 'Uruguay');
    const first = window.fetches;
    await discogsShippingService.getSellerShippingPolicy(id, 'Uruguay');
    if (window.restoreFetch) { window.restoreFetch(); window.restoreFetch = null; }
    const box = document.createElement('div');
    box.innerHTML = buildShippingPolicyBadgeHtml(p, 'Uruguay');
    const chip = box.querySelector('[data-ship-state]');
    return { status: p.status, asksAgain: window.fetches > first, state: chip.dataset.shipState, text: chip.textContent.replace(/\s+/g, ' ').trim(), tip: chip.dataset.tooltip };
  }, [id, answer]);

  test('una tienda que no se pudo consultar no dice "No envía", y se vuelve a preguntar', async () => {
    for (const [id, answer] of [[501, null], [502, '{}'], [503, '{"message":"error"}']]) {
      const r = await policy(id, answer);
      assert.deepStrictEqual({ status: r.status, asksAgain: r.asksAgain, state: r.state, text: r.text }, { status: 'error', asksAgain: true, state: 'unknown', text: '?Envío a Uruguay: no se pudo consultar' });
      assert.doesNotMatch(r.tip, /429|HTTP|Error/, 'el aviso no muestra nada técnico');
      assert.doesNotMatch(r.tip, /no dice si envía/, 'no se leyó la política: no se puede decir qué dice');
    }
  });

  test('una tienda que de verdad no envía sigue diciéndolo, y se guarda', async () => {
    const r = await policy(504, '{"currency":"EUR","policies":[{"countries":["Spain"]}]}');
    assert.deepStrictEqual({ status: r.status, asksAgain: r.asksAgain, state: r.state }, { status: 'not_shippable', asksAgain: false, state: 'no-ships' });
  });
});
