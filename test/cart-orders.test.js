'use strict';
const test = require('node:test');
const assert = require('node:assert');
const CartOrders = require('../discogs-match-extension/js/domain/cart-orders.js');

// Sintético, con la forma del HTML real del carrito de Discogs (2026-12): sin comillas en data-price-value,
// un <form> por tienda, el menú de la cuenta (con otro enlace /seller/…/profile) fuera de los formularios.
const row = (id, rel, price) => `<tr class="odd order_row" data-item-id="${id}" data-release-id="${rel}">
  <td class="order-item-info"><a class="item_link" href="/es/sell/item/${id}">Artista - Disco</a></td>
  <td class="price numeric nowrap" data-price-value=${price}> €${String(price).replace('.', ',')} <span class="currency_abbr">EUR</span> </td>
  <td class="remove_item_cell"><a class="item_remove" href="/es/sell/cart/?remove=${id}">x</a></td></tr>`;
const order = (seller, rows, options) => `<form method="post" action="" class="legacy">
  <div class="box-header-row">Realizar pedido de <span class="user_thumbnail_with_username"> <a href="/es/seller/${seller}/profile"><span class="linked_username">${seller}</span></a></span></div>
  <table class="table_responsive order_list_table">${rows.join('')}</table>
  <h3 class="no-margin">Envío</h3><div class="order_shipping_fields"><select aria-label="Shipping method" class="shipping_method" name="shipping_method">${options}</select></div>
  <table><tr class="order_subtotal"><td>Subtotal</td><td class="order_summary_value"> €1.00 </td></tr>
  <tr class="order_tax_container"><td class="order_summary_value order_tax_amount"
     data-taxrate=0 data-taxtotal=0> €0,00 </td></tr></table></form>`;
const HTML = `<html><nav><a href="/es/seller/MiCuenta/profile">Mi escaparate</a></nav>
${order('recordsale-de', [row(1, 11, '9.40'), row(2, 12, '3.99'), row(3, 13, '4.47'), row(4, 14, '3.99')],
  `<option value="16920795" data-delivery-label="18 - 30 business days" data-amount="20.25" data-range-type="weight">Economy - Untracked-Deutsche Post,Spring - €20,25</option>
   <option value="16920796" data-delivery-label="15 - 25 business days" data-amount="45.9">Standard - DHL sea freight - €45,90</option>`)}
${order('sokvinyl.it', [row(5, 21, '4.50'), row(6, 22, '9.99'), row(7, 23, '8.00')],
  `<option value="17596053" data-amount="30.32">Standard - Registered Slim - €30,32</option>
   <option value="17596054" data-amount="35" selected>Standard - Registered - €35,00</option>`)}
<form action="/search"><input name="q"></form></html>`;

test('parseCartOrders: cada tienda con sus ofertas, el envío del método elegido y el total', () => {
  const orders = CartOrders.parseCartOrders(HTML);
  assert.strictEqual(orders.length, 2);
  const [a, b] = orders;
  assert.strictEqual(a.seller, 'recordsale-de');
  assert.strictEqual(a.currency, 'EUR');
  assert.deepStrictEqual(a.items.map(i => i.listingId), ['1', '2', '3', '4']);
  assert.strictEqual(a.subtotal, 21.85);
  assert.strictEqual(a.shipping, 20.25, 'sin "selected": el primero, como el navegador');
  assert.strictEqual(a.method, 'Economy - Untracked-Deutsche Post,Spring');
  assert.strictEqual(a.total, 42.1);
  assert.strictEqual(a.methods[0].delivery, '18 - 30 business days');
  assert.strictEqual(b.shipping, 35, 'con "selected": ese método');
  assert.strictEqual(b.total, 57.49);
});

test('sin el monto del método elegido o sin moneda, esa tienda no da un envío exacto', () => {
  const noAmount = order('t1', [row(1, 11, '5.00')], '<option value="1" selected>A consultar</option><option value="2" data-amount="9">Otro - €9,00</option>');
  const noCurrency = order('t2', [row(2, 12, '5.00')].map(r => r.replace(/<span class="currency_abbr">EUR<\/span>/, '')), '<option value="1" data-amount="9">A - €9,00</option>');
  assert.deepStrictEqual(CartOrders.parseCartOrders(noAmount + noCurrency), []);
});

test('orderFor: solo cuando son exactamente las ofertas del pedido', () => {
  const orders = CartOrders.parseCartOrders(HTML);
  assert.strictEqual(CartOrders.orderFor(orders, 'RECORDSALE-DE', ['4', '3', '2', '1']).total, 42.1);
  assert.strictEqual(CartOrders.orderFor(orders, 'recordsale-de', ['1', '2', '3']), null, 'faltan discos: el envío sería otro');
  assert.strictEqual(CartOrders.orderFor(orders, 'recordsale-de', ['1', '2', '3', '4', '9']), null);
  assert.strictEqual(CartOrders.orderFor(orders, 'otra', ['1']), null);
  assert.deepStrictEqual(CartOrders.parseCartOrders('<html>vacío</html>'), []);
});
