/**
 * Vinyl Stock Manager • Carrito de Discogs (js/infrastructure/discogs-cart.js)
 * El botón "Añadir al carrito" de Discogs es un enlace: /sell/cart/?add=<id de la oferta> (y ?remove= para
 * sacarla; verificado en 2026-12 con la sesión de discogs.com). Se pide por la pestaña de Discogs
 * (fetchThroughTab, con la sesión del navegador), de a una oferta y con una pausa, como haría una persona.
 * La compra no se hace acá: al terminar se abre el carrito en Discogs y la persona revisa y paga.
 *
 * pickListings(listings, releaseIds?) → la copia más barata de cada disco (un vendedor puede tener dos del mismo),
 *                                       opcionalmente solo de esos discos.
 * releasesOf(listings)    → los discos (release ids) de esas ofertas, sin repetir.
 * releasesWithoutId(listings, releaseIds) → los discos sin ninguna oferta con id (leídos antes de que se
 *                                       reconocieran los enlaces "/es/sell/item/…"): hay que volver a leerlos.
 * addListings(ids, opts)  → { status: 'ok'|'login'|'error', added: [ids], failed: [ids] }
 */
(function (global) {
  'use strict';

  const CART_URL = 'https://www.discogs.com/sell/cart/';
  const PAUSE_MS = 1200;

  const listingIdOf = (l) => {
    const m = String((l && l.listingId) || '').match(/^(\d+)/);
    return m ? m[1] : null;
  };

  function releasesOf(listings) {
    return [...new Set((listings || []).filter(l => l && l.releaseId != null).map(l => String(l.releaseId)))];
  }

  function pickListings(listings, releaseIds) {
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
    return [...best.values()].map(listingIdOf);
  }

  function releasesWithoutId(listings, releaseIds) {
    const withId = new Set((listings || []).filter(l => l && listingIdOf(l)).map(l => String(l.releaseId)));
    return (releaseIds || []).map(String).filter(id => !withId.has(id));
  }

  const looksLikeLogin = (html) => /name=["']?password|\/login\?|id=["']?login/i.test(html) && !/sell\/cart\/\?remove=/i.test(html);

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
      if (i < ids.length - 1 && pause > 0) await wait(pause);
    }
    if (opts.onProgress) opts.onProgress(ids.length, ids.length);
    return { status: added.length ? 'ok' : 'error', added, failed };
  }

  const DiscogsCart = { CART_URL, pickListings, releasesOf, releasesWithoutId, addListings };
  global.DiscogsCart = DiscogsCart;
  if (typeof module !== 'undefined' && module.exports) module.exports = DiscogsCart;
})(typeof window !== 'undefined' ? window : globalThis);
