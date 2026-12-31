/**
 * Lo que ve quien todavía no instaló la app: el aviso de que no es de Discogs en la página de instalación y en la política de
 * privacidad (una vez cada uno), y las imágenes de la ficha con las medidas exactas que pide la Chrome Web Store.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const I18n = require('./helpers/i18n.js');

const ROOT = path.join(__dirname, '..'), ASSETS = path.join(ROOT, 'store-assets');
const ES = 'Esta aplicación usa la API de Discogs, pero no está afiliada a Discogs ni cuenta con su patrocinio o aval. «Discogs» es una marca de Zink Media, LLC.';
const EN = "This application uses Discogs' API but is not affiliated with, sponsored or endorsed by Discogs. 'Discogs' is a trademark of Zink Media, LLC.";

// El texto como se lee: sin comentarios ni etiquetas y con los saltos de línea del archivo como un espacio.
const pageText = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8')
  .replace(/<!--[\s\S]*?-->|<(style|script)[\s\S]*?<\/\1>|<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const times = (text, part) => text.split(part).length - 1;

test('el aviso es el mismo que el del pie de la app', () => {
  assert.deepStrictEqual([I18n._dicts.es['h.esta_aplicacion_usa_la_api'], I18n._dicts.en['h.esta_aplicacion_usa_la_api']], [ES, EN]);
});

test('la página de instalación y la política dicen, una sola vez, que la app no es de Discogs', () => {
  for (const file of ['index.html', 'privacidad.html']) assert.strictEqual(times(pageText(file), ES), 1, `${file}: aviso en español`);
});

test('la parte en inglés de la política lleva el aviso en inglés, una sola vez', () => {
  const [spanish, english] = pageText('privacidad.html').split('Summary in English');
  assert.deepStrictEqual([times(spanish, EN), times(english, EN), times(english, ES)], [0, 1, 0]);
});

test('no queda la frase vieja, más débil que el aviso', () => {
  for (const file of ['index.html', 'privacidad.html']) assert.doesNotMatch(pageText(file), /producto oficial|official product/i, file);
});

// El servidor también firma agregar o sacar un disco de la lista (WANT_METHODS): lo usa otra versión, no la pública.
test('las páginas dicen lo que el servidor puede firmar de verdad', () => {
  const worker = fs.readFileSync(path.join(ROOT, 'oauth-worker/src/worker.js'), 'utf8');
  assert.match(worker, /WANT_METHODS = \['PUT', 'DELETE'\]/, 'si el servidor deja de firmar cambios, actualizar las páginas');
  for (const file of ['index.html', 'privacidad.html']) {
    assert.doesNotMatch(pageText(file), /rechaza cualquier cambio|firma los pedidos de lectura|only signs read-only/i, file);
  }
  const [spanish, english] = pageText('privacidad.html').split('Summary in English');
  assert.match(spanish, /también puede firmar que se agregue o se saque un disco de la lista de deseos, algo que esta versión no hace/);
  assert.match(english, /can also sign a change to a wantlist \(a record added or taken out\), which this version never asks for/);
  assert.match(pageText('index.html'), /no agrega ni saca discos de tu lista/);
});

// La app lee el carrito sola (al mostrar resultados y al volver a la app) y saca los discos que elegís: cart-button.js y cart-trim-ui.js.
test('las páginas dicen todo lo que la app hace con el carrito', () => {
  const [spanish, english] = pageText('privacidad.html').split('Summary in English');
  assert.match(spanish, /Tu carrito de Discogs ?: .*lo lee para .*al volver a la app.* agrega .*saca .*Nunca compra/);
  assert.match(english, /reads your Discogs cart .*adds .*takes out .*never places an order/);
  assert.match(pageText('index.html'), /carrito ?, y solo cuando se lo pedís: .*Al carrito.*saca/);
});

test('el permiso para leer páginas de Discogs no menciona algo que la versión pública no hace', () => {
  for (const text of [pageText('privacidad.html'), fs.readFileSync(path.join(ROOT, 'docs/chrome-web-store.md'), 'utf8')]) assert.doesNotMatch(text, /quiénes tienen/);
});

// Encabezado PNG (bloque IHDR): ancho, alto y tipo de color; 2 = RGB sin transparencia, como pide la tienda.
function pngHeader(file) {
  const b = fs.readFileSync(path.join(ASSETS, file));
  assert.strictEqual(b.toString('latin1', 1, 4), 'PNG', file);
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), colorType: b[25] };
}

test('las capturas de la tienda miden 1280×800, sin transparencia, y son cinco como mucho', () => {
  const shots = fs.readdirSync(ASSETS).filter(f => f.startsWith('captura-'));
  assert.ok(shots.length >= 1 && shots.length <= 5, `${shots.length} capturas`);
  for (const f of shots) assert.deepStrictEqual(pngHeader(f), { width: 1280, height: 800, colorType: 2 }, f);
});

test('el mosaico promocional mide 440×280, sin transparencia', () => {
  assert.deepStrictEqual(pngHeader('promo-440x280.png'), { width: 440, height: 280, colorType: 2 });
});
