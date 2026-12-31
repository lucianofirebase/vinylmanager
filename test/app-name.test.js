/**
 * El nombre de la app: "Wishlist Matcher for Discogs". Las reglas de Discogs para nombres de aplicaciones no aceptan su marca
 * más palabras genéricas ("Discogs …"): piden un nombre propio seguido de "for Discogs". El viejo no queda en nada que se lea.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const I18n = require('./helpers/i18n.js');

const ROOT = path.join(__dirname, '..'), EXT = 'discogs-match-extension';
const NAME = 'Wishlist Matcher for Discogs', SHORT = 'Wishlist Matcher';
const OLD = /discogs[\s_]+(wishlist[\s_]+)?matcher/i;
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
// Las direcciones no cambian: la de la tienda conserva el nombre con el que se publicó.
const withoutUrls = (text) => text.replace(/https?:\/\/[^\s"'<>)]+/g, '');

const VISIBLE = [
  ...['dashboard.html', 'popup.html', 'popup.js', 'README.md'].map(f => `${EXT}/${f}`),
  ...fs.readdirSync(path.join(ROOT, EXT, 'js/locales')).map(f => `${EXT}/js/locales/${f}`),
  ...['es', 'en'].map(l => `${EXT}/_locales/${l}/messages.json`),
  'index.html', 'privacidad.html', 'README.md', 'scripts/README.md', 'docs/chrome-web-store.md'
];

test('el navegador muestra el nombre nuevo en los dos idiomas, y entra en los límites de Chrome', () => {
  for (const lang of ['es', 'en']) {
    const { appName, actionTitle } = JSON.parse(read(`${EXT}/_locales/${lang}/messages.json`));
    assert.strictEqual(appName.message, NAME, lang);
    assert.ok(appName.message.length <= 75, `${appName.message.length} caracteres`);
    assert.strictEqual(actionTitle.message, SHORT, lang);
  }
});

test('el nombre viejo no queda en nada que lea el usuario', () => {
  const left = VISIBLE.flatMap(f => withoutUrls(read(f)).split('\n').flatMap((line, i) => (OLD.test(line) ? [`${f}:${i + 1}: ${line.trim().slice(0, 90)}`] : [])));
  assert.deepStrictEqual(left, []);
});

test('la pestaña de la app se llama igual en los dos idiomas', () => {
  const key = /<title data-i18n="([^"]+)">([^<]+)<\/title>/.exec(read(`${EXT}/dashboard.html`));
  assert.deepStrictEqual([key[2], I18n._dicts.es[key[1]], I18n._dicts.en[key[1]]], [NAME, NAME, NAME]);
});

test('la ventana chica, la instalación y la política llevan el nombre completo', () => {
  assert.match(read(`${EXT}/popup.html`), new RegExp(`<title>${NAME}</title>`));
  assert.match(read('index.html'), new RegExp(`<h1>${NAME}</h1>`));
  assert.match(read('privacidad.html'), new RegExp(`<title>${NAME} `));
});

test('la ficha de la tienda dice que la app no es de Discogs, con el mismo aviso que el pie', () => {
  const doc = read('docs/chrome-web-store.md');
  assert.ok(doc.includes(I18n._dicts.es['h.esta_aplicacion_usa_la_api']), 'falta el aviso');
  assert.doesNotMatch(doc, /No es un producto oficial de Discogs/);
});
