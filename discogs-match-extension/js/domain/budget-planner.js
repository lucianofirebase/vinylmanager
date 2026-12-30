/**
 * Vinyl Stock Manager • Compras dentro de un presupuesto (js/domain/budget-planner.js)
 * "Quiero gastar hasta $U 8.000": arma las mejores compras que entran, con el envío incluido.
 * Lógica pura (sin DOM); la interfaz está en js/ui/budget-planner-ui.js.
 *
 * BudgetPlanner.plan({ sellers, favorites, budgetUSD, priority, maxSellers, shippingOf, rateOf, dealOf, limit })
 *   sellers     [{ name, currency, listings: [{ releaseId, priceVal, currency }] }] (las que pasan los filtros)
 *   favorites   ids de los discos marcados con ★
 *   priority    'count' (más discos) | 'favorites' (★ primero) | 'deals' (más baratos que lo que se vendieron)
 *   maxSellers  1 (una tienda por opción) o más (combinar: la primera opción usa todas las tiendas que hagan falta;
 *               las otras son las mejores de 2 o 3 tiendas, para quien prefiere menos pedidos). Cada tienda suma su envío.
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
 * BudgetPlanner.refill({ ...lo mismo, keep: [{ seller, releaseId }] }) → la misma compra después de descartar un disco:
 * deja esos discos en su tienda y usa lo que sobra en otros de esas tiendas. null si lo que queda no entra.
 *
 * held: [{ seller, listings, taxUSD }] → lo que ya está en el carrito. Es parte de todas las compras (cuenta en el
 * total, no se mueve de tienda ni se repite); con maxSellers 1, la primera opción completa esas mismas tiendas.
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
 *
 * Todas las tiendas (fillAll): el mismo reparto sobre todas, y después lo mejora: mueve cada disco a otra tienda ya
 * elegida si así baja el total, y vacía las tiendas con pocos discos si pasarlos a otras sale más barato que su
 * envío. Lo que se ahorra se usa para sumar más discos; se repite hasta que no cambia nada (o MAX_ROUNDS).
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

  // Reparto en curso: qué discos van a cada tienda, cuánto cuesta cada una (discos + envío) y el total.
  function newAssignment(combo, ctx) {
    const byRelease = new Map();
    combo.forEach(({ items }) => items.forEach(it => {
      if (!byRelease.has(it.releaseId)) byRelease.set(it.releaseId, []);
      byRelease.get(it.releaseId).push(it);
    }));
    const memo = new Map();
    // Costo de una tienda con esos discos, en USD. Se guarda por tienda + copias: las mejoras repiten consultas.
    const costOf = (seller, items) => {
      if (!items.length) return 0;
      const key = seller.name + '|' + items.map(x => x.listing.listingId || x.releaseId).sort().join(',');
      if (memo.has(key)) return memo.get(key);
      const subtotal = items.reduce((s, x) => s + x.priceUSD, 0);
      const ship = (Number(ctx.shippingOf(seller, items.map(x => x.listing))) || 0) * (ctx.rateOf(seller.currency) || 1);
      const cost = subtotal + ship + (ctx.taxOf.get(seller) || 0);
      memo.set(key, cost);
      return cost;
    };
    const a = {
      byRelease, costOf, taken: new Set(), total: 0,
      chosen: new Map(combo.map(({ seller }) => [seller, []])),
      storeCost: new Map(combo.map(({ seller }) => [seller, 0]))
    };
    ctx.held.forEach(it => { a.chosen.get(it.seller).push(it); a.taken.add(it.releaseId); });
    settle(a);
    return a;
  }

  // Vuelve a sacar el costo de cada tienda y el total, después de poner discos a mano.
  function settle(a) {
    a.total = 0;
    a.chosen.forEach((items, seller) => { const cost = a.costOf(seller, items); a.storeCost.set(seller, cost); a.total += cost; });
  }
  const fits = (a, ctx) => a.total <= ctx.budgetUSD + 1e-9;

  // Agrega los discos que faltan, en el orden de la prioridad, cada uno donde menos suma, sin pasar el presupuesto.
  function addReleases(a, ctx) {
    const releases = [...a.byRelease.values()]
      .filter(opts => !a.taken.has(opts[0].releaseId))
      .map(opts => opts.slice().sort((x, y) => x.priceUSD - y.priceUSD));
    releases.sort((x, y) => ctx.order(x[0], y[0]));
    let added = 0;
    releases.forEach(opts => {
      let pick = null;
      opts.forEach(it => {
        const cost = a.costOf(it.seller, a.chosen.get(it.seller).concat(it));
        const delta = cost - a.storeCost.get(it.seller);
        if (a.total + delta <= ctx.budgetUSD + 1e-9 && (!pick || delta < pick.delta)) pick = { it, cost, delta };
      });
      if (!pick) return;
      a.chosen.get(pick.it.seller).push(pick.it);
      a.storeCost.set(pick.it.seller, pick.cost);
      a.taken.add(pick.it.releaseId);
      a.total += pick.delta;
      added++;
    });
    return added;
  }

  // Cambios de tienda que bajan el total: cada disco a otra tienda ya elegida, y vaciar tiendas con pocos discos.
  const EMPTY_STORE_MAX = 8;
  function improve(a) {
    const EPS = 0.005;
    const opened = () => [...a.chosen.keys()].filter(s => a.chosen.get(s).length);
    const setStore = (seller, items) => { a.chosen.set(seller, items); a.storeCost.set(seller, a.costOf(seller, items)); };
    // La otra tienda ya elegida donde ese disco suma menos.
    const bestElsewhere = (releaseId, except) => {
      let best = null;
      a.byRelease.get(releaseId).forEach(o => {
        if (o.seller === except || !a.chosen.get(o.seller).length) return;
        const delta = a.costOf(o.seller, a.chosen.get(o.seller).concat(o)) - a.storeCost.get(o.seller);
        if (!best || delta < best.delta) best = { o, delta };
      });
      return best;
    };
    let changed = false;
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      opened().forEach(seller => {
        a.chosen.get(seller).slice().forEach(it => {
          if (it.held) return;
          const rest = a.chosen.get(seller).filter(x => x !== it);
          const gain = a.costOf(seller, rest) - a.storeCost.get(seller);
          const to = bestElsewhere(it.releaseId, seller);
          if (!to || gain + to.delta >= -EPS) return;
          a.total += gain + to.delta;
          setStore(seller, rest);
          setStore(to.o.seller, a.chosen.get(to.o.seller).concat(to.o));
          moved = true;
        });
      });
      // Vaciar una tienda entera: conviene aunque mover sus discos de a uno no (su envío se paga igual).
      opened().sort((x, y) => a.chosen.get(x).length - a.chosen.get(y).length).forEach(seller => {
        const items = a.chosen.get(seller);
        if (!items.length || items.length > EMPTY_STORE_MAX || items.some(it => it.held)) return;
        const chosenBefore = new Map([...a.chosen].map(([k, v]) => [k, v.slice()]));
        const costBefore = new Map(a.storeCost);
        let delta = -a.storeCost.get(seller);
        setStore(seller, []);
        const ok = items.every(it => {
          const to = bestElsewhere(it.releaseId, seller);
          if (!to) return false;
          delta += to.delta;
          setStore(to.o.seller, a.chosen.get(to.o.seller).concat(to.o));
          return true;
        });
        if (ok && delta < -EPS) { a.total += delta; moved = true; return; }
        a.chosen = chosenBefore;
        a.storeCost = costBefore;
      });
      if (!moved) break;
      changed = true;
    }
    return changed;
  }

  function fill(combo, ctx) {
    const a = newAssignment(combo, ctx);
    if (!fits(a, ctx)) return null;
    addReleases(a, ctx);
    return summarize(a, ctx, combo.length);
  }

  // Todas las tiendas: reparto, mejoras y, con lo que se ahorró, más discos; hasta que no cambie nada.
  const MAX_ROUNDS = 4;
  function fillAll(stores, ctx) {
    const a = newAssignment(stores, ctx);
    if (!fits(a, ctx)) return null;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const added = addReleases(a, ctx);
      const improved = improve(a);
      if (round > 0 && !added && !improved) break;
    }
    return summarize(a, ctx, null);
  }

  // El plan que se muestra. expectStores: cuántas tiendas tiene que usar (null = las que hagan falta).
  function summarize(a, ctx, expectStores) {
    const { favorites } = ctx;
    const { chosen, storeCost, total } = a;
    const stores = [];
    let count = 0, added = 0, favs = 0, savings = 0;
    chosen.forEach((items, seller) => {
      if (!items.length) return;
      const subtotalUSD = items.reduce((s, x) => s + x.priceUSD, 0);
      const taxUSD = ctx.taxOf.get(seller) || 0;
      stores.push({ seller, listings: items.map(x => x.listing), subtotalUSD, taxUSD, shippingUSD: storeCost.get(seller) - subtotalUSD - taxUSD, totalUSD: storeCost.get(seller) });
      items.forEach(x => {
        count++;
        if (!x.held) added++;
        if (favorites.has(x.releaseId)) favs++;
        if (typeof x.deal === 'number' && x.deal <= DEAL_THRESHOLD) savings += x.priceUSD / (1 + x.deal) - x.priceUSD;
      });
    });
    // Una tienda sin discos convierte la combinación en otra más chica, que ya se evalúa sola.
    if ((expectStores !== null && stores.length !== expectStores) || count === 0) return null;
    stores.sort((a, b) => b.listings.length - a.listings.length);
    const shippings = stores.map(s => s.shippingUSD);
    const extraShippingUSD = shippings.reduce((s, x) => s + x, 0) - Math.max(...shippings);
    const freeShipping = shippings.every(x => x < 0.005);
    return { stores, count, added, favorites: favs, totalUSD: total, savingsUSD: savings, netSavingsUSD: savings - extraShippingUSD, freeShipping };
  }

  function combinations(arr, k, start = 0, prefix = [], out = []) {
    if (prefix.length === k) { out.push(prefix); return out; }
    for (let i = start; i < arr.length; i++) combinations(arr, k, i + 1, prefix.concat(arr[i]), out);
    return out;
  }

  function prepare({ sellers, favorites, budgetUSD, priority, shippingOf, rateOf, dealOf, held = [] }) {
    rateOf = rateOf || (() => 1);
    const favSet = new Set((favorites || []).map(String));
    const stores = sellers
      .map(seller => ({ seller, items: [...itemsOf(seller, rateOf, dealOf).values()] }))
      .filter(s => s.items.length);
    const heldItems = [], taxOf = new Map();
    held.forEach(h => {
      let store = stores.find(s => s.seller.name === h.seller.name);
      if (!store) { store = { seller: h.seller, items: [] }; stores.push(store); }
      store.held = true;
      taxOf.set(store.seller, h.taxUSD || 0);
      h.listings.forEach(listing => {
        const priceUSD = (Number(listing.priceVal) || 0) * (rateOf(listing.currency || h.seller.currency) || 1);
        heldItems.push({ releaseId: String(listing.releaseId), listing, seller: store.seller, priceUSD, deal: dealOf ? dealOf(listing, priceUSD) : null, held: true });
      });
    });
    return { stores, ctx: { held: heldItems, taxOf, budgetUSD, shippingOf, rateOf, favorites: favSet, order: orderFor(priority, favSet) } };
  }

  function refill({ keep, ...args }) {
    const { stores, ctx } = prepare(args);
    const a = newAssignment(stores, ctx);
    keep.forEach(({ seller, releaseId }) => {
      const item = (a.byRelease.get(String(releaseId)) || []).find(it => it.seller.name === seller);
      if (!item || a.taken.has(item.releaseId)) return;
      a.chosen.get(item.seller).push(item);
      a.taken.add(item.releaseId);
    });
    settle(a);
    if (!fits(a, ctx)) return null;
    addReleases(a, ctx);
    return summarize(a, ctx, null);
  }

  function plan({ sellers, favorites = [], budgetUSD, priority = 'count', maxSellers = 1, shippingOf, rateOf, dealOf, held = [], limit = 3 }) {
    if (!(budgetUSD > 0) || !Array.isArray(sellers) || !(sellers.length || held.length)) return [];
    const { stores, ctx } = prepare({ sellers, favorites, budgetUSD, priority, shippingOf, rateOf, dealOf, held });
    const inCart = stores.filter(s => s.held);
    const open = stores.filter(s => !s.held);

    const combos = open.map(s => [s]);
    if (maxSellers > 1) {
      const pool = open.slice().sort((a, b) => b.items.length - a.items.length).slice(0, COMBO_POOL);
      for (let k = 2; k <= Math.min(maxSellers, 3); k++) combos.push(...combinations(pool, k));
    }
    const base = inCart.length ? fill(inCart, ctx) : null;
    const plans = combos.map(c => fill(inCart.concat(c), ctx)).concat(base).filter(Boolean);
    plans.sort((a, b) => better(priority, b, a));
    // Opciones variadas: cada una con otra tienda principal (la que pone más discos); si no alcanzan, se completa.
    const picked = [];
    const leads = new Set();
    plans.forEach(p => {
      if (picked.length < limit && !leads.has(p.stores[0].seller)) { leads.add(p.stores[0].seller); picked.push(p); }
    });
    plans.forEach(p => { if (picked.length < limit && !picked.includes(p)) picked.push(p); });
    picked.sort((a, b) => better(priority, b, a));
    // Combinar no tiene tope de tiendas: va primero la compra con todas las que hagan falta, si es mejor.
    const all = maxSellers > 1 && stores.length > 1 ? fillAll(stores, ctx) : null;
    if (all && all.stores.length > 1 && (!picked.length || better(priority, all, picked[0]) > 0)) {
      all.allStores = true;
      if (picked.length >= limit) picked.pop();
      picked.unshift(all);
    }
    const bestFree = plans.find(p => p.freeShipping);
    if (bestFree && limit > 0 && !picked.some(p => p.freeShipping)) {
      if (picked.length >= limit) picked.pop();
      picked.push(bestFree);
    }
    // Una sola tienda: primero, completar el pedido que ya está en el carrito; otra tienda sería otro envío.
    if (base && maxSellers === 1) return [base, ...picked.filter(p => p !== base)].slice(0, limit);
    return picked;
  }

  // Lo mínimo que cuesta un disco con su envío: para decir "con menos de esto no entra nada".
  // → { totalUSD, shippingUSD, seller, listing }, o null si no hay ninguno.
  function cheapestEntry({ sellers, shippingOf, rateOf }) {
    rateOf = rateOf || (() => 1);
    let min = null;
    (sellers || []).forEach(seller => itemsOf(seller, rateOf, null).forEach(it => {
      const shippingUSD = (Number(shippingOf(seller, [it.listing])) || 0) * (rateOf(seller.currency) || 1);
      const totalUSD = it.priceUSD + shippingUSD;
      if (!min || totalUSD < min.totalUSD) min = { totalUSD, shippingUSD, seller, listing: it.listing };
    }));
    return min;
  }

  // "8.000" / "8,000" / "$U 8.000" → 8000; "12.5" o "12,50" → 12.5 (decimales solo con 1 o 2 cifras).
  // Lo que no es un monto ("-500", "1e9", "abc") da null: no se adivina otro número.
  function parseAmount(text) {
    const t = String(text || '').trim().replace(/^[\p{L}\p{Sc}\s]+/u, '').replace(/\s+[\p{L}\p{Sc}]+$/u, '').replace(/\s*\p{Sc}$/u, '').replace(/\s/g, '');
    if (!/^[\d.,]*\d[\d.,]*$/.test(t)) return null;
    const dec = t.match(/^(.*)[.,](\d{1,2})$/);
    const n = dec ? parseFloat(dec[1].replace(/[.,]/g, '') + '.' + dec[2]) : parseFloat(t.replace(/[.,]/g, ''));
    return isFinite(n) && n > 0 ? n : null;
  }

  const BudgetPlanner = { plan, refill, cheapestEntry, parseAmount, COMBO_POOL };
  global.BudgetPlanner = BudgetPlanner;
  if (typeof module !== 'undefined' && module.exports) module.exports = BudgetPlanner;
})(typeof window !== 'undefined' ? window : globalThis);
