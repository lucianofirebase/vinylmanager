/** Guía de primer uso: una vez con la lista cargada y otra con los primeros resultados; se salta y se vuelve a ver desde la rueda. */
const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('guía de primer uso', () => {
  let ctx, page;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension', firstUse: true, initScript: () => { const real = window.setInterval; window.setInterval = (fn, ms, ...rest) => (ms === 900 ? 0 : real(fn, ms, ...rest)); } });
    page = ctx.page;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => {
      window.verifyDisplayedSellersAsp = () => {}; window.loadSellerShippingPolicies = async () => {}; window.syncCartOnce = () => {};
      window.$ = (id) => document.getElementById(id);
      window.tour = () => {
        const d = document.querySelector('dialog.tour[open]');
        if (!d) return null;
        const text = (s) => { const e = d.querySelector(s); return e && !e.hidden ? e.textContent.trim() : null; };
        return { title: text('h2'), count: text('.tour__count'), skip: text('[data-tour="skip"]'), next: text('[data-tour="next"]') };
      };
      window.loadList = () => {
        state.wants = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, title: 'Disco ' + (i + 1), artist: 'Banda ' + (i + 1), year: 1990 }));
        state.allListings = []; state.groupedSellers = []; state.isScanning = false;
        navigateToView('wantlist', false);
      };
      window.loadShops = () => {
        state.allListings = ['Una', 'Dos', 'Tres'].flatMap((s, k) => state.wants.slice(k).map(w => ({ releaseId: w.id, sellerName: s, priceVal: 10 + w.id, listingId: `${k + 1}${w.id}`, shipsFrom: 'Germany', currency: 'USD', shippingVal: 12, mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 99, ratingCount: 100, thresholds: {} })));
        filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = false;
        groupListingsBySeller(); navigateToView('results-sellers', false); renderResults(); flushSellerCards();
      };
      window.again = (seen) => { document.querySelectorAll('dialog.tour').forEach(d => d.close()); localStorage.setItem(FirstTour.KEY, seen); closeAllModals(); };
      // Lo señalado queda adentro del marco, y la tarjeta se ve entera sin taparlo.
      window.fits = (sel) => {
        const box = (e) => e.getBoundingClientRect(), card = box(document.querySelector('.tour__card')), spot = box(document.querySelector('.tour__spot')), el = box(document.querySelector(sel));
        return { card: card.left >= 0 && card.top >= 0 && card.right <= innerWidth && card.bottom <= innerHeight,
          spot: spot.left <= el.left && spot.right >= el.right - 1 && spot.top <= Math.max(el.top, 8) && spot.bottom >= Math.min(el.bottom, innerHeight - 8),
          apart: card.right <= el.left || card.left >= el.right || card.bottom <= el.top || card.top >= el.bottom };
      };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  const see = () => page.evaluate(() => tour());
  const tick = () => page.evaluate(() => { FirstTour.tick(); return tour(); });
  const settle = () => page.waitForTimeout(400);

  test('en la pantalla de conectar no aparece nada', async () => {
    assert.strictEqual(await tick(), null);
  });

  test('con la lista recién cargada señala "Iniciar análisis", y el botón lo inicia', async () => {
    await page.evaluate(() => loadList());
    assert.deepStrictEqual(await tick(), { title: 'Tu lista ya está cargada', count: null, skip: 'Ahora no', next: 'Iniciar análisis' });
    await settle();
    const r = await page.evaluate(() => ({ text: document.querySelector('.tour__text').textContent, fits: fits('#start-scan-btn'), focus: document.activeElement.dataset.tour }));
    assert.match(r.text, /12 discos/);
    assert.deepStrictEqual([r.fits, r.focus], [{ card: true, spot: true, apart: true }, 'next']);
    await page.keyboard.press('Enter');
    const after = await page.evaluate(() => ({ tour: tour(), asked: $('scan-cache-modal').style.display !== 'none' }));
    assert.deepStrictEqual(after, { tour: null, asked: true });
    await page.evaluate(() => closeAllModals());
    assert.strictEqual(await tick(), null, 'no se repite');
  });

  test('espera: durante el análisis, con otra ventana abierta o escribiendo no aparece', async () => {
    await page.evaluate(() => loadShops());
    for (const [on, off] of [
      [() => { state.isScanning = true; }, () => { state.isScanning = false; }],
      [() => { document.body.classList.add('has-scan-panel'); }, () => { document.body.classList.remove('has-scan-panel'); }],
      [() => { $('settings-modal').style.display = 'flex'; }, () => { $('settings-modal').style.display = 'none'; }],
      [() => { $('filter-search-release').focus(); }, () => { $('filter-search-release').blur(); }]
    ]) {
      await page.evaluate(on); assert.strictEqual(await tick(), null, String(on)); await page.evaluate(off);
    }
  });

  test('con los primeros resultados son cinco pasos, y cada uno señala lo suyo', async () => {
    const titles = [];
    let now = await tick();
    for (const [i, target] of ['#sort-tabs', '.seller-card .shop-head', '.buy-col__in', '#filter-toolbar', '#tab-btn-recos'].entries()) {
      await settle();
      titles.push(now.title);
      assert.strictEqual(now.count, `${i + 1} de 5`);
      assert.deepStrictEqual([now.skip, now.next], i < 4 ? ['Saltar', 'Siguiente'] : [null, 'Listo']);
      assert.deepStrictEqual(await page.evaluate(s => fits(s), target), { card: true, spot: true, apart: true }, target);
      await page.keyboard.press('Enter');
      now = await see();
    }
    assert.deepStrictEqual(titles, ['Las tiendas que tienen tus discos', 'Abrí una tienda', 'Armá tu compra acá', 'Filtrá lo que no te sirve', 'Discos para descubrir']);
    assert.strictEqual(now, null);
    assert.strictEqual(await tick(), null, 'no se repite');
  });

  test('Saltar y Escape la cierran para siempre y dicen dónde volver a verla', async () => {
    for (const leave of [() => page.click('[data-tour="skip"]'), () => page.keyboard.press('Escape')]) {
      await page.evaluate(() => { document.querySelectorAll('.toast, .vsm-toast').forEach(e => e.remove()); again('start'); });
      assert.strictEqual((await tick()).count, '1 de 5');
      await leave();
      assert.strictEqual(await see(), null);
      assert.match(await page.evaluate(() => document.body.innerText), /La guía queda en la ruedita de arriba/);
      assert.strictEqual(await tick(), null);
    }
  });

  test('dejar apretado Enter avanza un solo paso, y el marco sigue a la lista si se vuelve a dibujar', async () => {
    await page.evaluate(() => again('start'));
    await tick();
    await page.keyboard.down('Enter'); await page.keyboard.down('Enter'); await page.keyboard.down('Enter'); await page.keyboard.up('Enter');
    assert.strictEqual((await see()).count, '2 de 5');
    await page.evaluate(() => { renderResults(); flushSellerCards(); $('sort-tabs').style.marginTop = '60px'; });
    await settle();
    assert.deepStrictEqual(await page.evaluate(() => fits('.seller-card .shop-head')), { card: true, spot: true, apart: true });
    await page.evaluate(() => { $('sort-tabs').style.marginTop = ''; navigateToView('wantlist', false); }); // se fue lo que señalaba
    await settle();
    assert.strictEqual(await see(), null);
    await page.evaluate(() => navigateToView('results-sellers', false));
  });

  test('se vuelve a ver desde el menú de la rueda; sin nada para mostrar, no se ofrece', async () => {
    const gear = '[data-menu-toggle="hdr-settings-menu"]';
    const offered = async () => { await page.click(gear); const seen = await page.isVisible('[data-tour-open]'); if (!seen) await page.click(gear); return seen; };
    assert.strictEqual(await offered(), true);
    await page.click('[data-tour-open]');
    await settle();
    assert.deepStrictEqual([(await see()).count, await page.isVisible('#hdr-settings-menu')], ['1 de 5', false]);
    await page.keyboard.press('Escape');
    assert.strictEqual(await page.evaluate(() => document.activeElement.dataset.menuToggle), 'hdr-settings-menu', 'el foco vuelve a la rueda');
    await page.evaluate(() => { switchTab('stats', true); }); // desde otra pestaña, vuelve a Vendedores
    assert.strictEqual(await offered(), true);
    await page.click('[data-tour-open]');
    assert.deepStrictEqual([(await see()).count, await page.evaluate(() => currentAppView)], ['1 de 5', 'results-sellers']);
    await page.keyboard.press('Escape');
    await page.evaluate(() => { state.isScanning = true; });
    assert.strictEqual(await offered(), false, 'durante un análisis');
    await page.evaluate(() => { state.isScanning = false; const w = state.wants, g = state.groupedSellers; window.back = () => { state.wants = w; state.groupedSellers = g; }; state.wants = []; state.groupedSellers = []; });
    assert.strictEqual(await offered(), false, 'sin lista ni resultados');
    await page.evaluate(() => back());
  });

  test('en una ventana angosta y en inglés también entra todo', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(async () => { I18n.setLanguage('en'); await new Promise(r => setTimeout(r, 50)); loadShops(); again('start'); });
    let now = await tick();
    assert.deepStrictEqual(now, { title: 'The shops that have your records', count: '1 of 5', skip: 'Skip', next: 'Next' });
    for (const target of ['#sort-tabs', '.seller-card .shop-head', '#buy-toggle', '#filter-toolbar', '#tab-btn-recos']) {
      await settle();
      const r = await page.evaluate(s => fits(s), target);
      assert.deepStrictEqual([r.card, r.apart], [true, true], target);
      await page.keyboard.press('Enter');
    }
    assert.strictEqual(await see(), null);
    await page.evaluate(() => I18n.setLanguage('es'));
    await page.setViewportSize({ width: 1280, height: 800 });
    assert.deepStrictEqual(ctx.errors, []);
  });
});

test('sale sola cuando termina de cargar la lista', async () => {
  const ctx = await openDashboard({ mode: 'extension', firstUse: true });
  try {
    await ctx.page.evaluate(() => { state.wants = [{ id: 1, title: 'Disco', artist: 'Banda' }]; navigateToView('wantlist', false); });
    await ctx.page.waitForSelector('dialog.tour', { timeout: 5000 });
    assert.match(await ctx.page.textContent('.tour__text'), /^Es 1 disco\. .* lo venden/);
    assert.deepStrictEqual(ctx.errors, []);
  } finally { await ctx.close(); }
});

test('quien ya usaba la app no la ve sola, pero la tiene en la rueda', async () => {
  const ctx = await openDashboard({ mode: 'extension', firstUse: true, initScript: () => { localStorage.setItem('buyer_country', 'Uruguay'); } });
  try {
    const r = await ctx.page.evaluate(() => {
      state.wants = [{ id: 1, title: 'Disco', artist: 'Banda' }]; navigateToView('wantlist', false); FirstTour.tick();
      const alone = document.querySelectorAll('dialog.tour').length;
      document.querySelector('[data-menu-toggle="hdr-settings-menu"]').click(); document.querySelector('[data-tour-open]').click();
      return [alone, document.querySelectorAll('dialog.tour').length];
    });
    assert.deepStrictEqual(r, [0, 1]);
  } finally { await ctx.close(); }
});
