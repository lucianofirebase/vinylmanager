/**
 * Un paréntesis o una llave sin cerrar hace que el navegador ignore el resto del archivo CSS sin avisar.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const EXT = path.join(__dirname, '..', 'discogs-match-extension');

test('los CSS propios cierran todos sus paréntesis y llaves, y existen los que cargan las páginas', () => {
  for (const f of fs.readdirSync(EXT).filter(n => n.endsWith('.css') && n !== 'dashboard.css')) {
    const css = fs.readFileSync(path.join(EXT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const count = (ch) => css.split(ch).length;
    assert.strictEqual(count('('), count(')'), `paréntesis en ${f}`);
    assert.strictEqual(count('{'), count('}'), `llaves en ${f}`);
    for (const decl of css.split(/[;{}]/)) assert.strictEqual(decl.split('(').length, decl.split(')').length, `${f}: ${decl.trim().slice(0, 100)}`);
  }
  for (const page of ['dashboard.html', 'popup.html']) {
    for (const [, href] of fs.readFileSync(path.join(EXT, page), 'utf8').matchAll(/<link rel="stylesheet" href="([^"]+)"/g)) {
      assert.ok(fs.existsSync(path.join(EXT, href)), `${page}: ${href}`);
    }
  }
});
