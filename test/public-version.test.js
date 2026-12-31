/**
 * La versión pública no trae "Para vos" (pedido del dueño, 2026-12-31): ni la sección, ni sus textos, ni lo que solo ella
 * hacía en Discogs (leer la colección, mirar colecciones de otras personas y cambiar la lista de deseos).
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..'), APP = path.join(ROOT, 'discogs-match-extension');
const read = (...parts) => fs.readFileSync(path.join(...parts), 'utf8');
const files = fs.readdirSync(APP, { recursive: true }).map(f => f.split(path.sep).join('/')).filter(f => /\.(js|html|css|json)$/.test(f) && !/xlsx|dashboard\.css|_metadata/.test(f));
const having = (pattern) => files.filter(f => pattern.test(read(APP, f)));

test('no está la sección ni nada que la nombre', () => {
  assert.deepStrictEqual(files.filter(f => /recos|recommendations|shared-taste|own-records|discogs-(library|owners)/.test(f)), []);
  assert.deepStrictEqual(having(/\brecos\b|recos[-.A-Z]|Para vos|For you\b|Gente con mi gusto/), []);
});

test('la app solo lee la cuenta de Discogs: no cambia la lista de deseos', () => {
  assert.deepStrictEqual(having(/sendApi|['"](PUT|DELETE)['"]/), []);
  assert.deepStrictEqual(having(/\/collection\/folders|database\/search|\}\/stats\/\$\{/), []);
});

test('la política de privacidad y la ficha de la tienda no la prometen', () => {
  for (const text of [read(ROOT, 'privacidad.html'), read(ROOT, 'docs', 'chrome-web-store.md')]) {
    assert.doesNotMatch(text, /Para vos|For you|Gente con mi gusto|colecci[oó]n|collections|recomenda|adding or removing|agregar o sacar/i);
  }
});
