/**
 * La lista de deseos guardada se pone al día sola al abrir la app si se leyó hace más de 6 horas (lo que piden los términos de
 * la API de Discogs). Antes quedaba como estaba hasta tocar "Actualizar lista". Las respuestas de Discogs están simuladas.
 */
const { test, describe } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');
const { cacheRepository } = require('../../discogs-match-extension/js/infrastructure/cache-repository');

const VERSION = cacheRepository.SCAN_DATA_VERSION, HOUR = 3600e3;

/**
 * Lo guardado antes de abrir: discos 1 a 4 (el 2, favorito) leídos hace `list` horas (null: sin fecha, como los guardaba la
 * versión anterior). finished / cut: hace cuántas horas se hizo un análisis terminado / cortado. En Discogs la lista es `now`;
 * slow: cuánto tarda en contestar; fail: no contesta.
 */
const seed = ({ list = 7, finished = null, cut = null, now = [5, 6, 1, 2, 3], slow = 0, fail = false, connected = true } = {}) => `(() => {
  const ago = h => Date.now() - h * ${HOUR};
  const wants = [1, 2, 3, 4].map(id => ({ id, title: 'Disco ' + id, artist: 'Banda ' + id, dateAdded: '2026-01-0' + id, isPriority: id === 2, totalWorldListings: 3, unshippableCount: 3, isBlockedByShipping: true }));
  const allListings = [1, 3].map(r => ({ releaseId: r, listingId: '10' + r, sellerName: 'tienda-uno', sellerId: 55, shipsFrom: 'Germany', currency: 'EUR', priceVal: 20, shippingVal: 8,
    mediaCondition: 'Near Mint (NM or M-)', sleeveCondition: 'Near Mint (NM or M-)', rating: 99, ratingCount: 10, thresholds: {} }));
  localStorage.setItem('scan_data_version', '${VERSION}');
  localStorage.setItem('buyer_country', 'Uruguay');
  localStorage.setItem('discogs_username', 'tester');
  if (${connected}) localStorage.setItem('discogs_oauth', JSON.stringify({ username: 'tester', session: 'de-prueba' }));
  localStorage.setItem('discogs_wants_cache_tester', JSON.stringify(wants));
  localStorage.setItem('discogs_priority_ids_tester', '["2"]');
  if (${list} !== null) localStorage.setItem('discogs_wants_read_at_tester', String(ago(${list})));
  const base = h => ({ version: ${VERSION}, timestamp: ago(h), readAt: ago(h), wantsReadAt: ago(${list}), username: 'tester', wants, allListings }), data = {};
  if (${finished} !== null) data.discogs_completed_scan_tester = { ...base(${finished}), scanCountry: 'Uruguay', buyerCountry: 'Uruguay',
    groupedSellers: [{ name: 'tienda-uno', listings: allListings, shipsFrom: 'Germany', currency: 'EUR', rating: 99 }] };
  if (${cut} !== null) data.scan_session = { ...base(${cut}), currentIndex: 1 };
  chrome.storage.local.set(data);
  window.asked = 0; window.tabs = 0;
  chrome.identity = { launchWebAuthFlow() {}, getRedirectURL: () => 'https://prueba.test/' }; // sin esto la cuenta no cuenta como conectada
  chrome.tabs.create = () => { window.tabs++; };
  const realFetch = window.fetch;
  const json = (x) => new Response(JSON.stringify(x), { status: 200, headers: { 'Content-Type': 'application/json' } });
  window.fetch = async (url, opts) => {
    if (/oauth\\/sign/.test(url)) return json({ url: JSON.parse(opts.body).url, authorization: 'de-prueba' });
    if (!/api\\.discogs\\.com\\/users\\/tester\\/wants/.test(url)) return realFetch(url, opts);
    window.asked++;
    await new Promise(done => setTimeout(done, ${slow}));
    if (${fail}) return new Response('{}', { status: 500 });
    const ids = ${JSON.stringify(now)};
    return json({ pagination: { pages: 1, items: ids.length }, wants: ids.map(id => ({ id, date_added: '2026-01-0' + id, basic_information: { id, title: 'Disco ' + id, artists: [{ name: 'Banda ' + id }], labels: [], formats: [{ name: 'Vinyl', qty: '1' }] } })) });
  };
})()`;

/** Abre la app con eso guardado y corre la prueba. */
async function using(opts, run) {
  const ctx = await openDashboard({ mode: 'extension', initScript: seed(opts), settleMs: 1000 });
  try {
    await run(ctx.page, () => ctx.page.evaluate(HOUR => {
      const saved = JSON.parse(localStorage.getItem('discogs_wants_cache_tester'));
      return {
        asked, tabs, list: state.wants.map(w => w.id).sort(), saved: saved.map(w => w.id).sort(), stars: state.wants.filter(w => w.isPriority).map(w => w.id),
        cards: [...document.querySelectorAll('#wants-list-grid .record-card')].map(c => Number(c.dataset.wantId)).sort(),
        hours: Math.round((Date.now() - Number(localStorage.getItem('discogs_wants_read_at_tester'))) / HOUR),
        told: [...document.querySelectorAll('.toast-item')].map(x => x.textContent.replace(/\s+/g, ' ').trim()).filter(x => /lista/i.test(x)),
        button: loadWantsBtn.disabled ? 'ocupado' : loadWantsBtn.querySelector('[data-i18n]').textContent
      };
    }, HOUR));
    assert.deepStrictEqual(ctx.errors, []);
  } finally { await ctx.close(); }
}
const OLD = { asked: 0, tabs: 0, list: [1, 2, 3, 4], saved: [1, 2, 3, 4], stars: [2], cards: [1, 2, 3, 4], hours: 7, told: [], button: 'Actualizar lista' };
const NEW = { ...OLD, asked: 1, list: [1, 2, 3, 5, 6], saved: [1, 2, 3, 5, 6], cards: [1, 2, 3, 5, 6], hours: 0 };
const CHANGED = 'Lista actualizada: 5 discos (+2 nuevos, −1 quitado).';
const says = (r, text) => { assert.strictEqual(r.told.length, 1, r.told.join(' | ')); assert.ok(r.told[0].includes(text), r.told[0]); return { ...r, told: [] }; };

describe('la lista guardada se pone al día sola al abrir', () => {
  test('leída hace 7 horas: entran los discos nuevos, sale el que sacaste, quedan los favoritos y lo dice', () => using({}, async (page, now) => {
    assert.deepStrictEqual(says(await now(), CHANGED), NEW);
  }));

  test('sin fecha (la guardó la versión anterior): también', () => using({ list: null }, async (page, now) => {
    assert.deepStrictEqual(says(await now(), CHANGED), NEW);
  }));

  test('leída hace 5 horas: no se pide nada', () => using({ list: 5 }, async (page, now) => {
    assert.deepStrictEqual(await now(), { ...OLD, hours: 5 });
  }));

  test('sin la cuenta conectada: no se pide nada', () => using({ connected: false }, async (page, now) => {
    assert.strictEqual((await now()).asked, 0);
  }));

  test('si no cambió nada, no dice nada ni vuelve a dibujar la lista, y vale un favorito marcado en el medio', () => using({ now: [4, 3, 2, 1], slow: 1500 }, async (page, now) => {
    assert.strictEqual((await now()).button, 'ocupado');
    await page.evaluate(() => {
      window.card = document.querySelector('[data-want-id="3"]');
      card.querySelector('.record-star-btn').click();
    });
    await page.waitForFunction(() => !loadWantsBtn.disabled);
    assert.deepStrictEqual(await now(), { ...OLD, asked: 1, hours: 0, stars: [3, 2] });
    // La tarjeta es la misma y sigue mandando sobre el disco de la lista.
    assert.deepStrictEqual(await page.evaluate(() => {
      const same = document.querySelector('[data-want-id="3"]') === card;
      card.querySelector('.record-star-btn').click();
      return [same, state.wants.filter(w => w.isPriority).map(w => w.id), localStorage.getItem('discogs_priority_ids_tester')];
    }), [true, [2], '["2"]']);
  }));

  test('si en el medio se agrega un disco a la lista, no se pisa: se pone al día la próxima vez', () => using({ slow: 1500 }, async (page, now) => {
    await page.evaluate(() => { state.wants.push({ id: 9, title: 'Disco 9', artist: 'Banda 9' }); persistWantsCache(); });
    await page.waitForFunction(() => !loadWantsBtn.disabled);
    const { list, saved, hours, told } = await now();
    assert.deepStrictEqual({ list, saved, hours, told }, { list: [1, 2, 3, 4, 9], saved: [1, 2, 3, 4, 9], hours: 7, told: [] });
  }));

  test('si Discogs no contesta, queda la que había, lo dice, no abre pestañas y se prueba la próxima vez', () => using({ fail: true }, async (page, now) => {
    assert.deepStrictEqual(says(await now(), 'No pudimos leer tu lista completa en Discogs. Seguís viendo la que ya tenías.'), { ...OLD, asked: 1 });
  }));
});

describe('no se mete con un análisis', () => {
  test('mientras se ofrece uno guardado, espera; con "Ahora no", se pone al día', () => using({ finished: 5 }, async (page, now) => {
    assert.strictEqual((await now()).asked, 0);
    await page.click('#btn-restore-offer-dismiss');
    await page.waitForFunction(() => state.wants.length === 5, null, { timeout: 5000 });
    assert.deepStrictEqual(says(await now(), CHANGED), NEW);
  }));

  test('si se restaura, la lista es la de ese análisis, con su fecha', () => using({ finished: 5 }, async (page, now) => {
    await page.click('#btn-restore-offer-accept');
    await page.waitForFunction(() => state.groupedSellers.length === 1 && !document.body.classList.contains('is-restoring'), null, { timeout: 15000 });
    await page.evaluate(() => saveCompletedScanResults());
    const { asked, list, hours } = await now();
    assert.deepStrictEqual({ list, hours }, { list: [1, 2, 3, 4], hours: 7 });
    assert.ok(asked <= 1, 'solo el pedido de los formatos que faltaban'); // fillMissingWantMedia
    assert.strictEqual(await page.evaluate(async HOUR => Math.round((Date.now() - (await cacheRepository.getCompletedScan('tester')).wantsReadAt) / HOUR), HOUR), 7);
  }));

  test('mientras se ofrece seguir uno cortado, espera; al descartarlo, se pone al día', () => using({ cut: 5 }, async (page, now) => {
    assert.strictEqual((await now()).asked, 0);
    await page.click('#btn-discard-session');
    await page.waitForFunction(() => state.wants.length === 5, null, { timeout: 5000 });
    assert.deepStrictEqual(says(await now(), CHANGED), NEW);
  }));

  test('si la descarga se cuelga, el análisis no queda esperando: sigue con la lista que había', () => using({ finished: 5, slow: 60000 }, async (page) => {
    const scanned = await page.evaluate(async () => {
      const scanned = [];
      window.adoptDiscogsAccountCountry = window.loadSellerShippingPolicies = async () => {};
      window.scanSingleRelease = async (item) => { scanned.push(item.id); return { isFromCache: true, listings: [] }; };
      WantlistAutoRefresh.pageLimitMs = 300;
      document.getElementById('btn-restore-offer-dismiss').click();
      await startMarketplaceScan(0);
      return scanned.sort();
    });
    assert.deepStrictEqual(scanned, [1, 2, 3, 4]);
  }));

  test('"Analizar" en el medio espera a la lista nueva y arranca solo, una vez', () => using({ slow: 1500 }, async (page) => {
    const r = await page.evaluate(async () => {
      const scanned = [];
      window.adoptDiscogsAccountCountry = window.loadSellerShippingPolicies = async () => {};
      window.scanSingleRelease = async (item) => { scanned.push(item.id); return { isFromCache: true, listings: [] }; };
      const early = [startMarketplaceScan(0), startMarketplaceScan(0)];
      const told = [...document.querySelectorAll('.toast-item')].filter(x => x.textContent.includes('Estamos poniendo tu lista al día. El análisis empieza solo cuando termine.')).length;
      const before = [state.isScanning, state.wants.length];
      await Promise.all(early);
      return { told: told > 0, before, scanned: scanned.sort() };
    });
    assert.deepStrictEqual(r, { told: true, before: [false, 4], scanned: [1, 2, 3, 5, 6] });
  }));
});

describe('la fecha de la lista', () => {
  test('"Actualizar lista" también la renueva', () => using({ list: 5 }, async (page, now) => {
    await page.evaluate(() => { window.fetchThroughTab = (url) => fetchDirect(url); return loadWantlist(); });
    const { list, hours } = await now();
    assert.deepStrictEqual({ list, hours }, { list: [1, 2, 3, 5, 6], hours: 0 });
  }));
});

test('Estadísticas no muestra lo que dejó en la lista un análisis que ya venció', () => using({ list: 5, finished: 8 }, async (page) => {
  assert.deepStrictEqual(await page.evaluate(() => { const c = classifyWantlistAvailability(state.wants, state.allListings, 'Uruguay'); return [c.wantsUnverified.length, c.wantsBlockedByShipping.length]; }), [4, 0]);
}));
