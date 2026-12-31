/**
 * Vinyl Stock Manager • Envío con la tabla de la tienda (js/domain/shipping-table.js)
 * Cada tienda define en Discogs su política de envío: métodos con rangos de precio por PESO del pedido o por
 * CANTIDAD de discos, y a veces una condición sobre el subtotal (Discogs, "(Sellers) How do I set up a Shipping
 * Policy?", support.discogs.com/hc/en-us/articles/51288664279949). La API la da con la cuenta conectada
 * (js/infrastructure/discogs-shipping.js). Con esa tabla se estima el envío de varios discos mucho mejor que con
 * una fórmula, pero sigue siendo un ESTIMADO (se muestra con "≈"):
 *  - el peso de cada disco lo pone el vendedor y Discogs no lo publica: se usa el peso de referencia de
 *    Discogs por formato (GRAMS_PER_UNIT; dato del foro de Discogs, no oficial). Comprobado con un carrito
 *    real: 5 vinilos = 251–1250 g y 11 vinilos = 2251–4750 g de la tabla de esa tienda.
 *  - en las tablas por cantidad, cada disco "cuenta como" N según el vendedor (por defecto, un 2×LP cuenta 2).
 *    7": 60 g (misma tabla del foro). Comprobado con un carrito real: un 7" solo de hhv cayó en el tramo ≤ 250 g.
 * Un disco sin peso de referencia (10", casete) no se suma: el resultado es un piso (partial). Si algo más
 * no se puede saber (métodos solo para ciertos formatos), ese método no se usa; si no queda ninguno, null (la app usa su cálculo de siempre).
 *
 * mediaOf(formats)  → { grams, units } de un disco a partir de los formatos de Discogs
 *                     ([{ name, qty, descriptions }]); grams/units null si no se sabe.
 * estimate(policy, items, subtotal, maxPrice) → { amount, method } en la moneda de la política, o null.
 *                     items: [{ grams, units }] (uno por disco); subtotal: en la moneda de la política.
 *                     Elige el método más barato que aplica (en el carrito, el comprador elige el método).
 *                     maxPrice: MAX_SHIPPING_USD en la moneda de la política; desde ahí no es un precio.
 * isPickup(name)    → el nombre del método es pasar a buscar el pedido ("Local Pickup"), no un envío.
 * forBuyer(policy, { domestic, publishesCost }) → la política sin el retiro en persona, si la tienda está en otro
 *                     país (domestic: está en el del comprador; publishesCost: sus ofertas publican un envío mayor que 0).
 *                     pickups: los nombres de los métodos que sacó.
 */
(function (global) {
  'use strict';

  // Gramos de referencia por unidad de cada formato (sin embalaje). Solo los que tienen una referencia.
  const GRAMS_PER_UNIT = { vinyl12: 230, vinyl7: 60, cd: 85 };
  // Ningún envío de discos cuesta esto. Hay tiendas que ponen €99.999.999 para los pedidos que no quieren mandar.
  const MAX_SHIPPING_USD = 5000;
  const CONTAINERS = /^(box set|all media)$/i;

  function kindOf(f) {
    const name = String((f && f.name) || '').toLowerCase();
    const desc = ((f && f.descriptions) || []).map(d => String(d).toLowerCase());
    if (name === 'vinyl') {
      if (desc.some(d => d === '10"')) return null; // un 10" LP no pesa como un 12"
      if (desc.some(d => d === '7"')) return 'vinyl7';
      if (desc.some(d => d === '12"' || d === 'lp')) return 'vinyl12';
      return null; // 10" u otro: sin peso de referencia
    }
    if (name === 'cd') return 'cd';
    return null;
  }

  function mediaOf(formats) {
    const list = (Array.isArray(formats) ? formats : []).filter(f => f && !CONTAINERS.test(String(f.name || '')));
    if (!list.length) return { grams: null, units: null };
    let grams = 0;
    let units = 0;
    for (const f of list) {
      const qty = Math.max(1, parseInt(f.qty, 10) || 1);
      units += qty;
      const kind = kindOf(f);
      if (grams !== null) grams = kind ? grams + qty * GRAMS_PER_UNIT[kind] : null;
    }
    return { grams, units };
  }

  // Precio del rango para ese valor (gramos o unidades): de menor a mayor, el máximo es inclusivo y max 0 es
  // "y más" (va al final). Un rango "por cada adicional" (overflowUnits) cobra el precio del rango anterior más
  // su precio por cada overflowUnits de más: Juno_Records, "1: £21,99, y más: £7,75 por cada 1" dio exactamente
  // lo de los carritos reales (6 discos £60,74; 26 discos con dos 2×LP = 28 unidades, £231,24).
  // Un rango sin máximo o sin precio, o uno "por cada adicional" sin rango anterior, deja el método sin usar.
  function priceFor(ranges, value) {
    const list = ranges || [];
    if (list.some(r => r.price == null || r.max == null)) return null;
    const sorted = list.slice().sort((a, b) => (a.max === 0) - (b.max === 0) || a.max - b.max);
    const i = sorted.findIndex(r => r.max === 0 || value <= r.max);
    if (i < 0) return null;
    const range = sorted[i];
    if (!(range.overflowUnits > 0)) return range.price;
    const prev = sorted[i - 1];
    if (!prev) return null;
    const extra = Math.ceil((value - prev.max) / range.overflowUnits);
    return Math.round((prev.price + extra * range.price) * 100) / 100;
  }

  function applies(method, subtotal) {
    if (method.formatIds && method.formatIds.length) return false; // solo para ciertos formatos: no se sabe
    if (method.constraintType === 'lt') return method.constraintPrice != null && subtotal < method.constraintPrice;
    if (method.constraintType === 'gte') return method.constraintPrice == null || subtotal >= method.constraintPrice;
    return true;
  }

  function estimate(policy, items, subtotal, maxPrice = Infinity) {
    if (!policy || policy.status !== 'success' || !Array.isArray(policy.methods) || !items || !items.length) return null;
    if (policy.freeShipping && policy.freeShippingMinimum != null && subtotal >= policy.freeShippingMinimum) {
      return { amount: 0, method: 'free' };
    }
    let best = null;
    for (const m of policy.methods) {
      if (!m || !Array.isArray(m.ranges) || !m.ranges.length || !applies(m, subtotal)) continue;
      const key = m.rangeType === 'weight' ? 'grams' : m.rangeType === 'quantity' ? 'units' : null;
      if (!key) continue;
      // Discos sin valor de referencia (p. ej. un 7"): no se suman. Como el precio de una tabla no baja al
      // agregar discos, lo que da es un piso del envío real (partial). Si no se conoce ninguno, no se usa.
      const known = items.filter(it => it[key] != null);
      if (!known.length) continue;
      const value = known.reduce((s, it) => s + it[key], 0);
      const price = priceFor(m.ranges, value);
      if (price != null && price < maxPrice && (!best || price < best.amount)) best = { amount: price, method: m.name, partial: known.length < items.length };
    }
    return best;
  }

  // "Local Pickup" es una opción de la política de Discogs, aparte de los envíos; el nombre lo puede cambiar la tienda.
  const PICKUP = /pick[\s-]?up|in person|en persona|retir(?:o|ar)\b|recog(?:er|ida)|abhol|retrait|ritiro|ophalen/i;
  // Estos sí son envíos: a un punto de entrega o un correo que lo pasa a buscar por la tienda.
  const DELIVERED = /point|punto|relais|station|locker|courier|partner|domicilio/i;
  const isPickup = (name) => PICKUP.test(String(name || '')) && !DELIVERED.test(String(name));

  // Cuesta 0 para cualquier pedido, sin una compra mínima ni un formato ("gratis los CD").
  const alwaysFree = (m) => m.price === 0 && (m.ranges || []).every(r => r.price === 0) && !(m.constraintPrice > 0) &&
    !(m.formatIds && m.formatIds.length);

  // Un €0 para todo tampoco es el envío, se llame como se llame, si las ofertas publican un costo: la tienda de Estonia
  // que mostró el error publica +€30 a Uruguay y tiene el retiro en €0. Un "pick-up point" pago sí es un envío.
  function forBuyer(policy, { domestic = false, publishesCost = false } = {}) {
    if (domestic || !policy || policy.status !== 'success' || !Array.isArray(policy.methods)) return policy;
    const removed = policy.methods.filter(m => m && alwaysFree(m) && (publishesCost || isPickup(m.name)));
    if (!removed.length) return policy;
    const methods = policy.methods.filter(m => !removed.includes(m));
    const pickups = [...(policy.pickups || []), ...removed.map(m => m.name)];
    // Si solo se puede pasar a buscar, la política no dice que envíe; un costo publicado o un envío gratis desde un monto, sí.
    const pickupOnly = !methods.length && !publishesCost && !policy.freeShipping;
    return { ...policy, methods, pickups, pickupOnly, shipsToCountry: pickupOnly ? null : policy.shipsToCountry };
  }

  const ShippingTable = { GRAMS_PER_UNIT, MAX_SHIPPING_USD, mediaOf, estimate, priceFor, isPickup, forBuyer };
  global.ShippingTable = ShippingTable;
  if (typeof module !== 'undefined' && module.exports) module.exports = ShippingTable;
})(typeof window !== 'undefined' ? window : globalThis);
