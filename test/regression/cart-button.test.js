/**
 * "Al carrito": las opciones de compra y cada vendedor tienen un botón que agrega a tu carrito de Discogs la
 * copia más barata de cada disco (/sell/cart/?add=<id>). El progreso va en un panel flotante (cart-progress-panel.js)
 * que no bloquea la app y, al terminar, ofrece abrir el carrito (no lo abre solo).
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('botón Al carrito', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      filterRating.value = '0'; filterHasShipping.checked = false; filterMinMatches.value = '1'; filterMinCondition.value = 'any'; filterCountry.value = 'all';
      document.getElementById('buyer-country').value = 'Uruguay';
      state.wants = [1, 2, 3, 4].map(id => ({ id, title: 'Disco ' + id, artist: 'Banda' }));
      const l = (releaseId, listingId, sellerName, priceVal) => ({ releaseId, listingId, sellerName, sellerId: sellerName.length, shipsFrom: 'Germany', currency: 'EUR', priceVal, shippingVal: 5, rating: 100, ratingCount: 50, mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', thresholds: {} });
      state.allListings = [l(1, '101', 'tiendaA', 10), l(1, '102', 'tiendaA', 8), l(2, '201', 'tiendaA', 9), l(3, '301', 'tiendaA', 7), l(4, '401', 'tiendaB', 5)];
      groupListingsBySeller();
      navigateToView('results-sellers', false);
      renderResults();
      // Discogs simulado: ?add=<id> lo suma al carrito; la página del carrito lista lo que hay (como la real,
      // larga y con un enlace ?remove= por oferta). Después de agregar, la app lee el carrito.
      window.fakeCart = new Set();
      window.fakeDiscogs = (u) => {
        const add = String(u).match(/[?&]add=(\d+)/);
        if (add) { fakeCart.add(add[1]); return `<a href="/sell/cart/?remove=${add[1]}">x</a>`; }
        return '<html>' + ' '.repeat(2500) + [...fakeCart].map(id => `<a href="/sell/cart/?remove=${id}">x</a>`).join('') + '</html>';
      };
    });
    await ctx.page.waitForTimeout(300);
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('cada vendedor y las opciones de compra tienen el botón, con la copia más barata de cada disco', async () => {
    const r = await ctx.page.evaluate(() => ({
      seller: document.querySelector('#seller-card-tiendaA [data-action="add-to-cart"]')?.dataset.cartReleases,
      smart: [...document.querySelectorAll('#smart-purchase-card [data-action="add-to-cart"]')].map(b => b.dataset.cartReleases)
    }));
    assert.strictEqual(r.seller.split(',').sort().join(','), '1,2,3');
    assert.ok(r.smart.length >= 1);
  });

  test('al tocarlo agrega cada oferta, el panel muestra el resultado y abre el carrito solo si se pide', async () => {
    const r = await ctx.page.evaluate(async () => {
      const asked = [];
      const opened = [];
      window.fetchThroughTab = async (u) => { if (/add=/.test(u)) asked.push(u); await new Promise(r => setTimeout(r, 50)); return fakeDiscogs(u); };
      chrome.tabs = Object.assign(chrome.tabs || {}, { create: (o) => opened.push(o.url) });
      const btn = document.querySelector('#seller-card-tiendaA [data-action="add-to-cart"]');
      btn.click();
      const during = btn.disabled;
      await new Promise(r => setTimeout(r, 20));
      const panel = document.querySelector('.cart-panel');
      const progress = panel && { title: panel.querySelector('.cart-panel__title').textContent, count: panel.querySelector('.cart-panel__count').textContent, now: panel.querySelector('.cart-panel__now-title').textContent, spinning: btn.querySelector('.material-symbols-outlined').classList.contains('is-spinning') };
      await new Promise(res => { const t = setInterval(() => { if (!btn.disabled) { clearInterval(t); res(); } }, 100); });
      await new Promise(r => setTimeout(r, 800));
      const done = document.querySelector('.cart-panel.is-done');
      const result = done && { title: done.querySelector('.cart-panel__title').textContent, text: done.querySelector('.cart-panel__now-title').textContent, slabs: done.querySelectorAll('.cp-slab').length, openedBefore: opened.length };
      done.querySelector('.cart-panel__actions [data-cp="open"]').click();
      await new Promise(r => setTimeout(r, 400));
      return { during, progress, result, panelGone: !document.querySelector('.cart-panel'), iconBack: btn.querySelector('.material-symbols-outlined').textContent.trim(), asked: asked.map(u => u.split('=')[1]).sort(), opened };
    });
    assert.strictEqual(r.during, true);
    assert.deepStrictEqual(r.progress, { title: 'Agregando discos de tiendaA a tu carrito de Discogs', count: 'Disco 1 de 3…', now: 'Disco 1', spinning: true });
    assert.deepStrictEqual(r.result, { title: '¡Listo! 3 discos en tu carrito', text: 'Agregamos 3 discos de tiendaA a tu carrito de Discogs.', slabs: 3, openedBefore: 0 });
    assert.strictEqual(r.panelGone, true, '"Abrir carrito" cierra el panel');
    assert.strictEqual(r.iconBack, 'add_shopping_cart');
    assert.deepStrictEqual(r.asked, ['102', '201', '301']);
    assert.deepStrictEqual(r.opened, ['https://www.discogs.com/sell/cart/']);
  });

  test('"Ya en el carrito" abre el carrito y no agrega nada', async () => {
    const r = await ctx.page.evaluate(() => {
      const real = { open: openDiscogsCart, add: DiscogsCart.addListings };
      let opened = 0, added = 0;
      openDiscogsCart = () => { opened++; };
      DiscogsCart.addListings = async () => { added++; return { status: 'ok', added: [], failed: [] }; };
      document.querySelector('.btn-add-to-cart.is-in-cart').click();
      openDiscogsCart = real.open; DiscogsCart.addListings = real.add;
      return { opened, added };
    });
    assert.deepStrictEqual(r, { opened: 1, added: 0 });
  });

  test('lo agregado queda como "Ya en el carrito", también en las opciones de compra', async () => {
    const r = await ctx.page.evaluate(() => {
      const seller = document.querySelector('#seller-card-tiendaA [data-action="add-to-cart"]');
      const smart = [...document.querySelectorAll('#smart-purchase-card [data-action="add-to-cart"]')].find(b => b.dataset.seller === 'tiendaA');
      return { seller: { disabled: seller.disabled, inCart: seller.classList.contains('is-in-cart'), label: seller.querySelector('.btn-add-to-cart__label').textContent }, smart: smart && { disabled: smart.disabled, text: smart.querySelector('.btn-add-to-cart__label').textContent } };
    });
    assert.deepStrictEqual(r.seller, { disabled: false, inCart: true, label: 'Ya en el carrito' });
    assert.deepStrictEqual(r.smart, { disabled: false, text: 'Ya en el carrito' });
  });

  test('si en Discogs sacaste algo del carrito, el botón vuelve a habilitarse (y agrega solo lo que falta)', async () => {
    const r = await ctx.page.evaluate(() => {
      DiscogsCart.replaceAdded(['102', '201']); // el carrito real ya no tiene el 301
      refreshCartButtons();
      const btn = document.querySelector('#seller-card-tiendaA [data-action="add-to-cart"]');
      return { disabled: btn.disabled, releases: btn.dataset.cartReleases, label: btn.querySelector('.btn-add-to-cart__label').textContent, note: document.querySelector('#seller-card-tiendaA [data-cart-note]').textContent };
    });
    // Dice cuántos ya están: el botón solo con "(1)" no dejaba ver que el resto ya estaba en el carrito.
    assert.deepStrictEqual(r, { disabled: false, releases: '3', label: 'Agregar el que falta', note: 'En tu carrito: 2 discos' });
  });

  test('sin sesión de discogs.com avisa y no abre el carrito', async () => {
    const r = await ctx.page.evaluate(async () => {
      const opened = [];
      window.fetchThroughTab = async () => '<form action="/login"><input name="password"></form>';
      chrome.tabs.create = (o) => opened.push(o.url);
      document.querySelector('.toast-container')?.replaceChildren();
      const btn = document.querySelector('#seller-card-tiendaB [data-action="add-to-cart"]');
      btn.click();
      await new Promise(res => setTimeout(res, 300));
      return { opened, toast: document.querySelector('.toast-container')?.textContent || '', panel: !!document.querySelector('.cart-panel.is-in') };
    });
    assert.deepStrictEqual(r.opened, []);
    assert.match(r.toast, /sesión de discogs\.com/);
    assert.strictEqual(r.panel, false, 'sin sesión el panel se cierra y queda el aviso');
  });

  test('las ofertas sin id (análisis viejo) se vuelven a leer antes de agregar: entran todas', async () => {
    const r = await ctx.page.evaluate(async () => {
      localStorage.removeItem(DiscogsCart.CART_MEMORY_KEY);
      // tiendaA con un disco leído antes del arreglo de "/es/sell/item/": sin id.
      state.allListings = state.allListings.map(l => l.releaseId === 3 ? { ...l, listingId: '' } : l);
      groupListingsBySeller();
      renderResults();
      await new Promise(res => setTimeout(res, 200));
      const reread = [];
      window.rescanReleases = async (items, onProgress) => {
        reread.push(...items.map(w => w.id));
        state.allListings = state.allListings.map(l => l.releaseId === 3 ? { ...l, listingId: '399' } : l);
        groupListingsBySeller();
        if (onProgress) onProgress(items.length, items.length);
        return items.length;
      };
      const asked = [];
      window.fetchThroughTab = async (u) => { if (/add=/.test(u)) asked.push(u.split('=')[1]); return fakeDiscogs(u); };
      chrome.tabs.create = () => {};
      document.querySelector('.toast-container')?.replaceChildren();
      const btn = document.querySelector('#seller-card-tiendaA [data-action="add-to-cart"]');
      btn.click();
      await new Promise(res => setTimeout(res, 4500));
      return { reread, asked: asked.sort(), result: document.querySelector('.cart-panel.is-done .cart-panel__now-title')?.textContent || '' };
    });
    assert.deepStrictEqual(r.reread, [3]);
    assert.deepStrictEqual(r.asked, ['102', '201', '399']);
    assert.match(r.result, /Agregamos 3 discos de tiendaA/);
  });

  test('el panel no bloquea la app: se minimiza a una pastilla y se vuelve a abrir', async () => {
    const r = await ctx.page.evaluate(async () => {
      let release;
      window.fetchThroughTab = (u) => /add=/.test(u) ? new Promise(res => { release = () => res(fakeDiscogs(u)); }) : Promise.resolve(fakeDiscogs(u));
      document.querySelector('#seller-card-tiendaB [data-action="add-to-cart"]').click();
      await new Promise(res => setTimeout(res, 100));
      const panel = document.querySelector('.cart-panel');
      panel.querySelector('[data-cp="min"]').click();
      const pill = panel.querySelector('.cart-panel__pill');
      const min = { pill: getComputedStyle(pill).display, card: getComputedStyle(panel.querySelector('.cart-panel__card')).display, text: pill.textContent.trim(), width: panel.getBoundingClientRect().width };
      // La app sigue respondiendo debajo: el panel no tapa la pantalla.
      const covers = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2).closest('.cart-panel');
      pill.click();
      const expanded = getComputedStyle(panel.querySelector('.cart-panel__card')).display;
      release();
      await new Promise(res => setTimeout(res, 900));
      return { min, covers: !!covers, expanded, done: panel.classList.contains('is-done') };
    });
    assert.deepStrictEqual(r.min.pill, 'inline-flex');
    assert.strictEqual(r.min.card, 'none');
    assert.match(r.min.text, /Carrito 1\/1/);
    assert.ok(r.min.width < 260, 'la pastilla es chica');
    assert.strictEqual(r.covers, false);
    assert.strictEqual(r.expanded, 'block');
    assert.strictEqual(r.done, true);
  });
});
