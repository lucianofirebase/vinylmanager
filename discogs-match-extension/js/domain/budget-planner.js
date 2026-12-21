/**
 * Vinyl Stock Manager • Compras dentro de un presupuesto (js/domain/budget-planner.js)
 * "Quiero gastar hasta $U 8.000": arma las mejores compras que entran, con el envío incluido.
 * Lógica pura (sin DOM); la interfaz está en js/ui/budget-planner-ui.js.
 *
 * BudgetPlanner.plan({ sellers, favorites, budgetUSD, priority, maxSellers, shippingOf, rateOf, dealOf, limit })
 *   sellers     [{ name, currency, listings: [{ releaseId, priceVal, currency }] }] (las que pasan los filtros)
 *   favorites   ids de los discos marcados con ★
 *   priority    'count' (más discos) | 'favorites' (★ primero) | 'deals' (más baratos que lo que se vendieron)
 *   maxSellers  1 (una tienda por opción) o hasta 3 (combinar tiendas; cada una suma su envío)
 *   shippingOf(seller, listings) → envío en la moneda del vendedor (ShippingEngine)
 *   rateOf(code) → USD por unidad de esa moneda
 *   dealOf(listing, priceUSD) → diferencia con la mediana de ventas (−0.2 = 20 % más barato) o null
 * → hasta `limit` planes, el mejor primero:
 *   { stores: [{ seller, listings, subtotalUSD, shippingUSD, totalUSD }], count, favorites, totalUSD, savingsUSD,
 *     netSavingsUSD }
 *   savingsUSD: lo que ahorrás en el precio de los discos frente a lo que se vendieron.
 *   netSavingsUSD: ese ahorro menos el envío extra por combinar tiendas (todos los envíos menos el más caro, que
 *   pagarías igual comprando en una sola). "Mejores precios" ordena por este: combinar solo gana si lo que
 *   ahorrás en los discos de la otra tienda supera su envío.
 *
 * Las opciones llevan cada una otra tienda principal, para que no sean casi la misma compra.
 * Si alguna compra llega al envío gratis (todas sus tiendas con envío 0) y no quedó entre las opciones, la mejor
 * de esas reemplaza a la última: el envío gratis no cuenta en "Mejores precios" (ahorro frente a ventas) y quedaba
 * afuera (supermegarecords, 10 discos sin envío con $U 9.500, cuarta por $3 de ahorro). freeShipping la marca.
 *
 * Cómo elige: por cada combinación de tiendas recorre los discos en el orden de la prioridad (el más barato
 * primero, o los ★, o los de mejor precio frente a las ventas) y agrega cada uno a la tienda donde menos suma al
 * total (precio + lo que cambia el envío), mientras el total no pase el presupuesto. Las combinaciones salen de
 * las COMBO_POOL tiendas con más discos, para que el cálculo sea instantáneo.
 */
(function (global) {
  'use strict';

  const COMBO_POOL = 10;
  const DEAL_THRESHOLD = -0.15; // como SalesHistory.DEAL_THRESHOLD: 15 % o más por debajo de la mediana

  // La copia más barata de cada disco en una tienda, con su precio en USD.
  function itemsOf(seller, rateOf, dealOf) {
    const best = new Map();
    (seller.listings || []).forEach(l => {
      if (!l || l.releaseId == null) return;
      const priceUSD = (Number(l.priceVal) || 0) * (rateOf(l.currency || seller.currency) || 1);
      const key = String(l.releaseId);
      const prev = best.get(key);
      if (!prev || priceUSD < prev.priceUSD) best.set(key, { releaseId: key, listing: l, seller, priceUSD });
    });
    best.forEach(item => { item.deal = dealOf ? dealOf(item.listing, item.priceUSD) : null; });
    return best;
  }

  // Orden en que se intentan agregar los discos según la prioridad elegida.
  function orderFor(priority, favorites) {
    const fav = (it) => (favorites.has(it.releaseId) ? 0 : 1);
    const deal = (it) => (typeof it.deal === 'number' ? it.deal : 1);
    if (priority === 'favorites') return (a, b) => fav(a) - fav(b) || a.priceUSD - b.priceUSD;
    if (priority === 'deals') return (a, b) => deal(a) - deal(b) || a.priceUSD - b.priceUSD;
    return (a, b) => a.priceUSD - b.priceUSD;
  }

  // Comparación de planes: positivo si `a` es mejor que `b`.
  function better(priority, a, b) {
    const keys = priority === 'favorites' ? ['favorites', 'count'] : priority === 'deals' ? ['netSavingsUSD', 'count'] : ['count'];
    for (const k of keys) {
      const d = (a[k] || 0) - (b[k] || 0);
      if (Math.abs(d) > 1e-9) return d;
    }
    return b.totalUSD - a.totalUSD;
  }

  function fill(combo, ctx) {
    const { budgetUSD, shippingOf, rateOf, favorites, order } = ctx;
    // Cada disco con sus opciones dentro de la combinación (una por tienda que lo tiene).
    const byRelease = new Map();
    combo.forEach(({ items }) => items.forEach(it => {
      if (!byRelease.has(it.releaseId)) byRelease.set(it.releaseId, []);
      byRelease.get(it.releaseId).push(it);
    }));
    const releases = [...byRelease.values()].map(opts => opts.slice().sort((a, b) => a.priceUSD - b.priceUSD));
    releases.sort((a, b) => order(a[0], b[0]));

    const chosen = new Map(combo.map(({ seller }) => [seller, []]));
    const shipUSD = (seller, list) => (list.length ? (Number(shippingOf(seller, list)) || 0) * (rateOf(seller.currency) || 1) : 0);
    const storeCost = new Map(combo.map(({ seller }) => [seller, 0]));
    let total = 0;

    releases.forEach(opts => {
      let pick = null;
      opts.forEach(it => {
        const list = chosen.get(it.seller).map(x => x.listing).concat(it.listing);
        const subtotal = chosen.get(it.seller).reduce((s, x) => s + x.priceUSD, 0) + it.priceUSD;
        const cost = subtotal + shipUSD(it.seller, list);
        const delta = cost - storeCost.get(it.seller);
        if (total + delta <= budgetUSD + 1e-9 && (!pick || delta < pick.delta)) pick = { it, cost, delta };
      });
      if (!pick) return;
      chosen.get(pick.it.seller).push(pick.it);
      storeCost.set(pick.it.seller, pick.cost);
      total += pick.delta;
    });

    const stores = [];
    let count = 0, favs = 0, savings = 0;
    chosen.forEach((items, seller) => {
      if (!items.length) return;
      const subtotalUSD = items.reduce((s, x) => s + x.priceUSD, 0);
      stores.push({ seller, listings: items.map(x => x.listing), subtotalUSD, shippingUSD: storeCost.get(seller) - subtotalUSD, totalUSD: storeCost.get(seller) });
      items.forEach(x => {
        count++;
        if (favorites.has(x.releaseId)) favs++;
        if (typeof x.deal === 'number' && x.deal <= DEAL_THRESHOLD) savings += x.priceUSD / (1 + x.deal) - x.priceUSD;
      });
    });
    // Una tienda sin discos convierte la combinación en otra más chica, que ya se evalúa sola.
    if (stores.length !== combo.length || count === 0) return null;
    stores.sort((a, b) => b.listings.length - a.listings.length);
    const shippings = stores.map(s => s.shippingUSD);
    const extraShippingUSD = shippings.reduce((s, x) => s + x, 0) - Math.max(...shippings);
    const freeShipping = shippings.every(x => x < 0.005);
    return { stores, count, favorites: favs, totalUSD: total, savingsUSD: savings, netSavingsUSD: savings - extraShippingUSD, freeShipping };
  }

  function combinations(arr, k, start = 0, prefix = [], out = []) {
    if (prefix.length === k) { out.push(prefix); return out; }
    for (let i = start; i < arr.length; i++) combinations(arr, k, i + 1, prefix.concat(arr[i]), out);
    return out;
  }

  function plan({ sellers, favorites = [], budgetUSD, priority = 'count', maxSellers = 1, shippingOf, rateOf, dealOf, limit = 3 }) {
    if (!(budgetUSD > 0) || !Array.isArray(sellers) || !sellers.length) return [];
    rateOf = rateOf || (() => 1);
    const favSet = new Set((favorites || []).map(String));
    const stores = sellers
      .map(seller => ({ seller, items: [...itemsOf(seller, rateOf, dealOf).values()] }))
      .filter(s => s.items.length);
    const ctx = { budgetUSD, shippingOf, rateOf, favorites: favSet, order: orderFor(priority, favSet) };

    const combos = stores.map(s => [s]);
    if (maxSellers > 1) {
      const pool = stores.slice().sort((a, b) => b.items.length - a.items.length).slice(0, COMBO_POOL);
      for (let k = 2; k <= Math.min(maxSellers, 3); k++) combos.push(...combinations(pool, k));
    }
    const plans = combos.map(c => fill(c, ctx)).filter(Boolean);
    plans.sort((a, b) => better(priority, b, a));
    // Opciones variadas: cada una con otra tienda principal (la que pone más discos); si no alcanzan, se completa.
    const picked = [];
    const leads = new Set();
    plans.forEach(p => {
      if (picked.length < limit && !leads.has(p.stores[0].seller)) { leads.add(p.stores[0].seller); picked.push(p); }
    });
    plans.forEach(p => { if (picked.length < limit && !picked.includes(p)) picked.push(p); });
    picked.sort((a, b) => better(priority, b, a));
    const bestFree = plans.find(p => p.freeShipping);
    if (bestFree && limit > 0 && !picked.some(p => p.freeShipping)) {
      if (picked.length >= limit) picked.pop();
      picked.push(bestFree);
    }
    return picked;
  }

  // Lo mínimo que cuesta un disco con su envío: para decir "con menos de esto no entra nada".
  function cheapestEntryUSD({ sellers, shippingOf, rateOf }) {
    rateOf = rateOf || (() => 1);
    let min = Infinity;
    (sellers || []).forEach(seller => itemsOf(seller, rateOf, null).forEach(it => {
      const cost = it.priceUSD + (Number(shippingOf(seller, [it.listing])) || 0) * (rateOf(seller.currency) || 1);
      if (cost < min) min = cost;
    }));
    return isFinite(min) ? min : null;
  }

  // "8.000" / "8,000" / "$U 8.000" → 8000; "12.5" o "12,50" → 12.5 (decimales solo con 1 o 2 cifras).
  function parseAmount(text) {
    const t = String(text || '').replace(/[^\d.,]/g, '');
    if (!t) return null;
    const dec = t.match(/^(.*)[.,](\d{1,2})$/);
    const n = dec ? parseFloat(dec[1].replace(/[.,]/g, '') + '.' + dec[2]) : parseFloat(t.replace(/[.,]/g, ''));
    return isFinite(n) && n > 0 ? n : null;
  }

  const BudgetPlanner = { plan, cheapestEntryUSD, parseAmount, COMBO_POOL };
  global.BudgetPlanner = BudgetPlanner;
  if (typeof module !== 'undefined' && module.exports) module.exports = BudgetPlanner;
})(typeof window !== 'undefined' ? window : globalThis);
