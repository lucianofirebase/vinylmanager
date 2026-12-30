/**
 * Tienda abierta: columnas disco, estado y precio; el título se lee entero, se escucha desde la tapa y el envío aparece una
 * sola vez, al pie, diciendo si es estimado o exacto. Se mira la pantalla dibujada, con datos simulados.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('tienda abierta', () => {
  let ctx, page;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    page = ctx.page;
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.evaluate(() => {
      window.LONG = 'Trabalho De Conclusão De Curso: Música Para Dançar Em Casas Vacías Durante El Invierno';
      window.verifyDisplayedSellersAsp = () => {}; window.realLoadPolicies = window.loadSellerShippingPolicies; window.loadSellerShippingPolicies = async () => {}; window.syncCartOnce = () => {};
      window.getReleaseDetails = async () => null; window.getApplePreviews = async () => [];
      window.showInspectorSalesHistory = () => {}; window.checkSalesHistory = async () => ({ status: 'ok' });
      window.toasts = []; window.showToast = (msg, type) => { toasts.push([msg, type]); };
      document.getElementById('buyer-country').value = 'Uruguay';
      state.displayCurrency = 'USD'; appStore.setState({ displayCurrency: 'USD' });
      const L = (over) => ({ sellerName: 'una', shipsFrom: 'Germany', currency: 'USD', priceVal: 30, shippingVal: 12, mediaCondition: 'Very Good Plus (VG+)', sleeveCondition: 'Near Mint (NM or M-)', rating: 99.5, ratingCount: 10, thresholds: {}, ...over });
      window.offers = [L({ releaseId: 1, listingId: '11' }), L({ releaseId: 2, listingId: '21', priceVal: 10, sleeveCondition: null }), L({ releaseId: 3, listingId: '31', priceVal: 20, mediaCondition: 'Mint (M)' }),
        L({ sellerName: 'sola', releaseId: 2, listingId: '22', priceVal: 40 })];
      state.wants = [{ id: 1, title: LONG, artist: 'Alfred & Compañía', year: 1971, label: 'Impulse!', catno: 'AS-9203' }, { id: 2, title: 'Dos <b>', artist: 'Dúo', year: 1980, isPriority: true }, { id: 3, title: 'Tres', artist: 'Trío' }];
      window.reset = (list = offers) => {
        closeQuickInspector(); excludedRecords.clear(); state.sellerSort = new Map(); toasts.length = 0;
        filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'any'; filterHasShipping.checked = false; filterSearchRelease.value = '';
        state.allListings = list; groupListingsBySeller(); navigateToView('results-sellers', false); renderResults(); flushSellerCards(); expandSellerCard('una');
      };
      window.$ = (id) => document.getElementById(id);
      window.clean = (el) => el ? el.textContent.replace(/\s+/g, ' ').trim() : null;
      window.card = (name = 'una') => $('seller-card-' + name);
      window.rows = (name) => [...card(name).querySelectorAll('.seller-listing-row')];
      window.rowOf = (id) => rows().find(r => r.querySelector(`[data-include-record="${id}"]`));
      window.foot = (name) => [...card(name).querySelectorAll('.shop-foot > *')].map(clean);
      window.usd = (n) => formatPrice(n, 'USD');
      window.wait = (ms) => new Promise(r => setTimeout(r, ms));
      reset();
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('el título se lee entero, con artista y año debajo', async () => {
    const r = await page.evaluate(() => {
      const row = rowOf(1), title = row.querySelector('.shop-row__title');
      return { title: clean(title), cut: getComputedStyle(title).overflow !== 'visible' || getComputedStyle(title).webkitLineClamp !== 'none' || title.getBoundingClientRect().height < 40, size: parseFloat(getComputedStyle(title).fontSize),
        by: clean(row.querySelector('.shop-row__by')), noYear: clean(rowOf(3).querySelector('.shop-row__by')), hostile: clean(rowOf(2).querySelector('.shop-row__title')) };
    });
    assert.strictEqual(r.title, await page.evaluate(() => LONG));
    assert.strictEqual(r.cut, false);
    assert.ok(r.size >= 16, String(r.size));
    assert.deepStrictEqual([r.by, r.noYear], ['Alfred & Compañía, 1971', 'Trío']);
    assert.match(r.hostile, /Dos <b>$/);
  });

  test('tres columnas: disco, estado y precio; el estado con palabras y "sin dato" si falta', async () => {
    const r = await page.evaluate(() => ({
      head: [...card().querySelectorAll('.shop-rows__head button')].map(clean),
      state: [1, 2, 3].map(id => clean(rowOf(id).querySelector('.shop-row__grades'))),
      price: [1, 2].map(id => clean(rowOf(id).querySelector('.shop-row__price'))), tip: rowOf(1).querySelector('.shop-row__grades [data-tooltip]').dataset.tooltip,
      favorites: rows().map(x => x.querySelectorAll('[aria-label="Favorito"]').length)
    }));
    assert.deepStrictEqual(r.head, ['Disco', 'Estado', 'Precio']);
    assert.deepStrictEqual(r.state, ['Disco VG+ Funda NM', 'Disco VG+ Funda sin dato', 'Disco M Funda NM']);
    assert.deepStrictEqual(r.price, ['$30.00', '$10.00']);
    assert.match(r.tip, /^Very Good Plus\. /);
    assert.deepStrictEqual(r.favorites.reduce((a, b) => a + b), 1);
  });

  test('el botón de escuchar es la tapa; el título abre el detalle de esa copia', async () => {
    const r = await page.evaluate(async () => {
      const cover = rowOf(1).querySelector('[data-preview-release]').getBoundingClientRect();
      let out;
      rowOf(1).querySelector('[data-preview-release]').click(); await wait(80);
      const afterPlay = [$('quick-inspector-modal').style.display === 'flex', Boolean($('preview-player'))];
      const title = rowOf(3).querySelector('.shop-row__title');
      title.click(); await wait(50);
      out = { cover: [cover.width, cover.height], afterPlay, tag: title.tagName, opened: [$('quick-inspector-modal').style.display, clean($('inspector-release-title')), clean($('inspector-item-price'))] };
      closeQuickInspector();
      return out;
    });
    assert.ok(r.cover[0] >= 56 && r.cover[1] >= 56, String(r.cover));
    assert.deepStrictEqual(r.afterPlay, [false, true]);
    assert.strictEqual(r.tag, 'BUTTON');
    assert.deepStrictEqual(r.opened, ['flex', 'Tres', '$20.00']);
  });

  test('el envío se detalla solo al pie, con el mismo total que arriba', async () => {
    const r = await page.evaluate(() => {
      reset();
      const s = state.groupedSellers.find(x => x.name === 'una'), ship = calculateSellerShipping(s, s.listings);
      const d = $('details-una');
      return { foot: foot(), want: ['3 discos', usd(60), 'Envío a Uruguay, todos juntos', '≈ $' + Math.round(ship), 'Total', '≈ $' + Math.round(60 + ship)], total: clean(card().querySelector('.shop-cost strong')),
        struck: [...d.querySelectorAll('*')].filter(e => getComputedStyle(e).textDecorationLine.includes('line-through')).length, perRow: rows().some(x => /env[ií]o|lote/i.test(x.textContent)) };
    });
    assert.deepStrictEqual(r.foot.slice(0, 6), r.want);
    assert.match(r.foot[6], /^El envío es estimado.*exacto\.$/);
    assert.strictEqual(r.total, r.want[5]);
    assert.deepStrictEqual([r.struck, r.perRow], [0, false]);
  });

  test('si el envío es exacto o gratis, no lleva "≈" y dice por qué', async () => {
    const r = await page.evaluate(() => {
      reset(); expandSellerCard('sola');
      const out = { single: foot('sola') };
      CartExact.setOrders([{ seller: 'una', items: ['11', '21', '31'].map((id, i) => ({ id, listingId: id, price: [30, 10, 20][i] })), currency: 'USD', subtotal: 60, shipping: 23.4, tax: 0, total: 83.4, method: 'Correo', methods: [{ amount: 23.4, selected: true }] }], 'Uruguay');
      out.exact = foot(); CartExact.setOrders([], 'Uruguay');
      reset(offers.map(l => ({ ...l, isDirectFree: true, shippingVal: 0 }))); out.free = foot();
      reset();
      return out;
    });
    assert.deepStrictEqual(r.single.slice(0, 6), ['1 disco', '$40.00', 'Envío a Uruguay', '$12.00', 'Total', '$52.00']);
    assert.match(r.single[6], /Discogs/);
    assert.deepStrictEqual(r.exact.slice(3, 6), ['$23.40', 'Total', '$83.40']);
    assert.match(r.exact[6], /exacto.*Correo/);
    assert.deepStrictEqual(r.free.slice(3, 6), ['Gratis', 'Total', '$60.00']);
  });

  test('cada disco que ya está en tu carrito lo dice, lo hayas abierto desde donde lo hayas abierto, y se actualiza sin redibujar', async () => {
    const r = await page.evaluate(() => {
      const tag = (id) => { const e = rowOf(id).querySelector('.shop-row__cart'); return e && e.checkVisibility() ? clean(e) : null; };
      const see = () => [1, 2, 3].map(tag), cart = (...ids) => { DiscogsCart.replaceAdded(ids); refreshCartButtons(); };
      cart(); reset([...offers, { ...offers[2], listingId: '39', priceVal: 90 }]); // del disco 3 hay dos copias: se ve la barata
      const out = { none: see(), copies: rows().length };
      const row = rowOf(1); cart('11', '22', '39'); out.some = see(); out.same = row === rowOf(1);
      renderResults(); flushSellerCards(); out.redrawn = see(); out.other = clean(card('sola').querySelector('.shop-row__cart'));
      cart('21'); out.moved = see();
      rowOf(2).classList.add('is-budget-pick'); out.pick = tag(2); // ahí la marca del presupuesto ya dice "En tu carrito"
      out.size = parseFloat(getComputedStyle(rowOf(2).querySelector('.shop-row__cart')).fontSize);
      cart(); out.empty = see(); reset();
      return out;
    });
    const other = r.copies === 3 ? 'Otra copia en tu carrito' : null;
    assert.deepStrictEqual(r, { none: [null, null, null], copies: r.copies, some: ['En tu carrito', null, other], same: true, redrawn: ['En tu carrito', null, other], other: 'En tu carrito', moved: [null, 'En tu carrito', null], pick: null, size: r.size, empty: [null, null, null] });
    assert.strictEqual(r.copies, 3);
    assert.ok(r.size >= 14, String(r.size));
  });

  test('el pie solo afirma lo que se sabe: envío de la tabla, gratis sin llegar al monto, tabla en cero y tienda que no envía', async () => {
    const r = await page.evaluate(() => {
      const table = (price, over) => ({ status: 'success', country: 'Uruguay', shipsToCountry: true, currency: 'USD', methods: [{ name: 'Correo', type: 'item', ranges: [{ max: 0, price }], price }], ...over });
      const real = window.resolveSellerShippingPolicy, compute = window.calculateSellerShipping;
      const see = (policy, list, shipping) => {
        window.resolveSellerShippingPolicy = (s) => s.name === 'una' ? policy : real(s, 'Uruguay');
        window.calculateSellerShipping = (s, ls) => s.name === 'una' && shipping != null ? shipping : compute(s, ls);
        reset(list); const out = foot();
        window.resolveSellerShippingPolicy = real; window.calculateSellerShipping = compute;
        return out;
      };
      const one = [offers[0]], direct = offers.map(l => ({ ...l, isDirectFree: true, shippingVal: 0, thresholds: { aspBannerThreshold: { amount: 200, currency: 'USD' } } }));
      const out = { published: see(null, one), table: see(null, one, 10.99), direct: see(null, direct), tableFree: see(null, offers, 0),
        reached: see(null, offers.map(l => ({ ...l, thresholds: { aspBannerThreshold: { amount: 50, currency: 'USD' } } }))), noShips: see({ status: 'not_shippable', country: 'Uruguay', shipsToCountry: false }, offers) };
      reset();
      return out;
    });
    assert.strictEqual(r.published[3], '$12.00');
    assert.match(r.published[6], /publica la oferta/);
    assert.strictEqual(r.table[3], '≈ $11', 'es la tabla de la tienda, no el envío publicado');
    assert.match(r.table[6], /^El envío es estimado/);
    assert.strictEqual(r.direct[3], 'Gratis');
    assert.match(r.direct[6], /publica estos discos con envío gratis/, 'con 60 no se llega a los 200');
    assert.match(r.tableFree[6], /Confirmalo en el carrito/);
    assert.match(r.reached[6], /^Llegás al monto/);
    assert.deepStrictEqual(r.noShips, ['3 discos', '$60.00', 'No envía a Uruguay']);
  });

  test('si después de dibujar se sabe que la tienda no envía, el pie cambia aunque no filtres por envío', async () => {
    const r = await page.evaluate(async () => {
      reset(offers.map(l => l.sellerName === 'una' ? { ...l, sellerId: 7 } : l));
      const before = foot().length, service = window.getShippingPolicyService;
      let read = null; // como el servicio real: lo leído queda guardado
      window.getShippingPolicyService = () => ({ getFromCache: () => read, getSellerShippingPolicy: async () => (read = { status: 'not_shippable', country: 'Uruguay', shipsToCountry: false }) });
      await realLoadPolicies([state.groupedSellers.find(s => s.name === 'una')], 'Uruguay');
      for (let i = 0; i < 60 && foot().length === before; i++) await wait(50);
      window.getShippingPolicyService = service;
      const out = [before, foot()];
      reset(); return out;
    });
    assert.deepStrictEqual(r, [7, ['3 discos', '$60.00', 'No envía a Uruguay']]);
  });

  test('en angosto, la marca "En tu presupuesto" no tapa el precio', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    const gap = await page.evaluate(() => {
      reset(); const row = rowOf(1); row.classList.add('is-budget-pick'); row.dataset.budgetLabel = 'En tu presupuesto';
      const mark = parseFloat(getComputedStyle(row, '::before').height), price = row.querySelector('.shop-row__price b').getBoundingClientRect().top - row.getBoundingClientRect().top;
      reset(); return [price, mark];
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    assert.ok(gap[1] > 0 && gap[0] >= gap[1], String(gap));
  });

  test('al desmarcar un disco cambia el pie; sin ninguno marcado no inventa un envío gratis', async () => {
    const r = await page.evaluate(() => {
      reset();
      const box = (id) => rowOf(id).querySelector('input');
      box(1).click(); const one = foot();
      box(2).click(); box(3).click(); const none = foot();
      const dim = getComputedStyle(rowOf(1).querySelector('.shop-row__title')).opacity + getComputedStyle(rowOf(1).children[2]).opacity;
      reset();
      return { one, none, dim };
    });
    assert.deepStrictEqual(r.one.slice(0, 2), ['2 discos 1 disco sin marcar', '$30.00']);
    assert.deepStrictEqual(r.none, ['3 discos sin marcar']);
    assert.match(r.dim, /0\.45/);
  });

  test('ordenar: marca la columna, conserva el foco y las filas siguen abriendo el detalle', async () => {
    const r = await page.evaluate(async () => {
      reset();
      const col = (c) => card().querySelector(`.btn-sort-col[data-col="${c}"]`);
      const prices = () => rows().map(x => clean(x.querySelector('.shop-row__price')));
      col('price').focus(); col('price').click(); const up = prices();
      const focus = [document.activeElement === col('price'), col('price').getAttribute('aria-pressed'), col('title').getAttribute('aria-pressed')];
      col('price').click(); const down = prices();
      rows()[0].querySelector('.shop-row__title').click(); await wait(50);
      const opened = clean($('inspector-item-price')); const shown = $('quick-inspector-modal').style.display;
      const cols = [...card().querySelectorAll('.btn-sort-col')].map(b => b.dataset.col);
      reset();
      return { up, down, focus, opened, shown, cols };
    });
    assert.deepStrictEqual([r.up, r.down], [['$10.00', '$20.00', '$30.00'], ['$30.00', '$20.00', '$10.00']]);
    assert.deepStrictEqual(r.focus, [true, 'true', 'false']);
    assert.deepStrictEqual([r.shown, r.opened], ['flex', '$30.00']);
    assert.deepStrictEqual(r.cols, ['title', 'condition', 'price']);
  });

  test('si lo buscado es el sello, que en la fila no está, se muestra', async () => {
    const r = await page.evaluate(() => { reset(); filterSearchRelease.value = 'as-9203'; renderResults(); flushSellerCards(); const out = [clean(rowOf(1).querySelector('.shop-row__by')), clean(rowOf(1).querySelector('mark'))]; reset(); return out; });
    assert.deepStrictEqual(r, ['Alfred & Compañía, 1971, Impulse! AS-9203', 'AS-9203']);
  });

  test('"Actualizar este disco" está en el detalle: vuelve a leerlo y muestra lo nuevo; si la copia ya no está, lo dice', async () => {
    const r = await page.evaluate(async () => {
      reset();
      const real = window.rescanReleases, asked = [];
      const answer = (list) => { window.rescanReleases = async (items) => { asked.push(items.map(w => w.id)); state.allListings = list; groupListingsBySeller(); renderResults(); return items.length; }; };
      const press = async () => { $('inspector-refresh').click(); await wait(60); };
      openQuickInspector('una', 3, '31');
      const out = { label: clean($('inspector-refresh')), inRow: card().querySelectorAll('.btn-rescan-release, .seller-listing-row a').length };
      answer(offers.map(l => l.listingId === '31' ? { ...l, priceVal: 25 } : l)); await press();
      out.price = clean($('inspector-item-price')); out.quiet = toasts.filter(x => x[1] === 'warning').length; out.again = [clean($('inspector-refresh')), $('inspector-refresh').disabled];
      answer(offers.filter(l => l.listingId !== '31')); await press();
      out.gone = [$('inspector-copy').hidden, toasts.filter(x => x[1] === 'warning').map(x => x[0])];
      toasts.length = 0; state.allListings = offers; groupListingsBySeller(); openQuickInspector('una', 2, '21');
      answer(offers.filter(l => l.listingId !== '21')); await press();
      out.other = [clean($('inspector-seller-name')), toasts.filter(x => x[1] === 'warning').map(x => x[0])];
      out.asked = asked; window.rescanReleases = real; reset();
      return out;
    });
    assert.deepStrictEqual([r.label, r.inRow], ['Actualizar este disco', 0]);
    assert.deepStrictEqual([r.price, r.quiet, r.again], ['$25.00', 0, ['Actualizar este disco', false]]);
    assert.deepStrictEqual(r.gone, [true, ['La copia que veías ya no está a la venta.']]);
    assert.deepStrictEqual(r.other, ['sola', ['La copia que veías ya no está a la venta. Ahora ves otra.']]);
    assert.deepStrictEqual(r.asked, [[3], [3], [2]]);
  });

  test('todo lo que se lee va en 14 px o más y nada se sale, también en angosto y con varias páginas', async () => {
    await page.evaluate(() => {
      const more = Array.from({ length: 23 }, (_, i) => ({ ...offers[0], releaseId: 100 + i, listingId: String(1000 + i) }));
      state.wants = [...state.wants, ...more.map(l => ({ id: l.releaseId, title: LONG, artist: 'Alguien', year: 1990 }))];
      reset([...offers, ...more]);
    });
    const look = () => page.evaluate(() => {
      const d = $('details-una'), w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT), small = new Set();
      while (w.nextNode()) { const e = w.currentNode.parentElement; if (w.currentNode.textContent.trim() && e.offsetParent && !e.closest('.material-symbols-outlined') && parseFloat(getComputedStyle(e).fontSize) < 14) small.add(e.className || e.tagName); }
      const box = card().getBoundingClientRect(), shown = rows().filter(x => x.offsetParent);
      return { small: [...small], out: [...d.querySelectorAll('*')].filter(e => e.offsetParent && e.getBoundingClientRect().right > box.right + 1).length, shown: shown.length, pages: clean(d.querySelector('.seller-pagination')).includes('1–10'),
        apart: shown.every(x => x.querySelector('.shop-row__title').getBoundingClientRect().right <= x.querySelector('.shop-row__price').getBoundingClientRect().left + 1), foot: Boolean(d.querySelector('.shop-foot').offsetParent) };
    });
    const ok = { small: [], out: 0, shown: 10, pages: true, apart: true, foot: true };
    assert.deepStrictEqual(await look(), ok);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.deepStrictEqual(await look(), ok);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.evaluate(() => { state.wants = state.wants.slice(0, 3); reset(); });
  });

  test('las etiquetas ("Bajó…", precio frente a las ventas) y un precio largo no aplastan el título ni se cortan', async () => {
    await page.evaluate(() => {
      window.realTag = scanChangeTagHTML; window.realBadge = salesBadgeSlot;
      window.scanChangeTagHTML = () => '<span class="scan-tag scan-tag--drop">Bajó, estaba $U 1.200.158</span>';
      window.salesBadgeSlot = () => '<span class="sales-badge-slot"><span class="sales-badge sales-badge--high">+128% vs ventas</span></span>';
      state.displayCurrency = 'UYU'; appStore.setState({ displayCurrency: 'UYU' });
      reset(offers.map(l => ({ ...l, priceVal: 480 })));
    });
    const look = () => page.evaluate(() => {
      const row = rowOf(1), box = (e) => e.getBoundingClientRect(), price = row.querySelector('.shop-row__price b'), end = box(row).right;
      return { title: box(row.querySelector('.shop-row__title')).width >= 130, fits: [...row.querySelectorAll('.scan-tag, .sales-badge, .shop-row__price b')].every(e => box(e).right <= end - 10 && e.scrollWidth <= e.clientWidth + 1 || e === price && box(e).right <= end - 10),
        apart: box(price).left >= box(row.querySelector('.shop-row__title')).right - 1 && (innerWidth < 700 || box(price).left >= box(row.querySelector('.shop-row__grades')).right - 1), oneLine: box(price).height < 30,
        small: [...row.querySelectorAll('.scan-tag, .sales-badge')].filter(e => parseFloat(getComputedStyle(e).fontSize) < 14).length };
    });
    const ok = { title: true, fits: true, apart: true, oneLine: true, small: 0 };
    const wide = await look();
    await page.setViewportSize({ width: 390, height: 844 });
    const narrow = await look();
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.evaluate(() => { window.scanChangeTagHTML = realTag; window.salesBadgeSlot = realBadge; state.displayCurrency = 'USD'; appStore.setState({ displayCurrency: 'USD' }); reset(); });
    assert.deepStrictEqual([wide, narrow], [ok, ok]);
  });

  test('en inglés también', async () => {
    const r = await page.evaluate(async () => {
      I18n.setLanguage('en'); await wait(50); reset();
      const out = { head: [...card().querySelectorAll('.shop-rows__head button')].map(clean), grades: clean(rowOf(2).querySelector('.shop-row__grades')), foot: foot() };
      openQuickInspector('una', 1, '11'); out.refresh = clean($('inspector-refresh')); closeQuickInspector();
      I18n.setLanguage('es'); await wait(50); reset();
      return out;
    });
    assert.deepStrictEqual(r.head, ['Record', 'Condition', 'Price']);
    assert.strictEqual(r.grades, 'Record VG+ Sleeve no data');
    assert.deepStrictEqual([r.foot[0], r.foot[2], r.foot[4]], ['3 records', 'Shipping to Uruguay, all together', 'Total']);
    assert.match(r.foot[6], /estimated/);
    assert.strictEqual(r.refresh, 'Update this record');
    assert.deepStrictEqual(ctx.errors, []);
  });
});
