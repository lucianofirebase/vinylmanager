/** Guía de primer uso: una por sección, con pasos que hay que hacer para seguir; se salta y se vuelve a ver desde la rueda. */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const GEAR = '[data-menu-toggle="hdr-settings-menu"]';
const ALL = 'start,results,recos,stats,local';

describe('guía de primer uso', () => {
  let ctx, page;
  before(async () => {
    // La guía sale sola cada 900 ms: acá se la llama a mano, y una prueba aparte mira que salga sola.
    ctx = await openDashboard({ mode: 'extension', firstUse: true, initScript: () => { const real = window.setInterval; window.setInterval = (fn, ms, ...rest) => (ms === 900 ? 0 : real(fn, ms, ...rest)); } });
    page = ctx.page;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => {
      window.verifyDisplayedSellersAsp = () => {}; window.loadSellerShippingPolicies = async () => {}; window.syncCartOnce = () => {};
      window.$ = (id) => document.getElementById(id);
      window.tour = () => {
        const d = document.querySelector('.tour');
        if (!d) return null;
        const text = (s) => { const e = d.querySelector(s); return e && !e.hidden && e.textContent.trim() || null; };
        return { title: text('h2'), count: text('.tour__count'), act: text('.tour__do'), skip: text('[data-tour="skip"]'), next: text('[data-tour="next"]') };
      };
      window.loadList = () => {
        state.wants = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, title: 'Disco ' + (i + 1), artist: 'Banda ' + (i + 1), year: 1990 }));
        state.allListings = []; state.groupedSellers = []; state.isScanning = false;
        navigateToView('wantlist', false);
      };
      window.loadShops = () => {
        purchasePicked.clear(); [...(state.expandedSellers || [])].forEach(collapseSellerCard);
        state.allListings = ['Una', 'Dos', 'Tres'].flatMap((s, k) => state.wants.slice(k).map(w => ({ releaseId: w.id, sellerName: s, priceVal: 10 + w.id, listingId: `${k + 1}${w.id}`, shipsFrom: 'Germany', currency: 'USD', shippingVal: 12, mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 99, ratingCount: 100, thresholds: {} })));
        filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = false;
        groupListingsBySeller(); navigateToView('results-sellers', false); renderResults(); flushSellerCards(); updatePurchasePanel();
      };
      window.again = (seen) => { FirstTour.close(); localStorage.setItem(FirstTour.KEY, seen); closeAllModals(); };
      // Lo señalado queda adentro del marco, y la tarjeta se ve entera sin taparlo.
      window.fits = (sel) => {
        const box = (e) => e.getBoundingClientRect(), card = box(document.querySelector('.tour__card')), spot = box(document.querySelector('.tour__spot')), el = box(document.querySelector(sel));
        return { card: card.left >= 0 && card.top >= 0 && card.right <= innerWidth && card.bottom <= innerHeight,
          spot: spot.left <= Math.max(el.left, 8) && spot.right >= Math.min(el.right - 1, innerWidth - 8) && spot.top <= Math.max(el.top, 8) && spot.bottom >= Math.min(el.bottom, innerHeight - 8),
          apart: card.right <= el.left || card.left >= el.right || card.bottom <= el.top || card.top >= el.bottom };
      };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  const OK = { card: true, spot: true, apart: true };
  const see = () => page.evaluate(() => tour());
  const tick = () => page.evaluate(() => { FirstTour.tick(); return tour(); });
  const settle = () => page.waitForTimeout(400);
  const reaches = (title) => page.waitForFunction((x) => document.querySelector('.tour h2')?.textContent === x, title, { timeout: 4000 });
  const stored = () => page.evaluate(() => localStorage.getItem(FirstTour.KEY));
  const next = () => page.click('[data-tour="next"]');
  // Un clic en ese lugar de la pantalla, lo reciba quien lo reciba.
  const poke = async (sel) => {
    const [x, y] = await page.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
    await page.mouse.click(x, y);
  };

  test('en la pantalla de conectar no aparece nada', async () => {
    assert.strictEqual(await tick(), null);
  });

  test('con la lista recién cargada hay que marcar un favorito, y después inicia el análisis', async () => {
    await page.evaluate(() => loadList());
    assert.deepStrictEqual(await tick(), { title: 'Marcá tus favoritos', count: '1 de 2', act: 'Tocá la estrella de un disco que quieras mucho.', skip: 'Saltar', next: null });
    assert.match(await page.textContent('.tour__text'), /^Son 12 discos\./);
    await settle();
    await poke('#btn-back-to-wizard'); // lo de afuera del marco no responde
    assert.deepStrictEqual([await page.evaluate(() => currentAppView), (await see()).count], ['wantlist', '1 de 2']);
    await page.click('#wants-list-grid .record-star-btn >> nth=2');
    await reaches('Buscá quién los vende');
    assert.deepStrictEqual([await page.evaluate(() => state.wants.filter(w => w.isPriority).length), (await see()).next], [1, 'Iniciar análisis']);
    await settle();
    assert.deepStrictEqual(await page.evaluate(() => fits('#start-scan-btn')), OK);
    await next();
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

  test('en las tiendas hay que abrir una, destildar un disco y sumarla para seguir', async () => {
    assert.strictEqual((await tick()).title, 'Las tiendas que tienen tus discos');
    await settle();
    assert.deepStrictEqual(await page.evaluate(() => fits('#sort-tabs')), OK);
    await next();

    // Sin tocar la tienda no se avanza: no hay "Siguiente" y lo de afuera del marco no responde.
    assert.deepStrictEqual(await see(), { title: 'Abrí una tienda', count: '2 de 8', act: 'Tocá esta tienda para abrirla.', skip: 'Saltar', next: null });
    await settle();
    assert.deepStrictEqual(await page.evaluate(() => fits('#seller-card-Una .shop-head')), OK);
    await poke('#tab-btn-stats');
    await page.waitForTimeout(700);
    assert.deepStrictEqual([await page.evaluate(() => currentAppView), (await see()).count], ['results-sellers', '2 de 8']);
    await page.click('#seller-card-Una .shop-name');
    await reaches('Elegí qué discos contar');

    // De la fila solo responde la casilla; el disco se vuelve a tildar solo al seguir.
    await settle();
    assert.deepStrictEqual(await page.evaluate(() => fits('#seller-card-Una .seller-listing-row')), OK);
    await poke('#seller-card-Una .seller-listing-row .shop-row__title');
    assert.deepStrictEqual([await page.evaluate(() => $('quick-inspector-modal').style.display), (await see()).count], ['none', '3 de 8']);
    const cardAt = () => page.evaluate(() => { const r = document.querySelector('.tour__card').getBoundingClientRect(); return [r.left, r.top]; }), was = await cardAt();
    await page.click('#seller-card-Una .seller-listing-row input');
    await page.waitForFunction(() => /^Cambió el total/.test(document.querySelector('.tour__do').textContent));
    assert.deepStrictEqual(await cardAt(), was, 'la tarjeta no salta de lugar');
    assert.strictEqual(await page.isChecked('#seller-card-Una .seller-listing-row input >> nth=0'), false);
    await reaches('Sumá la tienda a tu compra');
    assert.strictEqual(await page.isChecked('#seller-card-Una .seller-listing-row input >> nth=0'), true);

    await settle();
    assert.deepStrictEqual(await page.evaluate(() => fits('#seller-card-Una [data-pick-shop]')), OK);
    await page.click('#seller-card-Una [data-pick-shop]');
    await reaches('Tu compra, con el envío');
    assert.strictEqual(await page.evaluate(() => purchasePicked.has('Una')), true);
    for (const [title, target] of [['Tu compra, con el envío', '#purchase-panel'], ['Decí cuánto querés gastar', '#budget-planner .budget-bar'], ['Filtrá lo que no te sirve', '#filter-toolbar']]) {
      await settle();
      assert.strictEqual((await see()).title, title);
      const f = await page.evaluate(s => fits(s), target);
      assert.deepStrictEqual([f.card, f.apart], [true, true], target);
      await next();
    }

    // El último paso deja terminar o entrar a una sección, que sigue con su propia guía.
    const last = await see();
    assert.deepStrictEqual(last, { title: 'Las otras secciones', count: '8 de 8', act: 'Tocá una para ver cómo se usa, o terminá acá.', skip: null, next: 'Listo' });
    assert.strictEqual(await stored(), 'start,results');
    await page.click('#tab-btn-stats');
    await page.waitForFunction(() => currentAppView === 'results-stats' && document.querySelector('.tour h2')?.textContent === 'Cuánto de tu lista se consigue', null, { timeout: 4000 });
    assert.strictEqual(await stored(), 'start,results,stats');
    for (const target of ['.st-hero', '#card-cheapest-ranking', '#stats-not-for-sale-card']) {
      await settle();
      assert.strictEqual(await page.evaluate(s => fits(s).card, target), true, target);
      await next();
    }
    assert.strictEqual(await see(), null);
  });

  test('solo con el teclado también se puede hacer entera, y dejar apretado Enter no la atraviesa', async () => {
    await page.evaluate(() => { loadShops(); again('start'); });
    await tick();
    await page.keyboard.down('Enter'); await page.keyboard.down('Enter'); await page.keyboard.down('Enter'); await page.keyboard.up('Enter');
    assert.strictEqual((await see()).count, '2 de 8');
    await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); // de la tienda a "Saltar" y otra vez a la tienda
    await page.keyboard.press('Enter');
    await reaches('Elegí qué discos contar');
    await page.keyboard.press('Space');
    await reaches('Sumá la tienda a tu compra');
    await page.keyboard.press('Enter');
    await reaches('Tu compra, con el envío');
    for (let i = 0; i < 4; i++) await page.keyboard.press('Enter');
    assert.strictEqual(await see(), null);
  });

  test('si la tienda ya estaba abierta y sumada, esos pasos solo explican', async () => {
    await page.evaluate(() => { loadShops(); again('start'); expandSellerCard('Dos'); togglePurchaseShop('Dos'); });
    await tick(); await next();
    assert.deepStrictEqual(await see(), { title: 'Abrí una tienda', count: '2 de 8', act: null, skip: 'Saltar', next: 'Siguiente' });
    await settle();
    assert.deepStrictEqual(await page.evaluate(() => fits('#seller-card-Dos .shop-head')), OK, 'señala la que está abierta');
    await next(); await settle(); await page.click('#seller-card-Dos .seller-listing-row input'); await reaches('Sumá la tienda a tu compra');
    assert.deepStrictEqual([(await see()).next, await page.evaluate(() => purchasePicked.has('Dos'))], ['Siguiente', true]);
    await page.evaluate(() => { FirstTour.close(); purchasePicked.clear(); updatePurchasePanel(); });
  });

  test('si se salta justo después de destildar el disco, queda tildado', async () => {
    await page.evaluate(() => { loadShops(); again('start'); expandSellerCard('Una'); });
    await tick(); await next(); await next(); await settle();
    await page.click('#seller-card-Una .seller-listing-row input');
    await page.waitForFunction(() => /^Cambió el total/.test(document.querySelector('.tour__do').textContent));
    await page.keyboard.press('Escape');
    assert.deepStrictEqual([await see(), await page.isChecked('#seller-card-Una .seller-listing-row input >> nth=0')], [null, true]);
  });

  test('el marco sigue a la lista si se vuelve a dibujar, y la guía se cierra si se va lo que señalaba', async () => {
    await page.evaluate(() => { loadShops(); again('start'); });
    await tick(); await next();
    await page.evaluate(() => { renderResults(); flushSellerCards(); $('sort-tabs').style.marginTop = '60px'; });
    await settle();
    assert.deepStrictEqual(await page.evaluate(() => fits('.seller-card .shop-head')), OK);
    await page.evaluate(() => { $('sort-tabs').style.marginTop = ''; navigateToView('wizard-1', false); });
    await page.waitForFunction(() => !document.querySelector('.tour'), null, { timeout: 4000 });
    await page.evaluate(() => navigateToView('results-sellers', false));
  });

  test('Saltar y Escape la cierran para siempre, en todas las secciones, y dicen dónde volver a verla', async () => {
    for (const leave of [() => page.click('[data-tour="skip"]'), () => page.keyboard.press('Escape')]) {
      await page.evaluate(() => { document.querySelectorAll('.toast, .vsm-toast').forEach(e => e.remove()); again('start'); });
      assert.strictEqual((await tick()).count, '1 de 8');
      await leave();
      assert.strictEqual(await see(), null);
      assert.match(await page.evaluate(() => document.body.innerText), /La guía queda en la ruedita de arriba/);
      assert.deepStrictEqual([await tick(), await stored()], [null, ALL]);
    }
  });

  test('desde la rueda se ve la guía de la sección en la que estás; sin nada para mostrar, no se ofrece', async () => {
    const offered = async () => { await page.click(GEAR); const seen = await page.isVisible('[data-tour-open]'); if (!seen) await page.click(GEAR); return seen; };
    const titleIn = async (tab) => {
      await page.evaluate((x) => switchTab(x, true), tab);
      assert.strictEqual(await offered(), true, tab);
      await page.click('[data-tour-open]');
      const now = await see();
      await page.keyboard.press('Escape');
      assert.strictEqual(await see(), null, tab);
      assert.strictEqual(await page.evaluate(() => document.activeElement.dataset.menuToggle), 'hdr-settings-menu', 'el foco vuelve a la rueda');
      return now.title;
    };
    assert.deepStrictEqual([await titleIn('sellers'), await titleIn('stats'), await titleIn('local')], ['Las tiendas que tienen tus discos', 'Cuánto de tu lista se consigue', 'Compará con una disquería']);
    assert.strictEqual(await titleIn('recos'), 'Las tiendas que tienen tus discos', 'sin cuenta conectada, "Para vos" no tiene qué mostrar');
    await page.click(GEAR);
    const left = await page.evaluate(() => { document.querySelector('[data-tour-open]').click(); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return tour(); });
    assert.strictEqual(left, null, 'un Escape enseguida es para la guía, no para el menú que se está cerrando');
    await page.evaluate(() => { state.isScanning = true; });
    assert.strictEqual(await offered(), false, 'durante un análisis');
    await page.evaluate(() => { state.isScanning = false; const w = state.wants, g = state.groupedSellers; window.back = () => { state.wants = w; state.groupedSellers = g; }; state.wants = []; state.groupedSellers = []; });
    assert.strictEqual(await offered(), false, 'sin lista ni resultados');
    await page.evaluate(() => back());
  });

  test('"Para vos": hay que buscar, espera a que termine y muestra qué hacer con cada disco', async () => {
    await page.evaluate(() => {
      DiscogsOAuth.isConnected = () => true; DiscogsOAuth.getUsername = () => 'yo'; window.markAddedInDiscogs = () => {};
      DiscogsLibrary.wants = async () => state.wants.map(w => ({ ...w, artists: [{ name: w.artist, id: w.id }], labels: [], styles: ['House'] }));
      DiscogsLibrary.collection = async () => [];
      window.findByTaste = () => new Promise(done => { window.finishSearch = () => done({ criteria: recosCriteria(), failed: 0, items: [{ id: 900, title: 'Nuevo', artist: 'Otra Banda', year: 1999, label: 'Sello', catno: 'S1', formats: [], reasons: [], want: 5, have: 3 }] }); });
      again('start,results,stats,local'); switchTab('recos', true);
    });
    const titles = [(await tick()).title];
    await settle(); await next(); titles.push((await see()).title);
    await settle(); await next();
    assert.deepStrictEqual(titles, ['De dónde salen los discos', 'Elegí qué buscar']);
    assert.deepStrictEqual(await see(), { title: 'Buscá recomendaciones', count: '3 de 4', act: 'Tocá "Buscar recomendaciones".', skip: 'Saltar', next: null });
    await settle();
    await page.click('[data-recos-go]');
    await page.waitForFunction(() => window.finishSearch && /Buscando/.test(document.querySelector('.tour__do').textContent), null, { timeout: 4000 });
    assert.strictEqual((await see()).count, '3 de 4');
    await page.evaluate(() => finishSearch());
    await reaches('Escuchá, sumá o descartá');
    await settle();
    assert.deepStrictEqual(await page.evaluate(() => fits('.reco')), OK);
    assert.strictEqual((await see()).next, 'Listo');
    await next();
    assert.deepStrictEqual([await see(), await stored()], [null, 'start,results,stats,local,recos']);
  });

  test('en una ventana angosta y en inglés también entra todo', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(async () => { I18n.setLanguage('en'); await new Promise(r => setTimeout(r, 50)); loadShops(); again('start'); });
    const now = await tick();
    assert.deepStrictEqual(now, { title: 'The shops that have your records', count: `1 of ${now.count.split(' ')[2]}`, act: null, skip: 'Skip', next: 'Next' });
    const fit = async (target) => { await settle(); const r = await page.evaluate(s => fits(s), target); assert.deepStrictEqual([r.card, r.apart], [true, true], target); };
    await fit('#sort-tabs'); await next();
    await fit('#seller-card-Una .shop-head'); await page.click('#seller-card-Una .shop-name'); await reaches('Choose which records count');
    await fit('#seller-card-Una .seller-listing-row'); await page.click('#seller-card-Una .seller-listing-row input'); await reaches('Add the shop to your order');
    await fit('#seller-card-Una [data-pick-shop]'); await page.click('#seller-card-Una [data-pick-shop]'); await reaches('Your order, shipping included');
    await fit('#buy-toggle'); await next();
    await fit('#filter-toolbar'); await next();
    assert.strictEqual((await see()).title, 'The other sections');
    await settle(); await next();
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
    await ctx.page.waitForSelector('.tour__card', { timeout: 5000 });
    assert.match(await ctx.page.textContent('.tour__text'), /^Es 1 disco\./);
    assert.deepStrictEqual(ctx.errors, []);
  } finally { await ctx.close(); }
});

test('quien ya usaba la app no la ve sola, pero la tiene en la rueda', async () => {
  const ctx = await openDashboard({ mode: 'extension', firstUse: true, initScript: () => { localStorage.setItem('buyer_country', 'Uruguay'); } });
  try {
    const r = await ctx.page.evaluate((gear) => {
      state.wants = [{ id: 1, title: 'Disco', artist: 'Banda' }]; navigateToView('wantlist', false); FirstTour.tick();
      const alone = document.querySelectorAll('.tour').length;
      document.querySelector(gear).click(); document.querySelector('[data-tour-open]').click();
      return [alone, document.querySelectorAll('.tour').length];
    }, GEAR);
    assert.deepStrictEqual(r, [0, 1]);
  } finally { await ctx.close(); }
});
