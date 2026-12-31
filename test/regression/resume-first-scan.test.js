/**
 * Si el análisis se cortó (se cerró el navegador), al volver a abrir la app se ofrece seguir desde donde quedó. A quien
 * todavía no tenía ningún análisis terminado el diálogo se le cerraba solo: se abría antes de elegir la pantalla de inicio,
 * y al mostrar la lista de deseos se cierran las ventanas abiertas.
 */
const { test, describe } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');
const { cacheRepository } = require('../../discogs-match-extension/js/infrastructure/cache-repository');

const VERSION = cacheRepository.SCAN_DATA_VERSION;

/** Lo guardado antes de que arranque la app: 6 discos inventados y un análisis cortado en el tercero. */
const seed = ({ session = true, finished = false, list = true, connected = true, tour = null, breakStart = false } = {}) => `(() => {
  const at = Date.now() - 3600e3;
  const wants = [1, 2, 3, 4, 5, 6].map(id => ({ id, title: 'Disco ' + id, artist: 'Banda ' + id }));
  const L = (r) => ({ releaseId: r, listingId: '10' + r, sellerName: 'tienda-uno', sellerId: 55, shipsFrom: 'Germany', currency: 'EUR', priceVal: 20, shippingVal: 8,
    mediaCondition: 'Near Mint (NM or M-)', sleeveCondition: 'Near Mint (NM or M-)', rating: 99, ratingCount: 10, thresholds: {} });
  const allListings = [L(1), L(3)];
  localStorage.setItem('buyer_country', 'Uruguay');
  localStorage.setItem('discogs_username', 'tester');
  if (${connected}) localStorage.setItem('discogs_oauth', JSON.stringify({ username: 'tester', session: 'de-prueba' }));
  if (${list}) localStorage.setItem('discogs_wants_cache_tester', JSON.stringify(wants));
  if (${tour !== null}) localStorage.setItem('first_tour', ${JSON.stringify(tour)});
  const data = {};
  if (${session}) data.scan_session = { version: ${VERSION}, timestamp: at, username: 'tester', currentIndex: 2, wants, allListings };
  if (${finished}) data.discogs_completed_scan_tester = { version: ${VERSION}, timestamp: at, username: 'tester', scanCountry: 'Uruguay', buyerCountry: 'Uruguay', wants, allListings,
    groupedSellers: [{ name: 'tienda-uno', listings: allListings, shipsFrom: 'Germany', currency: 'EUR', rating: 99 }] };
  chrome.storage.local.set(data);
  if (${breakStart}) document.addEventListener('DOMContentLoaded', () => { window.getSavedCompletedScan = async () => { throw new Error('de prueba'); }; }, { once: true });
})()`;

const open = (opts = {}) => openDashboard({ mode: 'extension', firstUse: opts.tour != null, initScript: seed(opts), settleMs: 1000 });
const shown = (page) => page.evaluate(() => {
  const vis = id => getComputedStyle(document.getElementById(id)).display !== 'none';
  return { resume: vis('resume-modal'), wantlist: vis('wantlist-manager'), offer: vis('restore-offer-strip'), start: vis('empty-state') };
});
const hasSession = (page) => page.evaluate(async () => 'scan_session' in await chrome.storage.local.get(null));

/** Lo que se ve al abrir y un rato después: nada se tiene que cerrar solo. */
async function staysAs(page, expected) {
  assert.deepStrictEqual(await shown(page), expected, 'al abrir');
  await page.waitForTimeout(1500);
  assert.deepStrictEqual(await shown(page), expected, 'un rato después');
}
const closed = (page) => page.waitForSelector('#resume-modal', { state: 'hidden', timeout: 3000 }); // se va con un fundido corto
async function using(opts, run) {
  const ctx = await open(opts);
  try { await run(ctx.page, ctx); } finally { await ctx.close(); }
}

const OVER_LIST = { resume: true, wantlist: true, offer: false, start: false };

describe('seguir un análisis que se cortó', () => {
  test('sin ningún análisis terminado: se ofrece y no se cierra solo, con la lista de deseos detrás', () => using({}, async (page, ctx) => {
    await staysAs(page, OVER_LIST);
    assert.deepStrictEqual(await page.evaluate(() => ['username', 'progress', 'matches'].map(k => document.getElementById('resume-' + k).textContent)), ['tester', '3 de 6', '2']);
    assert.deepStrictEqual(ctx.errors, []);
  }));

  test('con uno terminado: se ofrece igual que antes, con la oferta de restaurar detrás', () => using({ finished: true }, async (page) => {
    await staysAs(page, { resume: true, wantlist: false, offer: true, start: false });
  }));

  test('"Reanudar Búsqueda" sigue en el disco siguiente, con lo que ya había encontrado', () => using({}, async (page) => {
    await page.evaluate(() => { window.startedAt = []; window.startMarketplaceScan = (i) => { startedAt.push(i); }; });
    await page.click('#btn-resume-session', { timeout: 3000 });
    assert.deepStrictEqual(await page.evaluate(() => ({ startedAt, wants: state.wants.length, offers: state.allListings.length })), { startedAt: [3], wants: 6, offers: 2 });
    await closed(page);
  }));

  test('"Descartar" lo borra y queda la lista de deseos', () => using({}, async (page) => {
    await page.click('#btn-discard-session', { timeout: 3000 });
    await closed(page);
    assert.strictEqual(await hasSession(page), false);
    assert.deepStrictEqual(await shown(page), { ...OVER_LIST, resume: false });
  }));

  test('sin nada cortado no aparece', () => using({ session: false }, async (page) => {
    await staysAs(page, { ...OVER_LIST, resume: false });
  }));

  test('sin la lista de deseos guardada se ofrece sobre el inicio', () => using({ list: false }, async (page) => {
    await staysAs(page, { resume: true, wantlist: false, offer: false, start: true });
  }));

  test('con la cuenta desconectada también se queda', () => using({ connected: false }, async (page) => {
    await staysAs(page, OVER_LIST);
  }));

  test('si falla la búsqueda del análisis guardado, igual se ofrece', () => using({ breakStart: true }, async (page) => {
    assert.strictEqual(await page.evaluate(() => state.username), '', 'pasó por el camino del error');
    assert.strictEqual((await shown(page)).resume, true);
  }));

  for (const [name, leave] of [
    ['Escape', (page) => page.keyboard.press('Escape')],
    ['el atrás del navegador', (page) => page.evaluate(() => { window.dispatchEvent(new PopStateEvent('popstate', { state: { view: 'wizard-1' } })); })]
  ]) test(`${name} lo cierra sin borrar lo guardado, y no cambia de pantalla`, () => using({}, async (page) => {
    assert.strictEqual((await shown(page)).resume, true);
    await leave(page);
    await closed(page);
    assert.deepStrictEqual(await shown(page), { ...OVER_LIST, resume: false });
    assert.strictEqual(await hasSession(page), true);
  }));

  test('la guía de primer uso espera a que se responda', () => using({ tour: '' }, async (page) => {
    const guide = () => page.evaluate(() => Boolean(document.querySelector('.tour')));
    await page.waitForTimeout(1200); // la guía mira cada 900 ms si puede salir
    assert.deepStrictEqual([await shown(page), await guide()], [OVER_LIST, false]);
    await page.click('#btn-discard-session', { timeout: 3000 });
    await page.waitForSelector('.tour', { timeout: 3000 });
  }));
});
