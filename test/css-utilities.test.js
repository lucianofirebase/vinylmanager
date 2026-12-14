/**
 * Las clases de Tailwind de layout y alineación que usa el código deben existir en el CSS cargado.
 * dashboard.css se compiló sin mirar js/, así que faltaban (p. ej. text-right: precio y envío
 * quedaban desalineados de sus títulos). utility-gaps.css las agrega: si este test falla,
 * correr `npm run build:css-gaps` y revisar el resultado.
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

const VARIANT = '(?:(?:sm|md|lg|xl|hover|focus|disabled|group-hover):)*';
const UTIL = [
  'text-(?:left|right|center)', 'line-through',
  '(?:w|h|min-w|max-w|min-h|max-h)-\\d+(?:\\.\\d+)?',
  '(?:m|mx|my|mt|mb|ml|mr|p|px|py|pt|pb|pl|pr|gap|gap-x|gap-y)-(?:\\d+(?:\\.\\d+)?|auto)',
  'col-span-\\d+', 'grid-cols-\\d+',
  'justify-(?:start|end|center|between|around)', 'items-(?:start|end|center|baseline|stretch)',
  'overflow-(?:x-|y-)?(?:auto|hidden)'
].join('|');
const TOKEN = new RegExp(`(?<=["'\`\\s])(${VARIANT}(?:${UTIL}))(?=["'\`\\s])`, 'g');

test('las utilidades de layout usadas existen en dashboard.css o utility-gaps.css', () => {
  const sources = [path.join(EXT, 'dashboard.html'), ...sourceFiles(path.join(EXT, 'js'))];
  const used = new Set();
  for (const f of sources) for (const m of fs.readFileSync(f, 'utf8').matchAll(TOKEN)) used.add(m[1]);
  const css = ['dashboard.css', 'utility-gaps.css'].map(f => fs.readFileSync(path.join(EXT, f), 'utf8')).join('\n');
  const escape = cls => '.' + cls.replace(/[[\]:./]/g, ch => '\\' + ch);
  const missing = [...used].filter(cls => !css.includes(escape(cls) + ' ') && !css.includes(escape(cls) + '{') && !css.includes(escape(cls) + ':')).sort();
  assert.ok(used.size > 50, `se encontraron ${used.size} clases para revisar`);
  assert.deepStrictEqual(missing, []);
});
