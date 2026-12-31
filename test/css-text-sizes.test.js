/**
 * Cada clase text-[Npx] que usan dashboard.html y js/ debe existir en algún CSS cargado.
 * base.css se genera mirando dashboard.html y js/: si este test falla, correr `npm run build:css`.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const EXT = path.join(__dirname, '..', 'discogs-match-extension');

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(d => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return sourceFiles(p);
    return d.name.endsWith('.js') && !d.name.endsWith('.min.js') ? [p] : [];
  });
}

test('todas las clases text-[Npx] usadas están definidas en el CSS', () => {
  const sources = [path.join(EXT, 'dashboard.html'), ...sourceFiles(path.join(EXT, 'js'))];
  const used = new Set();
  for (const f of sources) {
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/\b((?:sm:|md:|lg:)?text-\[[\d.]+px\])/g)) used.add(m[1]);
  }
  const css = fs.readFileSync(path.join(EXT, 'base.css'), 'utf8');
  const escape = cls => '.' + cls.replace(/[[\]:.]/g, ch => '\\' + ch);
  const missing = [...used].filter(cls => !css.includes(escape(cls))).sort();
  assert.ok(used.size > 10, 'se encontraron clases para revisar');
  assert.deepStrictEqual(missing, []);
});
