/**
 * Las tipografías y los íconos van dentro de la extensión (fonts/): nada se pide a Google Fonts.
 * Los íconos son un recorte con solo los que usa la app: si el código usa uno que no está, se vería su nombre
 * en texto. Al agregar un ícono nuevo: node tools/build-fonts.js
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const EXT = path.resolve(__dirname, '../discogs-match-extension');
const read = (f) => fs.readFileSync(path.join(EXT, f), 'utf8');

function codeFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'fonts' ? [] : codeFiles(p);
    return /\.(js|html)$/.test(e.name) && !e.name.includes('xlsx') ? [p] : [];
  });
}

test('ninguna página de la extensión pide fuentes a Google', () => {
  for (const f of ['dashboard.html', 'popup.html']) {
    assert.doesNotMatch(read(f), /fonts\.(googleapis|gstatic)\.com/, f);
    assert.match(read(f), /href="fonts\/fonts\.css"/, f);
  }
});

test('cada archivo que nombra fonts.css existe', () => {
  const css = read('fonts/fonts.css');
  const files = [...css.matchAll(/url\(([^)]+)\)/g)].map(m => m[1]);
  assert.ok(files.length >= 10);
  for (const f of files) assert.ok(fs.existsSync(path.join(EXT, 'fonts', f)), f);
});

test('cada ícono que usa el código está en el recorte', () => {
  const inFont = new Set(read('fonts/icon-names.txt').split(','));
  const missing = new Set();
  for (const f of codeFiles(EXT)) {
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/material-symbols-outlined[^>]*>\s*([a-z0-9_]+)\s*</g)) {
      if (!inFont.has(m[1])) missing.add(`${m[1]} (${path.relative(EXT, f)})`);
    }
  }
  assert.deepStrictEqual([...missing], [], 'faltan íconos: correr node tools/build-fonts.js');
});
