/**
 * Una llamada protegida ("typeof window.X === 'function'") a una función que no existe no da error: simplemente
 * no hace nada. Así quedó roto "Desconectar" (llamaba a goToOnboardChoiceStep, que nunca existió).
 * Este test busca esas llamadas en todos los scripts del dashboard.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', 'discogs-match-extension');
const html = fs.readFileSync(path.join(root, 'dashboard.html'), 'utf8');
const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]).filter(s => !/xlsx/.test(s));
const src = Object.fromEntries(scripts.map(s => [s, fs.readFileSync(path.join(root, s), 'utf8')]));
const all = Object.values(src).join('\n');

const defined = new Set();
const patterns = [
  /function\s+([A-Za-z_$][\w$]*)/g,
  /(?:window|global|globalThis)\.([A-Za-z_$][\w$]*)\s*=/g,
  /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/g,
  /\b([A-Za-z_$][\w$]*)\s*(?::|=)\s*(?:async\s*)?(?:function|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>|[A-Za-z_$][\w$]*\s*[,}\n])/g,
  /^\s+(?:async\s+)?([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{/gm
];
for (const re of patterns) for (const m of all.matchAll(re)) defined.add(m[1]);

// Funciones del navegador o de parámetros que se protegen a propósito (no son del proyecto).
const EXTERNAL = new Set(['fetchFn', 'launchWebAuthFlow', 'getRedirectURL', 'aspCacheResolver', 'matchMedia', 'animate', 'startViewTransition', 'preventDefault']);

test('ningún typeof ... === "function" apunta a una función que no existe', () => {
  const ghosts = [];
  for (const [file, text] of Object.entries(src)) {
    text.split('\n').forEach((line, i) => {
      for (const m of line.matchAll(/typeof\s+((?:[A-Za-z_$][\w$]*\.)*)([A-Za-z_$][\w$]*)\s*[!=]==?\s*['"]function['"]/g)) {
        if (!defined.has(m[2]) && !EXTERNAL.has(m[2])) ghosts.push(`${file}:${i + 1} ${m[1]}${m[2]}`);
      }
    });
  }
  assert.deepStrictEqual(ghosts, []);
});

test('el test detecta el caso de Desconectar', () => {
  const line = "if (typeof window.goToOnboardChoiceStep === 'function') window.goToOnboardChoiceStep();";
  const m = line.match(/typeof\s+((?:[A-Za-z_$][\w$]*\.)*)([A-Za-z_$][\w$]*)\s*[!=]==?\s*['"]function['"]/);
  assert.ok(m && !defined.has(m[2]));
});
