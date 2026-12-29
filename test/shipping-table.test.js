'use strict';
const test = require('node:test');
const assert = require('node:assert');
const ShippingTable = require('../discogs-match-extension/js/domain/shipping-table.js');
const DiscogsShippingService = require('../discogs-match-extension/js/infrastructure/discogs-shipping.js');
const RAW = require('./fixtures/shipping-policy-weight.json');

const service = new (DiscogsShippingService.DiscogsShippingService || DiscogsShippingService)();
const policy = service.normalizeResponse(RAW, 181681, 'Uruguay');
const LP = ShippingTable.mediaOf([{ name: 'Vinyl', qty: '1', descriptions: ['12"', '33 ⅓ RPM'] }]);
const lps = (n) => Array(n).fill(LP);

test('la política v3 conserva la tabla: rangos, tipo y condición del subtotal', () => {
  const courier = policy.methods.find(m => m.name === 'Standard - Courier');
  assert.strictEqual(courier.rangeType, 'weight');
  assert.strictEqual(courier.ranges.length, 6);
  assert.deepStrictEqual(courier.ranges[1], { price: 59.99, max: 1250, overflowUnits: 0 });
  assert.strictEqual(courier.price, 49.99, '"desde": el primer rango');
  assert.strictEqual(policy.methods[0].constraintType, 'lt');
});

test('estimate: coincide con el carrito real (5 vinilos €59.99, 11 vinilos €129.99)', () => {
  assert.deepStrictEqual(ShippingTable.estimate(policy, lps(5), 60), { amount: 59.99, method: 'Standard - Courier', partial: false });
  assert.strictEqual(ShippingTable.estimate(policy, lps(11), 136.89).amount, 129.99);
  assert.strictEqual(ShippingTable.estimate(policy, lps(4), 52).amount, 59.99);
});

test('estimate: el método más barato que aplica, con la condición del subtotal', () => {
  assert.deepStrictEqual(ShippingTable.estimate(policy, lps(2), 15), { amount: 19.99, method: 'Economy - International Mail', partial: false }, 'menos de €20: Economy');
  assert.strictEqual(ShippingTable.estimate(policy, lps(2), 25).amount, 59.99, '€20 o más: solo Courier');
});

test('mediaOf: 2×LP pesa y cuenta doble; 7" pesa 60 g; formatos sin referencia no tienen peso', () => {
  assert.deepStrictEqual(ShippingTable.mediaOf([{ name: 'Vinyl', qty: '2', descriptions: ['LP', 'Album'] }]), { grams: 460, units: 2 });
  assert.deepStrictEqual(ShippingTable.mediaOf([{ name: 'Vinyl', qty: '1', descriptions: ['7"'] }]), { grams: 60, units: 1 });
  assert.deepStrictEqual(ShippingTable.mediaOf([{ name: 'Cassette', qty: '1' }]), { grams: null, units: 1 });
  assert.deepStrictEqual(ShippingTable.mediaOf([{ name: 'Box Set', qty: '1' }, { name: 'CD', qty: '3' }]), { grams: 255, units: 3 });
  assert.deepStrictEqual(ShippingTable.mediaOf(undefined), { grams: null, units: null });
});

test('estimate: un disco sin peso de referencia no se suma; el resultado es un piso (partial)', () => {
  const seven = ShippingTable.mediaOf([{ name: 'Cassette', qty: '1' }]);
  const withSeven = ShippingTable.estimate(policy, [...lps(5), seven], 60);
  assert.strictEqual(withSeven.amount, ShippingTable.estimate(policy, lps(5), 60).amount, 'como los 5 LP solos');
  assert.strictEqual(withSeven.partial, true);
  assert.strictEqual(ShippingTable.estimate(policy, lps(5), 60).partial, false);
  assert.strictEqual(ShippingTable.estimate(policy, [seven, seven], 60), null, 'ninguno con peso: no se usa');
});

test('estimate: un 7" solo de hhv (≤ 250 g, €16,99) = Economy €10,99, como cobró el carrito real', () => {
  const seven = ShippingTable.mediaOf([{ name: 'Vinyl', qty: '1', descriptions: ['7"', 'Single', 'RE'] }]);
  assert.strictEqual(ShippingTable.estimate(policy, [seven], 16.99).amount, 10.99);
});

test('estimate: "por cada adicional" (tabla real de Juno_Records): coincide con los carritos', () => {
  const juno = { status: 'success', country: 'Uruguay', currency: 'GBP', freeShipping: false, methods: [
    { name: 'Standard', rangeType: 'quantity', constraintType: 'gte', constraintPrice: 0, formatIds: [],
      ranges: [{ price: 21.99, max: 1, overflowUnits: 0 }, { price: 7.75, max: 0, overflowUnits: 1 }] },
    { name: 'Standard', rangeType: 'quantity', constraintType: 'gte', constraintPrice: 0, formatIds: [1],
      ranges: [{ price: 15.25, max: 1, overflowUnits: 0 }, { price: 1.99, max: 0, overflowUnits: 1 }] }] };
  const doble = ShippingTable.mediaOf([{ name: 'Vinyl', qty: '2', descriptions: ['LP', 'Album'] }]);
  assert.strictEqual(ShippingTable.estimate(juno, lps(6), 112.75).amount, 60.74, 'carrito real: 6 discos');
  assert.strictEqual(ShippingTable.estimate(juno, [...lps(24), doble, doble], 458.68).amount, 231.24, 'carrito real: 26 discos, 28 unidades');
  assert.strictEqual(ShippingTable.estimate(juno, lps(1), 20).amount, 21.99);
  assert.strictEqual(ShippingTable.priceFor([{ price: 2, max: 0, overflowUnits: 1 }], 3), null, 'sin rango anterior: no se adivina');
});

test('estimate: métodos solo para ciertos formatos → no se adivina (null)', () => {
  const byFormat = { ...policy, methods: policy.methods.map(m => ({ ...m, formatIds: [1] })) };
  assert.strictEqual(ShippingTable.estimate(byFormat, lps(3), 60), null);
});

test('estimate: envío gratis desde un monto (dato de la tienda)', () => {
  const free = { ...policy, freeShipping: true, freeShippingMinimum: 100 };
  assert.strictEqual(ShippingTable.estimate(free, lps(5), 120).amount, 0);
  assert.strictEqual(ShippingTable.estimate(free, lps(5), 60).amount, 59.99);
});

test('priceFor: ordena los rangos ("y más" al final) y no usa rangos sin máximo', () => {
  const ranges = [{ price: 9, max: 0, overflowUnits: 0 }, { price: 5, max: 500, overflowUnits: 0 }, { price: 3, max: 250, overflowUnits: 0 }];
  assert.strictEqual(ShippingTable.priceFor(ranges, 200), 3);
  assert.strictEqual(ShippingTable.priceFor(ranges, 250), 3, 'el máximo es inclusivo');
  assert.strictEqual(ShippingTable.priceFor(ranges, 251), 5);
  assert.strictEqual(ShippingTable.priceFor(ranges, 9000), 9);
  assert.strictEqual(ShippingTable.priceFor([{ price: 3, max: null, overflowUnits: 0 }, { price: 9, max: 0, overflowUnits: 0 }], 100), null);
});

test('mediaOf: un 10" LP no se toma como 12"', () => {
  assert.deepStrictEqual(ShippingTable.mediaOf([{ name: 'Vinyl', qty: '1', descriptions: ['10"', 'LP'] }]), { grams: null, units: 1 });
});

test('isPickup: pasar a buscar a la tienda, no un envío a un punto de entrega', () => {
  ['Local Pickup', 'Pick-up in store', 'Retiro en persona', 'Selbstabholung', 'Ophalen', 'Collection in person', 'Ritiro a mano']
    .forEach(name => assert.strictEqual(ShippingTable.isPickup(name), true, name));
  ['Retrait en point relais', 'DHL Pickup Point', 'DHL Abholstation', 'Ritiro in punto', 'Courier pickup', 'Recogida a domicilio', 'Economy', '']
    .forEach(name => assert.strictEqual(ShippingTable.isPickup(name), false, name));
});

test('forBuyer: pasar a buscar el pedido a otro país no es un envío', () => {
  const method = (name, price, extra = {}) => ({ name, price, ranges: [{ price, max: 0, overflowUnits: 0 }], ...extra });
  const policyOf = (...methods) => ({ status: 'success', shipsToCountry: true, freeShipping: false, methods });
  const names = (p, opts) => ShippingTable.forBuyer(p, opts).methods.map(m => m.name);
  const both = policyOf(method('Local Pickup', 0), method('Standard', 30));
  assert.deepStrictEqual(names(both), ['Standard']);
  assert.strictEqual(ShippingTable.forBuyer(both, { domestic: true }), both, 'en tu país sí se puede pasar a buscar');
  assert.deepStrictEqual(names(policyOf(method('Pick-up point', 5), method('Economy', 0))), ['Pick-up point', 'Economy'], 'un punto de retiro pago es un envío; un gratis sin nada que lo contradiga queda');
  assert.deepStrictEqual(names(policyOf(method('Economy', 0), method('Standard', 30)), { publishesCost: true }), ['Standard'], 'la oferta publica un costo: ese 0 no es el envío');
  assert.deepStrictEqual(names(policyOf(method('Economy', 0, { constraintType: 'gte', constraintPrice: 100 })), { publishesCost: true }), ['Economy'], 'gratis desde un monto');
  assert.deepStrictEqual(names(policyOf(method('Free CDs', 0, { formatIds: [2] }), method('Standard', 10)), { publishesCost: true }), ['Free CDs', 'Standard'], 'gratis solo para un formato');
  assert.deepStrictEqual(ShippingTable.forBuyer(both).pickups, ['Local Pickup'], 'qué métodos sacó');
  const only = policyOf(method('Local Pickup', 0));
  assert.deepStrictEqual([ShippingTable.forBuyer(only).shipsToCountry, ShippingTable.forBuyer(only).pickupOnly], [null, true]);
  assert.strictEqual(ShippingTable.forBuyer(only, { publishesCost: true }).shipsToCountry, true);
  assert.strictEqual(ShippingTable.forBuyer({ ...only, freeShipping: true }).shipsToCountry, true);
  assert.strictEqual(ShippingTable.forBuyer(null), null);
  assert.strictEqual(only.methods.length, 1, 'no cambia la política guardada');
});
