/**
 * Detalle de un disco: el disco primero (nombre entero, precio, envío y tienda a la vista), sin recuadros dentro de
 * recuadros, y el video siempre a mano mientras se baja a leer. Se mira la pantalla dibujada, con datos simulados.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('detalle de un disco', () => {
  let ctx, page;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    page = ctx.page;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => {
      const LONG = 'Trabalho De Conclusão De Curso: Música Para Dançar Em Casas Vacías Durante El Invierno';
      const songs = ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco', 'Seis', 'Siete', 'Ocho', 'Nueve', 'Diez', 'Once', 'Doce'];
      const video = (n, title) => ({ uri: 'https://youtu.be/AAAAAAAAA' + String(n).padStart(2, '0'), title, duration: 200 });
      const tracklist = songs.map((title, i) => ({ position: 'A' + (i + 1), title, duration: '3:20', type_: 'track' }));
      const DATA = {
        1: { genres: ['Jazz'], styles: ['Modal', 'Free <b>'], tracklist, videos: [video(1, 'Artista - Uno'), video(2, 'Artista - Dos')] },
        2: { genres: [], styles: [], tracklist, videos: [video(3, 'Disco entero')] },
        4: { genres: [], styles: [], tracklist, videos: songs.map((s, i) => video(20 + i, 'Disco entero, versión ' + i)) },
        3: { genres: ['Rock'], styles: [], tracklist, videos: [] }
      };
      window.getReleaseDetails = async (id) => DATA[id] || null;
      window.getApplePreviews = async () => [];
      window.buildYouTubeEmbedUrl = (id) => 'about:blank#' + id;
      window.showInspectorSalesHistory = () => { document.getElementById('inspector-sales-history').hidden = false; };
      document.getElementById('buyer-country').value = 'Uruguay';
      state.displayCurrency = 'USD'; appStore.setState({ displayCurrency: 'USD' });
      const L = (over) => ({ releaseId: 1, sellerName: 'cara', shipsFrom: 'Germany', currency: 'USD', priceVal: 90, shippingVal: null, mediaCondition: 'Very Good Plus (VG+)', sleeveCondition: 'Near Mint (NM or M-)', rating: 97, ratingCount: 10, thresholds: {}, listingId: '11', ...over });
      window.offers = [L(), L({ sellerName: 'barata', priceVal: 20, listingId: '12' }), L({ sellerName: 'lejana', priceVal: 10, listingId: '13' }), L({ releaseId: 2, listingId: '21' }), L({ releaseId: 3, listingId: '31' })];
      state.wants = [1, 2, 3, 4, 9].map(id => ({ id, title: id === 1 ? LONG : 'Disco ' + id, artist: 'Artista', year: 1971, formats: 'LP, Album', label: 'Sello', catno: 'S-1' }));
      state.allListings = offers; groupListingsBySeller();
      const far = state.groupedSellers.find(s => s.name === 'lejana');
      far.aspChecked = true;
      far.shippingPolicy = { status: 'success', country: 'Uruguay', currency: 'USD', shipsToCountry: false, methods: [] };
      window.$ = (id) => document.getElementById(id);
      window.box = (el) => { const r = (typeof el === 'string' ? document.querySelector(el) : el).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
      window.look = async (...args) => { closeQuickInspector(); openQuickInspector(...args); await new Promise(r => setTimeout(r, 350)); };
      window.scroller = () => document.querySelector('#quick-inspector-modal .record__body');
      window.clean = (el) => el.textContent.replace(/\s+/g, ' ').trim();
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('arriba va el disco, con su nombre entero; nada de títulos de sección técnicos', async () => {
    const r = await page.evaluate(async () => {
      await look('cara', 1, '11');
      const title = $('inspector-release-title');
      return { title: title.textContent, cut: title.scrollWidth > title.clientWidth + 1, size: parseFloat(getComputedStyle(title).fontSize), meta: clean($('inspector-release-meta')), genres: clean($('inspector-genres-container')),
        named: document.querySelector('#quick-inspector-modal [role="dialog"]').getAttribute('aria-labelledby'), text: document.querySelector('#quick-inspector-modal .modal-content').innerText };
    });
    assert.match(r.title, /Durante El Invierno$/);
    assert.strictEqual(r.cut, false);
    assert.ok(r.size >= 26, String(r.size));
    assert.strictEqual(r.meta, '1971, LP, Album, Sello S-1');
    assert.strictEqual(r.genres, 'Jazz, Modal, Free <b>');
    assert.strictEqual(r.named, 'inspector-release-title');
    assert.doesNotMatch(r.text, /Evaluación|Goldmine|Stream|Pista actual|Discogs audio|↗|•|·/);
  });

  test('sin abrir ni bajar nada se ven el precio, el envío, la tienda, el botón y el estado', async () => {
    const r = await page.evaluate(async () => {
      await look('cara', 1, '11');
      const seen = ['inspector-item-price', 'inspector-seller-name', 'inspector-cart', 'inspector-media-grade', 'inspector-sleeve-grade'].map(id => box($(id)).bottom < box(scroller()).bottom);
      const order = ['inspector-release-title', 'inspector-item-price', 'inspector-media-grade', 'inspector-comments-box', 'inspector-tracklist', 'inspector-sellers', 'inspector-sales-history'].map(id => box($(id)).top);
      return { seen, order, sorted: [...order].sort((a, b) => a - b), price: $('inspector-item-price').textContent, ship: clean($('inspector-item-ship')), row: clean([...document.querySelectorAll('.sellers-box__row')].find(x => /cara/.test(x.textContent)).querySelector('.sellers-box__cost span')),
        shop: clean($('inspector-seller-name')) + clean($('inspector-seller-meta')), media: clean($('inspector-media-grade')), sleeve: clean($('inspector-sleeve-grade')), offer: $('inspector-btn-discogs-offer').href };
    });
    assert.deepStrictEqual(r.seen, [true, true, true, true, true]);
    assert.deepStrictEqual(r.order, r.sorted);
    assert.strictEqual(r.price, '$90.00');
    // El mismo envío que dice "Quién lo vende", con "≈" si es estimado.
    const cost = r.row.split(' + ')[1];
    assert.match(cost, /^≈ \$[\d.]+ de envío$/);
    assert.strictEqual(r.ship, 'más ' + cost);
    assert.strictEqual(r.shop, 'cara, Alemania. 97% de 10 calificaciones.');
    assert.deepStrictEqual([r.media, r.sleeve], ['VG+', 'NM']);
    assert.match(r.offer, /sell\/item\/11/);
  });

  test('el botón agrega esa copia, no otra más barata; si ya está, lo dice', async () => {
    const r = await page.evaluate(async () => {
      await look('cara', 1, '11');
      const btn = () => document.querySelector('#inspector-cart button');
      const out = { label: clean(btn().querySelector('.btn-add-to-cart__label')), ids: btn().dataset.cartIds, seller: btn().dataset.seller };
      DiscogsCart.rememberAdded(['11']); refreshCartButtons();
      out.after = clean(btn().querySelector('.btn-add-to-cart__label'));
      DiscogsCart.replaceAdded([]); refreshCartButtons();
      out.back = clean(btn().querySelector('.btn-add-to-cart__label'));
      return out;
    });
    assert.deepStrictEqual(r, { label: 'Agregar al carrito', ids: '1:11', seller: 'cara', after: 'Ya en el carrito', back: 'Agregar al carrito' });
  });

  test('nunca agrega otra copia que la que se ve: sin número de oferta no hay botón, y si ya no está, no se cambia por otra', async () => {
    const r = await page.evaluate(async () => {
      const L = (over) => ({ ...offers[0], sellerName: 'doble', ...over });
      const show = async (list, id) => { state.allListings = list; groupListingsBySeller(); await look('doble', 1, id); };
      const buttons = () => [...document.querySelectorAll('#quick-inspector-modal [data-action="add-to-cart"]')].map(b => b.dataset.cartIds);
      const cheap = L({ listingId: '52', priceVal: 20, mediaCondition: 'Very Good (VG)' });
      await show([L({ listingId: null }), cheap], null);
      const out = { price: $('inspector-item-price').textContent, withoutNumber: buttons() };
      await show([L({ listingId: '51' }), cheap], '51');
      out.both = buttons();
      const btn = document.querySelector('#inspector-cart button');
      state.allListings = [cheap]; groupListingsBySeller(); refreshCartButtons(); // mientras lo mirabas, un ↻ no la encontró
      out.kept = buttons()[0];
      out.copies = cartCopies(state.groupedSellers[0], btn, ['1']).map(l => l.listingId);
      state.allListings = offers; groupListingsBySeller();
      const far = state.groupedSellers.find(s => s.name === 'lejana');
      far.aspChecked = true; far.shippingPolicy = { status: 'success', country: 'Uruguay', currency: 'USD', shipsToCountry: false, methods: [] };
      return out;
    });
    assert.strictEqual(r.price, '$20.00');
    assert.deepStrictEqual(r.both.sort(), ['1:51', '1:51', '1:52']);
    assert.deepStrictEqual([r.kept, r.copies], ['1:51', []]);
    assert.deepStrictEqual(r.withoutNumber, ['1:52', '1:52']);
  });

  test('una copia sin número de oferta se puede ver en Discogs, pero no agregar', async () => {
    const r = await page.evaluate(async () => {
      state.allListings = [{ ...offers[0], sellerName: 'sola', listingId: null }, { ...offers[0], sellerName: 'sola', listingId: '62', priceVal: 20, releaseId: 2 }]; groupListingsBySeller();
      await look('sola', 1);
      const out = { price: $('inspector-item-price').textContent, buttons: document.querySelectorAll('#quick-inspector-modal [data-action="add-to-cart"]').length, link: $('inspector-btn-discogs-offer').href };
      state.allListings = offers; groupListingsBySeller();
      const far = state.groupedSellers.find(s => s.name === 'lejana');
      far.aspChecked = true; far.shippingPolicy = { status: 'success', country: 'Uruguay', currency: 'USD', shipsToCountry: false, methods: [] };
      return out;
    });
    assert.deepStrictEqual(r, { price: '$90.00', buttons: 0, link: 'https://www.discogs.com/release/1' });
  });

  test('si la tienda no envía a tu país, lo dice y no ofrece agregarlo', async () => {
    const r = await page.evaluate(async () => { await look('lejana', 1, '13'); return { ship: clean($('inspector-item-ship')), cart: $('inspector-cart').textContent.trim(), offer: Boolean($('inspector-btn-discogs-offer').offsetParent) }; });
    assert.deepStrictEqual(r, { ship: 'No envía a Uruguay', cart: '', offer: true });
  });

  test('al bajar a leer, el video, el volumen y el botón de cerrar siguen a la vista; otro disco arranca desde arriba', async () => {
    const r = await page.evaluate(async () => {
      await look('cara', 1, '11');
      const at = () => ['#inspector-youtube-iframe', '#inspector-volume [role="slider"]', '#btn-close-inspector-modal'].map(sel => Math.round(box(sel).top));
      const before = at(), video = box('#inspector-youtube-iframe');
      scroller().scrollTop = 99999;
      await new Promise(r => setTimeout(r, 50));
      const out = { moved: scroller().scrollTop > 100, before, after: at(), height: Math.round(video.bottom - video.top), sellers: box($('inspector-sellers')).bottom <= innerHeight };
      openQuickInspector('cara', 2, '21');
      return { ...out, top: scroller().scrollTop };
    });
    assert.ok(r.moved && r.sellers);
    assert.deepStrictEqual(r.after, r.before);
    assert.ok(r.height >= 200, 'YouTube pide 200 px de alto como mínimo: ' + r.height);
    assert.strictEqual(r.top, 0);
  });

  test('la lista de videos queda plegada si los temas ya se escuchan desde la suya; si no, abierta; sin videos, no está', async () => {
    const r = await page.evaluate(async () => {
      const videos = () => { const d = $('inspector-videos'); return !d.offsetParent ? (d.open ? 'abierta sin verse' : null) : { open: d.open, label: clean(d.querySelector('summary span')), n: d.querySelectorAll('[data-video-id]').length }; };
      const out = {};
      await look('cara', 1, '11'); out.matched = videos(); out.now = clean($('inspector-now-playing'));
      out.playing = [...document.querySelectorAll('#inspector-tracklist .is-playing .tracklist-box__icon')].map(clean);
      await look('cara', 2, '21'); out.loose = videos();
      await look(null, 4); out.many = videos();
      await look('cara', 3, '31'); out.none = videos(); out.nowNone = clean($('inspector-now-playing')); out.message = clean($('inspector-player-placeholder'));
      InspectorPlayer.playAudio('about:blank#a', 'Tema'); // un adelanto de Apple no se lleva el enlace
      out.youtube = [...document.querySelectorAll('#quick-inspector-modal a[href*="youtube.com/results"]')].filter(a => a.offsetParent).length;
      await look(null, 9); out.failed = videos(); out.failedMessage = clean($('inspector-player-placeholder'));
      return out;
    });
    assert.deepStrictEqual(r.matched, { open: false, label: 'Ver los 2 videos', n: 2 });
    assert.strictEqual(r.now, 'Artista - Uno');
    assert.deepStrictEqual(r.playing, ['graphic_eq']);
    assert.deepStrictEqual(r.loose, { open: false, label: 'Ver el video', n: 1 });
    assert.deepStrictEqual(r.many, { open: true, label: 'Ver los 12 videos', n: 12 });
    assert.deepStrictEqual([r.none, r.nowNone, r.youtube], [null, '', 1]);
    assert.match(r.message, /Este disco no tiene videos/);
    assert.strictEqual(r.failed, null);
    assert.match(r.failedMessage, /No se pudo consultar Discogs/);
  });

  test('con muchos videos y los botones de "Para vos" al pie, el video sigue entero a la vista', async () => {
    const r = await page.evaluate(async () => {
      await look(null, 4);
      const bar = $('inspector-reco');
      bar.dataset.reco = '4'; paintInspectorReco();
      document.querySelector('.record__media').scrollTop = 9999; $('inspector-videos-list').scrollTop = 9999; scroller().scrollTop = 9999;
      await new Promise(r => setTimeout(r, 60));
      const v = box('#inspector-youtube-iframe'), s = box(scroller()), foot = box(bar), out = { open: $('inspector-videos').open, inside: v.top >= s.top && v.bottom <= s.bottom, foot: foot.bottom <= innerHeight && foot.top >= s.bottom - 1 };
      bar.dataset.reco = ''; paintInspectorReco();
      return out;
    });
    assert.deepStrictEqual(r, { open: true, inside: true, foot: true });
  });

  test('todo lo que se lee va en 14 px o más, sin mayúsculas forzadas ni recuadros dentro de recuadros', async () => {
    const r = await page.evaluate(async () => {
      await look('cara', 1, '11');
      const root = document.querySelector('#quick-inspector-modal .modal-content');
      const all = [...root.querySelectorAll('*')].filter(el => el.offsetParent);
      const words = all.filter(el => !el.matches('.material-symbols-outlined, .cursor-help, .shop-tag, .shop-mark, .shop-mark *') && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()));
      const name = (el) => (el.id || el.className) + ': ' + el.textContent.trim().slice(0, 30);
      const framed = (el) => { const s = getComputedStyle(el); return ['Top', 'Right', 'Bottom', 'Left'].every(k => parseFloat(s['border' + k + 'Width']) > 0 && s['border' + k + 'Style'] !== 'none'); };
      return { small: words.filter(el => parseFloat(getComputedStyle(el).fontSize) < 14).map(name), upper: words.filter(el => getComputedStyle(el).textTransform === 'uppercase').map(name),
        frames: all.filter(el => !el.matches('.cursor-help') && framed(el)).map(name) };
    });
    assert.deepStrictEqual(r, { small: [], upper: [], frames: [] });
  });

  test('con el teclado: Escape cierra solo el detalle, sin sacarte de donde estabas', async () => {
    const r = await page.evaluate(async () => {
      closeQuickInspector();
      navigateToView('results-stats', false);
      const opener = document.body.appendChild(Object.assign(document.createElement('button'), { textContent: 'abrir' }));
      const out = {};
      for (const [name, close] of [['escape', () => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))], ['all', () => closeAllModals()]]) {
        opener.focus();
        openQuickInspector('cara', 1, '11');
        close();
        out[name] = [$('quick-inspector-modal').style.display, currentAppView, document.activeElement === opener];
      }
      opener.remove();
      return out;
    });
    assert.deepStrictEqual(r, { escape: ['none', 'results-stats', true], all: ['none', 'results-stats', true] });
  });

  test('con el teclado: Tab da la vuelta adentro, y al agregar al carrito el foco queda en el botón', async () => {
    const first = await page.evaluate(async () => { localStorage.removeItem(DiscogsCart.CART_MEMORY_KEY); await look('cara', 1, '11'); $('btn-close-inspector-modal').focus(); return document.activeElement.id; });
    await page.keyboard.press('Shift+Tab');
    const last = await page.evaluate(() => [$('quick-inspector-modal').contains(document.activeElement), document.activeElement.id]);
    await page.keyboard.press('Tab');
    const again = await page.evaluate(() => document.activeElement.id);
    assert.strictEqual(first, 'btn-close-inspector-modal');
    assert.ok(last[0] && last[1] !== first, JSON.stringify(last));
    assert.strictEqual(again, first);
    const cart = await page.evaluate(async () => {
      const add = DiscogsCart.addListings;
      let asked = null;
      DiscogsCart.addListings = async (ids, o) => { asked = ids; await new Promise(r => setTimeout(r, 80)); ids.forEach(id => o.onItem(id, true)); return { status: 'ok', added: ids, failed: [] }; };
      const btn = document.querySelector('#inspector-cart button');
      btn.focus();
      await addSellerToCart(btn);
      DiscogsCart.addListings = add;
      const out = [asked, clean(document.activeElement.querySelector('.btn-add-to-cart__label') || document.activeElement), $('inspector-cart').contains(document.activeElement)];
      localStorage.removeItem(DiscogsCart.CART_MEMORY_KEY);
      return out;
    });
    assert.deepStrictEqual(cart, [['11'], 'Ya en el carrito', true]);
  });

  test('con el teclado: se entra al detalle, y al cerrarlo se vuelve a donde estabas', async () => {
    const r = await page.evaluate(async () => {
      closeQuickInspector();
      const opener = document.body.appendChild(Object.assign(document.createElement('button'), { textContent: 'abrir' }));
      opener.focus();
      openQuickInspector('cara', 1, '11');
      const inside = $('quick-inspector-modal').contains(document.activeElement);
      closeQuickInspector();
      const back = document.activeElement === opener;
      opener.remove();
      return { inside, back };
    });
    assert.deepStrictEqual(r, { inside: true, back: true });
  });

  test('en una ventana angosta: nada se sale, y el precio va antes que el video', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    const r = await page.evaluate(async () => {
      await look('cara', 1, '11');
      const s = scroller();
      return { wide: s.scrollWidth - s.clientWidth, order: ['#inspector-release-title', '#inspector-item-price', '#inspector-media-grade', '#inspector-youtube-iframe', '#inspector-tracklist', '#inspector-sellers'].map(sel => box(sel).top),
        cart: box('#inspector-cart button').bottom < innerHeight, cover: box('.record__cover').right <= box('#inspector-release-title').left };
    });
    // Con la lista de videos abierta la tapa cambia de tamaño: en angosto, no.
    const many = await page.evaluate(async () => { await look(null, 4); return [$('inspector-videos').open, box('.record__cover').right <= box('#inspector-release-title').left]; });
    assert.deepStrictEqual(many, [true, true]);
    await page.setViewportSize({ width: 1280, height: 800 });
    assert.ok(r.wide <= 0, 'se sale ' + r.wide);
    assert.deepStrictEqual(r.order, [...r.order].sort((a, b) => a - b));
    assert.deepStrictEqual([r.cart, r.cover], [true, true]);
  });

  test('en inglés también', async () => {
    const r = await page.evaluate(async () => {
      I18n.setLanguage('en');
      await look('cara', 1, '11');
      const out = { ship: clean($('inspector-item-ship')), shop: clean($('inspector-seller-name')) + clean($('inspector-seller-meta')), cart: clean(document.querySelector('#inspector-cart .btn-add-to-cart__label')), videos: clean(document.querySelector('#inspector-videos summary span')), tracks: clean(document.querySelector('.tracklist-box__title > span')), close: $('btn-close-inspector-modal').getAttribute('aria-label') };
      I18n.setLanguage('es');
      closeQuickInspector();
      return out;
    });
    assert.match(r.ship, /^plus ≈ \$[\d.]+ shipping$/);
    assert.deepStrictEqual([r.shop, r.cart, r.videos, r.tracks, r.close], ['cara, Germany. 97% from 10 ratings.', 'Add to cart', 'See the 2 videos', 'Tracks', 'Close']);
    assert.deepStrictEqual(ctx.errors, []);
  });
});
