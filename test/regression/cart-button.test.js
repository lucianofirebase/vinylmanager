/**
 * "Al carrito": las opciones de compra y cada vendedor tienen un botón que agrega a tu carrito de Discogs la
 * copia más barata de cada disco (/sell/cart/?add=<id>) y después abre el carrito.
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

  test('al tocarlo agrega cada oferta, avisa y abre el carrito', async () => {
    const r = await ctx.page.evaluate(async () => {
      const asked = [];
      const opened = [];
      window.fetchThroughTab = async (u) => { asked.push(u); await new Promise(r => setTimeout(r, 50)); return `<a href="/sell/cart/?remove=${u.split('=')[1]}">x</a>`; };
      chrome.tabs = Object.assign(chrome.tabs || {}, { create: (o) => opened.push(o.url) });
      const btn = document.querySelector('#seller-card-tiendaA [data-action="add-to-cart"]');
      btn.click();
      const during = btn.disabled;
      await new Promise(r => setTimeout(r, 20));
      const card = document.querySelector('.cart-progress');
      const progress = card && { title: card.querySelector('.cart-progress__title').textContent, count: card.querySelector('.cart-progress__count').textContent, spinning: btn.querySelector('.material-symbols-outlined').classList.contains('is-spinning') };
      await new Promise(res => { const t = setInterval(() => { if (!btn.disabled) { clearInterval(t); res(); } }, 100); });
      await new Promise(r => setTimeout(r, 400));
      return { during, progress, progressGone: !document.querySelector('.cart-progress'), iconBack: btn.querySelector('.material-symbols-outlined').textContent.trim(), asked: asked.map(u => u.split('=')[1]).sort(), opened, toast: document.querySelector('.toast-container')?.textContent || '' };
    });
    assert.strictEqual(r.during, true);
    assert.deepStrictEqual(r.progress, { title: 'Agregando discos de tiendaA a tu carrito de Discogs', count: 'Disco 1 de 3…', spinning: true });
    assert.strictEqual(r.progressGone, true, 'el progreso queda en pantalla al terminar');
    assert.strictEqual(r.iconBack, 'add_shopping_cart');
    assert.deepStrictEqual(r.asked, ['102', '201', '301']);
    assert.deepStrictEqual(r.opened, ['https://www.discogs.com/sell/cart/']);
    assert.match(r.toast, /Agregamos 3 discos de tiendaA/);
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
      return { opened, toast: document.querySelector('.toast-container')?.textContent || '' };
    });
    assert.deepStrictEqual(r.opened, []);
    assert.match(r.toast, /sesión de discogs\.com/);
  });

  test('las ofertas sin id (análisis viejo) se vuelven a leer antes de agregar: entran todas', async () => {
    const r = await ctx.page.evaluate(async () => {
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
      window.fetchThroughTab = async (u) => { asked.push(u.split('=')[1]); return `<a href="/sell/cart/?remove=${u.split('=')[1]}">x</a>`; };
      chrome.tabs.create = () => {};
      document.querySelector('.toast-container')?.replaceChildren();
      const btn = document.querySelector('#seller-card-tiendaA [data-action="add-to-cart"]');
      btn.click();
      await new Promise(res => setTimeout(res, 4500));
      return { reread, asked: asked.sort(), toast: document.querySelector('.toast-container')?.textContent || '' };
    });
    assert.deepStrictEqual(r.reread, [3]);
    assert.deepStrictEqual(r.asked, ['102', '201', '399']);
    assert.match(r.toast, /Agregamos 3 discos de tiendaA/);
  });
});
