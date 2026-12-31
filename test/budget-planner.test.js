/**
 * BudgetPlanner: las mejores compras que entran en un presupuesto, con envío incluido.
 * Envío de prueba: 10 por pedido + 2 por disco extra; gratis desde 4 discos en la tienda "gratis".
 */
const { test } = require('node:test');
const assert = require('node:assert');
const BudgetPlanner = require('../discogs-match-extension/js/domain/budget-planner.js');

const l = (releaseId, priceVal) => ({ releaseId, priceVal, currency: 'USD' });
const shippingOf = (seller, ls) => (seller.name === 'gratis' && ls.length >= 4 ? 0 : ls.length ? 10 + 2 * (ls.length - 1) : 0);
const base = { shippingOf, rateOf: () => 1 };

const A = { name: 'A', currency: 'USD', listings: [l(1, 5), l(2, 6), l(3, 30), l(4, 8)] };
const B = { name: 'B', currency: 'USD', listings: [l(5, 4), l(6, 4)] };

test('una tienda: los discos más baratos que entran con su envío', () => {
  // A: 5+6+8 = 19 + envío 14 = 33 ≤ 40; agregar el de 30 no entra.
  const [best] = BudgetPlanner.plan({ ...base, sellers: [A, B], budgetUSD: 40 });
  assert.strictEqual(best.stores.length, 1);
  assert.strictEqual(best.stores[0].seller.name, 'A');
  assert.deepStrictEqual(best.stores[0].listings.map(x => x.releaseId).sort(), [1, 2, 4]);
  assert.strictEqual(best.count, 3);
  assert.strictEqual(best.totalUSD, 33);
  assert.ok(best.totalUSD <= 40);
});

test('devuelve hasta 3 opciones, la mejor primero, y nada si no alcanza', () => {
  const plans = BudgetPlanner.plan({ ...base, sellers: [A, B], budgetUSD: 40 });
  assert.deepStrictEqual(plans.map(p => p.stores[0].seller.name), ['A', 'B']);
  assert.deepStrictEqual(BudgetPlanner.plan({ ...base, sellers: [A, B], budgetUSD: 10 }), []);
  assert.strictEqual(BudgetPlanner.cheapestEntry({ ...base, sellers: [A, B] }).totalUSD, 14);
});

test('combinar tiendas suma los envíos y consigue más discos si entran', () => {
  const [single] = BudgetPlanner.plan({ ...base, sellers: [A, B], budgetUSD: 60, maxSellers: 1 });
  const [combo] = BudgetPlanner.plan({ ...base, sellers: [A, B], budgetUSD: 60, maxSellers: 3 });
  assert.strictEqual(single.count, 3);
  assert.strictEqual(combo.stores.length, 2);
  assert.strictEqual(combo.count, 5); // A: 1,2,4 (33) + B: 5,6 (8 + 12 = 20) = 53
  assert.strictEqual(combo.totalUSD, 53);
});

test('combinando, cada opción tiene otra tienda principal', () => {
  const C = { name: 'C', currency: 'USD', listings: [l(7, 3), l(8, 3)] };
  const plans = BudgetPlanner.plan({ ...base, sellers: [A, B, C], budgetUSD: 80, maxSellers: 3 });
  const leads = plans.map(p => p.stores[0].seller.name);
  assert.strictEqual(new Set(leads).size, leads.length, leads.join(','));
  assert.strictEqual(plans[0].count, 7, 'la primera sigue siendo la mejor');
});

test('favoritos primero: entra el ★ aunque sea caro', () => {
  const [best] = BudgetPlanner.plan({ ...base, sellers: [A], budgetUSD: 50, priority: 'favorites', favorites: [3] });
  const ids = best.stores[0].listings.map(x => x.releaseId);
  assert.ok(ids.includes(3), 'el favorito entra');
  assert.strictEqual(best.favorites, 1);
  assert.ok(best.totalUSD <= 50);
});

test('mejores precios: prioriza los más baratos que lo que se vendieron y suma el ahorro', () => {
  const deals = { 2: -0.4, 4: 0.3 }; // el 2 está 40 % debajo de la mediana; el 4, caro
  const [best] = BudgetPlanner.plan({ ...base, sellers: [A], budgetUSD: 26, priority: 'deals', dealOf: (lst) => deals[lst.releaseId] ?? null });
  const ids = best.stores[0].listings.map(x => x.releaseId);
  assert.strictEqual(ids[0], 2);
  assert.ok(best.savingsUSD > 3.9 && best.savingsUSD < 4.1, `ahorro ${best.savingsUSD}`); // 6 / 0.6 − 6 = 4
});

test('mejores precios combinando: otra tienda solo entra si su ahorro supera su envío', () => {
  // Caso real (hhv + Juno): "LA MEJOR" era 3 discos con 65 % de envío, peor que 5 discos de una sola tienda.
  const deals = { h1: -0.5, h2: -0.5, j1: -0.5, k1: -0.5 };
  const dealOf = (lst) => deals[lst.releaseId] ?? null;
  const H = { name: 'H', currency: 'USD', listings: [l('h1', 10), l('h2', 10)] }; // ahorro 20, envío 12
  const J = { name: 'J', currency: 'USD', listings: [l('j1', 6)] };                // ahorro 6, envío 10
  const [best] = BudgetPlanner.plan({ ...base, sellers: [H, J], budgetUSD: 48, priority: 'deals', maxSellers: 3, dealOf });
  assert.deepStrictEqual(best.stores.map(s => s.seller.name), ['H'], 'ahorrar 6 más pagando 10 de envío no conviene');
  assert.strictEqual(best.netSavingsUSD, 20);
  const K = { name: 'K', currency: 'USD', listings: [l('k1', 30)] };               // ahorro 30, envío 10
  const [combo] = BudgetPlanner.plan({ ...base, sellers: [H, K], budgetUSD: 72, priority: 'deals', maxSellers: 3, dealOf });
  assert.deepStrictEqual(combo.stores.map(s => s.seller.name).sort(), ['H', 'K'], 'ahorrar 30 pagando 10 de envío sí');
  assert.strictEqual(combo.savingsUSD, 50);
  assert.strictEqual(combo.netSavingsUSD, 40, '50 − 10: los envíos (12 + 10) menos el más caro (12), que se paga igual');
});

test('el envío gratis desde cierta cantidad puede hacer entrar más discos', () => {
  const G = { name: 'gratis', currency: 'USD', listings: [l(1, 5), l(2, 5), l(3, 5), l(4, 5)] };
  // 3 discos: 15 + 14 = 29; 4 discos: 20 + 0 = 20.
  const [best] = BudgetPlanner.plan({ ...base, sellers: [G], budgetUSD: 29 });
  assert.strictEqual(best.count, 4);
  assert.strictEqual(best.totalUSD, 20);
});

test('convierte cada moneda a USD', () => {
  const E = { name: 'E', currency: 'EUR', listings: [{ releaseId: 1, priceVal: 10, currency: 'EUR' }] };
  const [best] = BudgetPlanner.plan({ shippingOf: () => 10, rateOf: (c) => (c === 'EUR' ? 1.1 : 1), sellers: [E], budgetUSD: 22 });
  assert.ok(Math.abs(best.totalUSD - 22) < 1e-9);
});

test('parseAmount entiende miles y decimales', () => {
  assert.strictEqual(BudgetPlanner.parseAmount('8.000'), 8000);
  assert.strictEqual(BudgetPlanner.parseAmount('$U 8.000'), 8000);
  assert.strictEqual(BudgetPlanner.parseAmount('8,000'), 8000);
  assert.strictEqual(BudgetPlanner.parseAmount('1.250.000'), 1250000);
  assert.strictEqual(BudgetPlanner.parseAmount('12,50'), 12.5);
  assert.strictEqual(BudgetPlanner.parseAmount('abc'), null);
  assert.strictEqual(BudgetPlanner.parseAmount('0'), null);
  assert.strictEqual(BudgetPlanner.parseAmount('US$ 1 500'), 1500);
  assert.strictEqual(BudgetPlanner.parseAmount('500 USD'), 500);
  for (const bad of ['-500', '1e9', '2k', '.']) assert.strictEqual(BudgetPlanner.parseAmount(bad), null, bad);
});

test('una compra con envío gratis siempre está entre las opciones, aunque ahorre menos', () => {
  // "Mejores precios": las tiendas caras ahorran más frente a ventas; "gratis" llega al envío gratis con 4 discos.
  const deal = (id) => ({ 11: -0.5, 12: -0.5, 21: -0.45, 22: -0.45, 31: -0.4, 32: -0.4 })[id] ?? -0.2;
  const dealOf = (listing) => deal(listing.releaseId);
  const shops = [
    { name: 'X', currency: 'USD', listings: [l(11, 10), l(12, 10)] },
    { name: 'Y', currency: 'USD', listings: [l(21, 10), l(22, 10)] },
    { name: 'Z', currency: 'USD', listings: [l(31, 10), l(32, 10)] },
    { name: 'gratis', currency: 'USD', listings: [l(41, 10), l(42, 10), l(43, 10), l(44, 10)] }
  ];
  const plans = BudgetPlanner.plan({ ...base, sellers: shops, budgetUSD: 45, priority: 'deals', dealOf });
  assert.strictEqual(plans.length, 3);
  assert.deepStrictEqual(plans.map(p => p.stores[0].seller.name), ['X', 'Y', 'gratis']);
  assert.strictEqual(plans[2].freeShipping, true);
  assert.strictEqual(plans[2].stores[0].shippingUSD, 0);
  assert.ok(!plans[0].freeShipping);
  // Si ya está entre las 3, no se repite ni se mueve.
  const generous = BudgetPlanner.plan({ ...base, sellers: shops.slice(2), budgetUSD: 45, priority: 'deals', dealOf });
  assert.strictEqual(generous.filter(p => p.freeShipping).length, 1);
});

test('combinar no tiene tope de tiendas: usa todas las que hagan falta', () => {
  const stores = [1, 2, 3, 4, 5, 6].map(i => ({ name: 'T' + i, currency: 'USD', listings: [l(100 + i, 5)] }));
  const [best] = BudgetPlanner.plan({ ...base, sellers: stores, budgetUSD: 1000, maxSellers: 3 });
  assert.strictEqual(best.allStores, true);
  assert.strictEqual(best.stores.length, 6);
  assert.strictEqual(best.count, 6);
  assert.strictEqual(best.totalUSD, 6 * 15);
  // Una sola tienda sigue siendo una sola.
  const [one] = BudgetPlanner.plan({ ...base, sellers: stores, budgetUSD: 1000, maxSellers: 1 });
  assert.strictEqual(one.stores.length, 1);
});

test('todas las tiendas: no abre una tienda cuyo envío cuesta más que comprar ahí mismo en otra', () => {
  // El disco 2 está 1 más barato en C, pero C cobra 10 de envío; en A suma solo 2.
  const A2 = { name: 'A', currency: 'USD', listings: [l(1, 5), l(2, 6), l(3, 5)] };
  const C = { name: 'C', currency: 'USD', listings: [l(2, 5)] };
  const D = { name: 'D', currency: 'USD', listings: [l(9, 5)] };
  const [best] = BudgetPlanner.plan({ ...base, sellers: [C, A2, D], budgetUSD: 1000, maxSellers: 3 });
  assert.strictEqual(best.count, 4);
  assert.deepStrictEqual(best.stores.map(s => s.seller.name).sort(), ['A', 'D']);
  assert.strictEqual(best.totalUSD, 16 + 14 + 15);
  assert.ok(best.stores.every(s => Math.abs(s.totalUSD - (s.subtotalUSD + s.shippingUSD)) < 1e-9));
});

test('todas las tiendas: nunca pasa el presupuesto', () => {
  const stores = [1, 2, 3, 4, 5, 6].map(i => ({ name: 'T' + i, currency: 'USD', listings: [l(100 + i, 5), l(200 + i, 7)] }));
  const plans = BudgetPlanner.plan({ ...base, sellers: stores, budgetUSD: 70, maxSellers: 3 });
  plans.forEach(p => assert.ok(p.totalUSD <= 70 + 1e-9));
  assert.ok(plans[0].count >= 4);
});

test('refill: deja lo elegido y usa lo que sobra en otro disco de la tienda', () => {
  const S = { name: 'S', currency: 'USD', listings: [l(1, 5), l(2, 6), l(3, 9), l(4, 30)] };
  const args = { ...base, sellers: [S], budgetUSD: 24 }; // 1 y 2: 11 + 12 de envío = 23
  const r = BudgetPlanner.refill({ ...args, budgetUSD: 28, sellers: [{ ...S, listings: S.listings.slice(1) }], keep: [{ seller: 'S', releaseId: '2' }] });
  assert.deepStrictEqual(r.stores[0].listings.map(x => x.releaseId), [2, 3]);
  assert.strictEqual(r.totalUSD, 27);
  const none = BudgetPlanner.refill({ ...args, sellers: [{ ...S, listings: S.listings.slice(1) }], keep: [{ seller: 'S', releaseId: '2' }] });
  assert.deepStrictEqual(none.stores[0].listings.map(x => x.releaseId), [2], 'el de 9 no entra: 27 > 24');
  assert.strictEqual(BudgetPlanner.refill({ ...args, budgetUSD: 15, keep: [{ seller: 'S', releaseId: '2' }] }), null, 'lo elegido no entra');
});

test('held: lo del carrito cuenta en el total, no se repite, y una sola tienda completa primero ese pedido', () => {
  const X = { name: 'X', currency: 'USD', listings: [l(1, 5), l(2, 6), l(9, 8)] };
  const Y = { name: 'Y', currency: 'USD', listings: [l(1, 1), l(3, 2), l(4, 2), l(5, 2)] };
  const held = [{ seller: { name: 'X', currency: 'USD', listings: [] }, listings: [l(1, 5)], taxUSD: 1 }]; // hoy: 5 + 10 + 1 = 16
  const run = (budgetUSD, maxSellers = 1) => BudgetPlanner.plan({ ...base, sellers: [X, Y], held, budgetUSD, maxSellers });
  const [first, other] = run(50);
  assert.deepStrictEqual(first.stores.map(s => [s.seller.name, s.listings.map(x => x.releaseId).join(), s.totalUSD, s.taxUSD, s.shippingUSD]), [['X', '1,2,9', 34, 1, 14]]);
  assert.strictEqual(first.added, 2);
  assert.ok(other.stores.some(s => s.seller.name === 'Y'));
  assert.ok(other.totalUSD <= 50);
  run(50, 3).forEach(p => {
    assert.ok(p.totalUSD <= 50);
    const all = p.stores.flatMap(s => s.listings.map(x => x.releaseId));
    assert.strictEqual(new Set(all).size, all.length, 'ningún disco dos veces');
    assert.ok(p.stores.find(s => s.seller.name === 'X').listings.some(x => x.releaseId === 1), 'lo del carrito no se mueve');
  });
  assert.deepStrictEqual(run(16).map(p => [p.count, p.added]), [[1, 0]], 'sin lugar para más, queda el carrito');
  assert.deepStrictEqual(run(15), [], 'el carrito solo ya se pasa');
});

test('held: una tienda que no está en el listado cuenta igual, y no se le agregan discos', () => {
  const held = [{ seller: { name: 'afuera', currency: 'USD', listings: [] }, listings: [l(77, 20)], taxUSD: 0 }]; // 30
  const plans = BudgetPlanner.plan({ ...base, sellers: [B], held, budgetUSD: 46, maxSellers: 3 });
  assert.strictEqual(plans[0].totalUSD, 44); // 30 + un disco de B con su envío (14); el segundo no entra
  assert.strictEqual(plans[0].stores.length, 2);
});
