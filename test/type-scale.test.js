/**
 * Pocos tamaños de letra y pocos espacios, siempre los mismos. La escala de letra son seis variables de tokens.css (14 a 32 px)
 * y ningún CSS escribe un tamaño suelto; los íconos y los espacios tienen su propia lista corta.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const EXT = path.join(__dirname, '..', 'discogs-match-extension');
const TEXT = [14, 16, 18, 20, 24, 32];
const ICONS = [16, 18, 20, 24, 32, 48];
const SPACES = [0, 1, 2, 4, 6, 8, 12, 16, 20, 24, 32]; // de 33 px para arriba son medidas de una columna o de una barra, no espacios
const loaded = ['dashboard.html', 'popup.html'].flatMap(page =>
  [...fs.readFileSync(path.join(EXT, page), 'utf8').matchAll(/<link rel="stylesheet" href="([^"/]+)"/g)].map(m => m[1]));
const own = [...new Set(loaded)].filter(f => f !== 'base.css');
const read = (f) => fs.readFileSync(path.join(EXT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = (f) => [...read(f).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => [sel.trim().replace(/\s+/g, ' '), body]);
const decls = (body, prop) => [...body.matchAll(new RegExp(`(?:^|[;\\s])(${prop})\\s*:\\s*([^;]+)`, 'g'))].map(m => [m[1], m[2].trim()]);

test('la escala de letra son seis tamaños, de 14 px para arriba', () => {
  const sizes = [...read('tokens.css').matchAll(/--size-[a-z]+:\s*(\d+)px/g)].map(m => Number(m[1]));
  assert.deepStrictEqual(sizes, TEXT);
});

test('los CSS propios usan la escala: ningún tamaño de letra suelto', () => {
  const loose = [];
  for (const f of own) for (const [sel, body] of rules(f)) {
    for (const [, value] of decls(body, 'font-size|font')) {
      const px = /(?:^|\s)([\d.]+)(px|r?em|%)/.exec(value);
      if (!px) continue;
      const icon = /icon|material-symbols|__play|::after/.test(sel) && px[2] === 'px' && ICONS.includes(Number(px[1]));
      if (!icon) loose.push(`${f} ${sel}: ${value}`);
    }
  }
  assert.deepStrictEqual(loose, []);
});

test('las clases de letra generadas (base.css) caen en la misma escala', () => {
  const loose = rules('base.css').filter(([sel]) => /text-/.test(sel)).flatMap(([sel, body]) => decls(body, 'font-size').map(([, v]) => [sel, v]))
    .filter(([, v]) => !TEXT.includes(parseFloat(v) * (/rem/.test(v) ? 16 : 1)));
  assert.deepStrictEqual(loose, []);
});

test('los espacios salen de una lista corta', () => {
  const loose = [];
  for (const f of own) for (const [sel, body] of rules(f)) {
    for (const [prop, value] of decls(body, '(?:padding|margin)(?:-[a-z-]+)?|(?:row-|column-)?gap')) {
      if (prop.startsWith('margin') && value.startsWith('-')) continue; // centra un dibujo o compensa un padding que ya se mira
      for (const [, n] of value.replace(/calc\([^;]*\)/g, '').matchAll(/(-?[\d.]+)px/g)) if (Math.abs(n) <= 32 && !SPACES.includes(Math.abs(n))) loose.push(`${f} ${sel}: ${prop}: ${value}`);
    }
  }
  assert.deepStrictEqual([...new Set(loose)], []);
});

test('las clases de espacio generadas (base.css) salen de la misma lista', () => {
  const loose = rules('base.css').filter(([sel]) => /^\.(?:[a-z]+\\:)?(?:[pm][xytrbl]?|gap|space)-/.test(sel)).flatMap(([sel, body]) =>
    [...body.matchAll(/(?:padding|margin|gap)[a-z-]*:\s*([\d.]+)(rem|px)/g)].map(m => [sel, Number(m[1]) * (m[2] === 'rem' ? 16 : 1)]))
    .filter(([, n]) => n <= 32 && !SPACES.includes(n));
  assert.deepStrictEqual(loose.map(([sel, n]) => `${sel}: ${n}px`), []);
});
