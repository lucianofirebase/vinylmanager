/**
 * Vinyl Stock Manager • Carrito de Discogs (js/infrastructure/discogs-cart.js)
 * El botón "Añadir al carrito" de Discogs es un enlace: /sell/cart/?add=<id de la oferta> (y ?remove= para
 * sacarla; verificado en 2026-12 con la sesión de discogs.com). Se pide por la pestaña de Discogs
 * (fetchThroughTab, con la sesión del navegador), de a una oferta y con una pausa, como haría una persona.
 * La compra no se hace acá: al terminar se abre el carrito en Discogs y la persona revisa y paga.
 *
 * pickListings(listings, releaseIds?) → la copia más barata de cada disco (un vendedor puede tener dos del mismo),
 *                                       opcionalmente solo de esos discos.
 * bestCopies(listings, releaseIds?) → lo mismo, pero las ofertas enteras.
 * releasesOf(listings)    → los discos (release ids) de esas ofertas, sin repetir.
 * releasesWithoutId(listings, releaseIds) → los discos sin ninguna oferta con id (leídos antes de que se
 *                                       reconocieran los enlaces "/es/sell/item/…"): hay que volver a leerlos.
 * addListings(ids, opts)  → { status: 'ok'|'login'|'error', added: [ids], failed: [ids] }
 *                           opts.onProgress(i, total) antes de cada uno; opts.onItem(id, ok) después.
 * removeListings(ids, opts) → { status, removed, failed }: saca esas ofertas. Una cuenta como sacada solo si Discogs
 *                           devuelve el carrito y ya no está. opts.onProgress(i, total) antes de cada una.
 * Qué ya está en el carrito (para no volver a agregarlo; se guarda en localStorage, CART_MEMORY_DAYS):
 * addedIds(storage)        → Set de ids de oferta
 * rememberAdded(ids)       suma los que se agregaron
 * readCart(opts)           → { status: 'ok'|'login'|'error', ids, orders } leyendo la página del carrito de Discogs
 *                            (cada oferta del carrito tiene su enlace "?remove=<id>"); con 'ok' se puede
 *                            reemplazar lo recordado: replaceAdded(ids). orders: pedido por tienda con el envío
 *                            exacto (js/domain/cart-orders.js); country: el país de envío de la cuenta (Discogs
 *                            calcula el carrito para esa dirección).
 */
(function (global) {
  'use strict';

  const CART_URL = 'https://www.discogs.com/sell/cart/';
  const PAUSE_MS = 1200;
  const CART_MEMORY_KEY = 'vsm_cart_added';
  const CART_MEMORY_DAYS = 14;

  const listingIdOf = (l) => {
    const m = String((l && l.listingId) || '').match(/^(\d+)/);
    return m ? m[1] : null;
  };

  function releasesOf(listings) {
    return [...new Set((listings || []).filter(l => l && l.releaseId != null).map(l => String(l.releaseId)))];
  }

  // La copia más barata con id de cada disco.
  function bestCopies(listings, releaseIds) {
    const only = releaseIds ? new Set(releaseIds.map(String)) : null;
    const best = new Map();
    (listings || []).forEach(l => {
      const id = listingIdOf(l);
      if (!id || l.releaseId == null) return;
      const key = String(l.releaseId);
      if (only && !only.has(key)) return;
      const prev = best.get(key);
      if (!prev || (Number(l.priceVal) || 0) < (Number(prev.priceVal) || 0)) best.set(key, l);
    });
    return [...best.values()];
  }

  const pickListings = (listings, releaseIds) => bestCopies(listings, releaseIds).map(listingIdOf);

  function releasesWithoutId(listings, releaseIds) {
    const withId = new Set((listings || []).filter(l => l && listingIdOf(l)).map(l => String(l.releaseId)));
    return (releaseIds || []).map(String).filter(id => !withId.has(id));
  }

  // Con sesión, la página tiene el enlace para salir: un carrito vacío no se confunde con la página de ingreso.
  const looksLikeLogin = (html) => !/\/logout\b/i.test(html) && /name=["']?password|\/login\?|id=["']?login/i.test(html) && !/sell\/cart\/\?remove=/i.test(html);

  async function addListings(ids, opts = {}) {
    const fetchText = opts.fetchText || global.fetchThroughTab;
    const pause = opts.pause != null ? opts.pause : PAUSE_MS;
    const wait = opts.wait || (ms => new Promise(res => setTimeout(res, ms)));
    const added = [];
    const failed = [];
    for (let i = 0; i < ids.length; i++) {
      const id = String(ids[i]);
      if (opts.onProgress) opts.onProgress(i, ids.length);
      try {
        const html = String(await fetchText(`${CART_URL}?add=${encodeURIComponent(id)}`) || '');
        if (html.includes(`?remove=${id}`)) added.push(id);
        else if (looksLikeLogin(html)) return { status: 'login', added, failed: failed.concat(ids.slice(i).map(String)) };
        else failed.push(id); // vendida, reservada o propia: Discogs no la agregó
      } catch (e) {
        failed.push(id);
      }
      if (opts.onItem) opts.onItem(id, added[added.length - 1] === id);
      if (i < ids.length - 1 && pause > 0) await wait(pause);
    }
    if (opts.onProgress) opts.onProgress(ids.length, ids.length);
    return { status: added.length ? 'ok' : 'error', added, failed };
  }

  // Una página casi vacía es un error, no un carrito vacío.
  const isCartPage = (html) => html.length >= 2000 || /sell\/cart/i.test(html);

  async function removeListings(ids, opts = {}) {
    const fetchText = opts.fetchText || global.fetchThroughTab;
    const pause = opts.pause != null ? opts.pause : PAUSE_MS;
    const wait = opts.wait || (ms => new Promise(res => setTimeout(res, ms)));
    const removed = [];
    const failed = [];
    for (let i = 0; i < ids.length; i++) {
      const id = String(ids[i]);
      if (opts.onProgress) opts.onProgress(i, ids.length);
      try {
        const html = String(await fetchText(`${CART_URL}?remove=${encodeURIComponent(id)}`) || '');
        if (looksLikeLogin(html)) return { status: 'login', removed, failed: failed.concat(ids.slice(i).map(String)) };
        if (isCartPage(html) && !new RegExp(`\\?remove=${id}(?!\\d)`).test(html)) removed.push(id);
        else failed.push(id);
      } catch (e) {
        failed.push(id);
      }
      if (i < ids.length - 1 && pause > 0) await wait(pause);
    }
    return { status: removed.length ? 'ok' : 'error', removed, failed };
  }

  const storageOf = (storage) => storage || (typeof global.localStorage !== 'undefined' ? global.localStorage : null);

  // { id: fecha en ms }; lo de más de CART_MEMORY_DAYS se olvida (el carrito de Discogs no se sincronizó desde entonces).
  function loadMemory(storage) {
    const st = storageOf(storage);
    if (!st) return {};
    try {
      const raw = JSON.parse(st.getItem(CART_MEMORY_KEY) || '{}');
      const limit = Date.now() - CART_MEMORY_DAYS * 864e5;
      return Object.fromEntries(Object.entries(raw).filter(([, at]) => Number(at) > limit));
    } catch (e) { return {}; }
  }
  function saveMemory(memory, storage) {
    const st = storageOf(storage);
    if (st) try { st.setItem(CART_MEMORY_KEY, JSON.stringify(memory)); } catch (e) {}
  }
  function addedIds(storage) { return new Set(Object.keys(loadMemory(storage))); }
  function rememberAdded(ids, storage) {
    const memory = loadMemory(storage);
    (ids || []).forEach(id => { if (id) memory[String(id)] = Date.now(); });
    saveMemory(memory, storage);
  }
  function replaceAdded(ids, storage) {
    const now = Date.now();
    saveMemory(Object.fromEntries((ids || []).map(id => [String(id), now])), storage);
  }

  async function readCart(opts = {}) {
    const fetchText = opts.fetchText || global.fetchThroughTab;
    try {
      const html = String(await fetchText(CART_URL) || '');
      if (looksLikeLogin(html)) return { status: 'login', ids: [], orders: [] };
      if (!isCartPage(html)) return { status: 'error', ids: [], orders: [] };
      const orders = global.CartOrders ? global.CartOrders.parseCartOrders(html) : [];
      const account = global.DiscogsAccountCountry;
      const country = account ? (account.remember(html) || account.remembered()) : '';
      return { status: 'ok', ids: [...new Set([...html.matchAll(/sell\/cart\/\?remove=(\d+)/g)].map(m => m[1]))], orders, country };
    } catch (e) {
      return { status: 'error', ids: [], orders: [] };
    }
  }

  const DiscogsCart = { CART_URL, CART_MEMORY_KEY, listingIdOf, addedIds, rememberAdded, replaceAdded, readCart, bestCopies, pickListings, releasesOf, releasesWithoutId, addListings, removeListings };
  global.DiscogsCart = DiscogsCart;
  if (typeof module !== 'undefined' && module.exports) module.exports = DiscogsCart;
})(typeof window !== 'undefined' ? window : globalThis);
