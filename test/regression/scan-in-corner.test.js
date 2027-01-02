/**
 * El análisis va en un panel chico, abajo a la izquierda, como el de "Al carrito": del mismo tamaño y con el mismo cajón
 * de discos. Atrás, las tiendas van apareciendo a medida que se leen, a la vista pero sin poder usarse hasta que termina.
 * Datos simulados, sin red.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('análisis en el rincón, con las tiendas apareciendo atrás', () => {
  let ctx, page;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    page = ctx.page;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => {
      DiscogsOAuth.isConnected = () => true; window.adoptDiscogsAccountCountry = async () => {};
      window.closeAllProxyTabs = window.saveScanSession = window.clearScanSession = window.saveCompletedScanResults = () => {};
      window.alert = () => {};
      window.asked = [];
      window.syncCartOnce = () => { if (state.resultsOnHold) asked.push(['carrito']); };
      window.loadSellerShippingPolicies = async (s) => { asked.push(['envíos', state.isScanning, s.length]); }; window.verifyDisplayedSellersAsp = () => { asked.push(['montos', state.isScanning]); };
      const sel = document.getElementById('buyer-country'); sel.value = state.buyerCountry = 'Uruguay'; state.username = 'tester';
      const L = (releaseId, sellerName, over) => ({ releaseId, sellerName, listingId: `${sellerName}${releaseId}`, shipsFrom: 'Germany', currency: 'USD', priceVal: 20, shippingVal: 8, mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 10, thresholds: {}, ...over });
      window.offersOf = (id) => [L(id, 'grande'), ...(id % 2 ? [L(id, 'media', { shipsFrom: 'France' })] : []), ...(id > 6 ? [L(id, 'tardía ' + id)] : [])];
      window.wait = (ms) => new Promise(r => setTimeout(r, ms));
      window.shown = (id) => { const e = document.getElementById(id); return Boolean(e && e.offsetParent !== null || getComputedStyle(e).position === 'fixed' && getComputedStyle(e).display !== 'none'); };
      window.rows = () => [...document.querySelectorAll('#results-grid .seller-card')].filter(c => c.offsetParent).map(c => [c.querySelector('.shop-name').textContent, Number(c.querySelector('.shop-have b').textContent)]);
      window.inert = (sel) => Boolean(document.querySelector(sel).closest('[inert]'));
      // Un análisis que avanza de a un lote por vez, cuando el test lo pide.
      window.scan = (n = 12, { from = 'wantlist' } = {}) => {
        state.wants = Array.from({ length: n }, (_, i) => ({ id: i + 1, title: 'Disco ' + (i + 1), artist: 'Banda ' + (i + 1) }));
        filterMinMatches.value = '2'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterCountry.value = 'all'; filterHasShipping.checked = false; asked.length = 0;
        if (from) navigateToView(from, false);
        let open; const gate = () => new Promise(r => { open = r; });
        let turn = gate();
        window.scanSingleRelease = async (item, i, total) => { ScanCrate.show({ id: item.id, title: item.title, artist: item.artist }); await turn; return { isFromCache: true, listings: offersOf(item.id) }; };
        window.step = async () => { const go = open; turn = gate(); go(); await wait(60); };
        window.finished = startMarketplaceScan(0);
        return wait(80);
      };
      window.end = async () => { for (let i = 0; i < 20 && state.isScanning; i++) await step(); await finished; };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('el panel tiene el tamaño y el lugar del de "Al carrito", con el mismo cajón', async () => {
    const r = await page.evaluate(async () => {
      const box = (el) => { const b = el.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.width), Math.round(innerHeight - b.bottom)]; };
      const cart = CartProgressPanel.open({ seller: 'x', total: 3 }); await wait(500);
      const want = [box(document.querySelector('.cart-panel')), document.querySelector('.cart-panel .cart-panel__stage').offsetHeight]; cart.close(); await wait(400);
      await scan(); await wait(500);
      const panel = document.getElementById('status-card');
      const out = { want, got: [box(panel), panel.querySelector('.cart-panel__stage').offsetHeight], crate: panel.querySelectorAll('.cp-crate .cp-face').length, big: document.querySelectorAll('.scan-station-card').length };
      await end(); await wait(3000); out.gone = shown('status-card'); return out;
    });
    assert.deepStrictEqual(r.got, r.want);
    assert.deepStrictEqual([r.crate, r.big, r.gone], [5, 0, false]);
  });

  test('las tiendas aparecen mientras se lee, sin pedirle nada más a Discogs, y se usan recién al terminar', async () => {
    const r = await page.evaluate(async () => {
      const look = () => ({ rows: rows(), panel: shown('status-card'), wants: shown('wantlist-manager'), filters: shown('filter-toolbar'), tabs: shown('tab-navigation'), inert: ['#results-grid', '#filter-toolbar', '#tab-navigation', '#nav-back-btn'].map(inert), readable: !inert('.live-note') && !inert('.buy-wait'), notes: ['.live-note', '.buy-wait', '#purchase-panel', '#btn-export-results-csv'].map(sel => document.querySelector(sel).offsetParent !== null), tally: document.getElementById('scan-tally').textContent, live: document.body.classList.contains('is-scan-live') });
      await scan();
      const out = { start: look() };
      await step(); out.first = look();
      await step(); await wait(2700); out.second = look();
      const box = document.querySelector('#seller-card-grande').getBoundingClientRect();
      out.hit = Boolean(document.elementFromPoint(box.left + 200, box.top + 20)?.closest('.seller-card'));
      out.asked = asked.length;
      await end(); out.done = { title: document.getElementById('status-title').textContent.trim(), tally: document.getElementById('scan-tally').textContent };
      await wait(3000); out.end = look();
      document.querySelector('#seller-card-grande .btn-collapse').click(); out.opensNow = document.getElementById('details-grande').offsetParent !== null;
      return out;
    });
    assert.deepStrictEqual([r.start.rows, r.start.panel, r.start.wants, r.start.filters, r.start.tabs, r.start.live], [[], true, false, true, true, true]);
    assert.deepStrictEqual(r.first.rows, [['grande', 3], ['media', 2]], 'aparecen con el primer lote');
    assert.deepStrictEqual(r.second.rows, [['grande', 6], ['media', 3]], 'y van sumando discos');
    for (const x of [r.start, r.first, r.second]) assert.deepStrictEqual([x.inert, x.readable], [[true, true, true, true], true]);
    assert.deepStrictEqual([r.start.tally, r.first.tally, r.second.tally], ['', 'Encontradas: 2 tiendas, 5 ofertas', 'Encontradas: 2 tiendas, 9 ofertas']);
    assert.deepStrictEqual([r.start.notes, r.first.notes, r.end.notes], [[true, true, false, false], [true, true, false, false], [false, false, true, true]], 'avisa cuándo se usan, y al final deja lugar a la compra');
    assert.strictEqual(r.hit, false, 'el clic no llega a la tienda');
    assert.strictEqual(r.asked, 0);
    assert.deepStrictEqual(r.done, { title: 'Análisis completo', tally: 'Encontradas: 8 tiendas, 24 ofertas' });
    assert.deepStrictEqual([r.end.panel, r.end.live, r.end.inert], [false, false, [false, false, false, false]]);
    assert.deepStrictEqual(r.end.rows, [['grande', 12], ['media', 6]], 'al final, con tus filtros (2 discos o más)');
    assert.strictEqual(r.opensNow, true);
  });

  test('con el filtro de país puesto, lo respeta aunque esa tienda tarde en aparecer', async () => {
    const r = await page.evaluate(async () => {
      await scan(9); filterCountry.value = 'France'; ScanLive.start();
      window.offersOf = ((real) => (id) => id < 7 ? real(id).filter(l => l.sellerName !== 'media') : real(id))(offersOf);
      const seen = []; await step(); seen.push([rows(), filterCountry.value]); await end(); seen.push([filterCountry.value]); await wait(2800);
      return seen;
    });
    assert.deepStrictEqual(r, [[[], 'France'], ['France']]);
  });

  test('cancelar un reanálisis devuelve las tiendas de antes, ya usables', async () => {
    const r = await page.evaluate(async () => {
      filterCountry.value = 'all'; groupListingsBySeller(); renderResults(); flushSellerCards();
      const beforeRows = rows();
      await scan(12, { from: null }); await step(); const during = rows();
      document.getElementById('cancel-scan-btn').click(); await end(); await wait(700);
      return { beforeRows, during, after: rows(), panel: shown('status-card'), inert: inert('#results-grid') };
    });
    assert.ok(r.beforeRows.length > 0 && r.during.length > 0);
    assert.notDeepStrictEqual(r.during, r.beforeRows);
    assert.deepStrictEqual([r.after, r.panel, r.inert], [r.beforeRows, false, false]);
  });

  test('al reanudar uno que quedó por la mitad, lo ya leído se ve enseguida; ni el atrás ni Escape sacan de la vista', async () => {
    const r = await page.evaluate(async () => {
      state.wants = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, title: 'Disco ' + (i + 1), artist: 'B' }));
      state.allListings = [1, 2, 3].flatMap(offersOf); state.groupedSellers = [];
      navigateToView('wantlist', false);
      let go; const gate = new Promise(res => { go = res; });
      window.scanSingleRelease = async (item) => { await gate; return { isFromCache: true, listings: offersOf(item.id) }; };
      const done = startMarketplaceScan(3); await wait(80);
      const out = { rows: rows(), view: currentAppView, ticker: document.getElementById('ticker-matches-count').textContent };
      window.dispatchEvent(new PopStateEvent('popstate', { state: { view: 'wantlist' } })); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); out.back = currentAppView;
      go(); await done; await wait(2800); return out;
    });
    assert.ok(r.rows.length > 0);
    assert.deepStrictEqual([r.view, r.back, r.ticker], ['results-sellers', 'results-sellers', String(r.rows.reduce((n, x) => n + x[1], 0))]);
  });

  test('desconectar la cuenta en el medio lo corta: lo leído no vuelve a aparecer', async () => {
    const r = await page.evaluate(async () => {
      const saved = []; window.saveCompletedScanResults = () => saved.push('análisis'); window.saveScanSession = () => saved.push('sesión');
      await scan(12, { from: null }); await step(); saved.length = 0;
      const toasts = [], real = showToast; window.showToast = (m) => toasts.push(m);
      disconnectUserSession(false); const now = { view: currentAppView, usable: !inert('#empty-state'), live: document.body.classList.contains('is-scan-live') };
      await step(); await finished; await wait(500); window.showToast = real;
      const out = { now, view: currentAppView, shops: state.groupedSellers.length, offers: state.allListings.length, saved, toasts, panel: shown('status-card'), scanning: state.isScanning };
      state.username = 'tester'; return out;
    });
    assert.deepStrictEqual(r, { now: { view: 'wizard-1', usable: true, live: false }, view: 'wizard-1', shops: 0, offers: 0, saved: [], toasts: [], panel: false, scanning: false });
  });

  test('si la lista no se puede dibujar a mitad de camino, el análisis sigue igual hasta el final', async () => {
    const r = await page.evaluate(async () => {
      const real = sortTabsHTML; window.sortTabsHTML = (s) => { if (state.resultsOnHold) throw new Error('prueba'); return real(s); };
      await scan(12, { from: null }); await step(); const during = [state.isScanning, shown('status-card')];
      await end(); window.sortTabsHTML = real; const out = [during, rows()[0], inert('#results-grid')]; await wait(2800); return out;
    });
    assert.deepStrictEqual(r, [[true, true], ['grande', 12], false]);
  });

  test('se achica a una pastilla que sigue contando, y se vuelve a agrandar', async () => {
    const r = await page.evaluate(async () => {
      await scan(12, { from: null });
      const panel = document.getElementById('status-card'), seen = (sel) => panel.querySelector(sel).offsetParent !== null || panel.querySelector(sel).getClientRects().length > 0;
      panel.querySelector('[data-scan-panel="min"]').click(); const min = [seen('.cart-panel__pill'), seen('.cart-panel__card')];
      statusTitle.textContent = ''; showScanStep(4, 12); const text = panel.querySelector('.cart-panel__pill-text').textContent;
      panel.querySelector('[data-scan-panel="expand"]').click(); const max = [seen('.cart-panel__pill'), seen('.cart-panel__card')];
      const out = { min, max, text, title: statusTitle.textContent, bar: progressBar.style.width, percent: progressPercent.textContent };
      await end(); await wait(2800); return out;
    });
    assert.deepStrictEqual([r.min, r.max], [[true, false], [false, true]]);
    assert.deepStrictEqual([r.text, r.title, r.bar, r.percent], ['Analizando 5 de 12', 'Analizando disco 5 de 12', '42%', '42%']);
  });

  test('los discos caen en el cajón uno por vez, con su nombre, aunque se lean varios juntos', async () => {
    const r = await page.evaluate(async () => {
      await scan(12, { from: null }); ScanCrate.reset();
      const stage = document.getElementById('scan-stage'), slabs = () => stage.querySelectorAll('.cp-slab').length, name = () => document.getElementById('scanning-title').textContent;
      for (let i = 1; i <= 3; i++) ScanCrate.show({ id: i, title: 'Disco ' + i, artist: 'B' });
      const out = [[slabs(), name()]];
      for (let i = 0; i < 60 && slabs() < 2; i++) await wait(50);
      await wait(100); out.push([slabs(), name()]);
      for (let i = 4; i <= 40; i++) ScanCrate.show({ id: i, title: 'Disco ' + i, artist: 'B' });
      for (let i = 0; i < 100 && name() !== 'Disco 40'; i++) await wait(50);
      out.push(name()); await end(); await wait(2800); out.push(slabs());
      return out;
    });
    assert.deepStrictEqual(r, [[0, 'Disco 1'], [2, 'Disco 3'], 'Disco 40', 0]);
  });

  test('"Actualizar lista" con discos nuevos deja las tiendas donde están, sin usarse mientras busca', async () => {
    const r = await page.evaluate(async () => {
      window.offersOf = (id) => [{ releaseId: id, sellerName: 'grande', listingId: 'g' + id, shipsFrom: 'Germany', currency: 'USD', priceVal: 20, shippingVal: 8, mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 10, thresholds: {} }];
      groupListingsBySeller(); renderResults(); flushSellerCards();
      const start = rows();
      window.downloadWantlist = async () => [...state.wants.map(w => ({ ...w })), { id: 99, title: 'Nuevo', artist: 'Z' }];
      let go; const gate = new Promise(res => { go = res; }); const during = {};
      window.scanSingleRelease = async (item) => { await gate; return { isFromCache: true, listings: offersOf(item.id) }; };
      const done = refreshWantlistIncremental(); await wait(300);
      Object.assign(during, { rows: rows(), panel: shown('status-card'), inert: inert('#results-grid'), hint: progressText.textContent });
      go(); await done; await wait(600);
      return { start, during, end: rows(), panel: shown('status-card'), inert: inert('#results-grid') };
    });
    assert.ok(r.start.length > 0);
    assert.deepStrictEqual([r.during.rows, r.during.panel, r.during.inert], [r.start, true, true]);
    assert.match(r.during.hint, /discos nuevos/);
    assert.strictEqual(r.end[0][1], r.start[0][1] + 1);
    assert.deepStrictEqual([r.panel, r.inert], [false, false]);
  });

  test('en angosto no tapa todo ni se sale, y la lista se puede recorrer', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    const r = await page.evaluate(async () => {
      await scan(12, { from: null }); await step(); await wait(500);
      const b = document.getElementById('status-card').getBoundingClientRect(), before = scrollY;
      const list = document.getElementById('results-grid').getBoundingClientRect(); scrollTo(0, 300); const moved = scrollY;
      const out = { fits: b.left >= 0 && b.right <= innerWidth && b.top > innerHeight * 0.35 && b.bottom <= innerHeight, over: document.documentElement.scrollWidth - innerWidth, moved: moved > before, list: list.height > 0 };
      await end(); await wait(2800); return out;
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    assert.deepStrictEqual(r, { fits: true, over: 0, moved: true, list: true });
  });

  test('mientras analiza, las tiendas se ven en pausa y algo se mueve; al terminar vuelven a su color', async () => {
    const look = () => page.evaluate(() => {
      const grid = document.getElementById('results-grid'), css = getComputedStyle(grid);
      const moving = document.getAnimations().filter(a => a.playState === 'running' && a.effect.getTiming().iterations === Infinity).map(a => a.effect.target.id || a.effect.target.className);
      return { dim: Number(css.opacity), grey: css.filter !== 'none', moving: ['results-grid', 'live-note', 'buy-wait'].map(name => moving.includes(name)) };
    });
    await page.evaluate(async () => { await scan(); await step(); await wait(700); });
    const during = await look();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const still = await look();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(async () => { await end(); await wait(3000); });
    const after = await look();
    assert.ok(during.dim < 0.8 && during.dim >= 0.5, `apagadas pero legibles: ${during.dim}`);
    assert.deepStrictEqual([during.grey, during.moving], [true, [true, true, true]]);
    assert.deepStrictEqual([still.dim, still.moving], [during.dim, [false, false, false]], 'con "reducir movimiento" quedan apagadas y quietas');
    assert.deepStrictEqual(after, { dim: 1, grey: false, moving: [false, false, false] });
  });

  test('en inglés también', async () => {
    const r = await page.evaluate(async () => {
      I18n.setLanguage('en'); await wait(50); await scan(12, { from: null }); await step();
      const out = [document.querySelector('.live-note').textContent, document.querySelector('.buy-wait').textContent, cancelScanBtn.textContent.trim(), document.getElementById('scan-tally').textContent];
      showScanStep(4, 12); out.push(statusTitle.textContent);
      I18n.setLanguage('es'); out.push(statusTitle.textContent, document.getElementById('scan-pill-text').textContent, document.getElementById('scan-tally').textContent);
      await end(); await wait(2800); return out;
    });
    assert.match(r[0], /^Shops show up/);
    assert.match(r[1], /^When the scan finishes/);
    assert.deepStrictEqual(r.slice(2), ['Cancel', 'Found: 1 shop, 3 listings', 'Scanning record 5 of 12', 'Analizando disco 5 de 12', 'Analizando 5 de 12', 'Encontradas: 1 tienda, 3 ofertas'], 'y al cambiar de idioma se actualiza enseguida');
    assert.deepStrictEqual(ctx.errors, []);
  });
});
