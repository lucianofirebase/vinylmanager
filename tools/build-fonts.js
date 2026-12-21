/**
 * Regenera discogs-match-extension/fonts/ (tipografías e íconos guardados dentro de la extensión).
 *   node tools/build-fonts.js
 * Baja de Google Fonts solo latin y latin-ext, y de los íconos (Material Symbols) solo los nombres que aparecen
 * en el código (cruzados con la lista oficial de íconos). Correrlo al usar un ícono nuevo:
 * test/fonts-local.test.js falla si un ícono del código no está en fonts/icon-names.txt.
 * Necesita red (Node 18+, fetch).
 */
const fs = require('fs');
const path = require('path');

const EXT = path.resolve(__dirname, '../discogs-match-extension');
const OUT = path.join(EXT, 'fonts');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const TEXT_CSS = 'https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@300..800&family=JetBrains+Mono:wght@300..800'
  + '&family=Inter+Tight:wght@400..700&family=Inter:wght@400..900&family=Instrument+Serif:ital@0;1&display=swap';
const ICONS_CSS = 'https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=block&icon_names=';
const CODEPOINTS = 'https://raw.githubusercontent.com/google/material-design-icons/master/variablefont/'
  + 'MaterialSymbolsOutlined%5BFILL%2CGRAD%2Copsz%2Cwght%5D.codepoints';

const get = async (url) => {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
};
const woff2 = async (url) => {
  const buf = Buffer.from(await (await get(url)).arrayBuffer());
  if (buf.subarray(0, 4).toString() !== 'wOF2') throw new Error('no es woff2: ' + url);
  return buf;
};

function codeFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'fonts' ? [] : codeFiles(p);
    return /\.(js|html)$/.test(e.name) && !e.name.includes('xlsx') ? [p] : [];
  });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  let css = '/* Tipografías guardadas dentro de la extensión (antes se pedían a Google Fonts en cada apertura).\n'
    + '   Solo latin y latin-ext (español, inglés). Generado por tools/build-fonts.js; licencias OFL / Apache 2.0. */\n';

  const text = await (await get(TEXT_CSS)).text();
  for (const m of text.matchAll(/\/\* ([a-z-]+) \*\/\s*@font-face\s*\{([^}]*)\}/g)) {
    const [, subset, body] = m;
    if (subset !== 'latin' && subset !== 'latin-ext') continue;
    const family = body.match(/font-family:\s*'([^']+)'/)[1];
    const style = body.match(/font-style:\s*(\w+)/)[1];
    const url = body.match(/url\(([^)]+)\)/)[1];
    const file = `${family}-${style}-${subset}.woff2`.replace(/\s+/g, '-').toLowerCase();
    fs.writeFileSync(path.join(OUT, file), await woff2(url));
    css += `/* ${subset} */\n@font-face {${body.replace(url, file)}}\n`;
  }

  const official = new Set((await (await get(CODEPOINTS)).text()).split('\n').map(l => l.split(' ')[0]).filter(Boolean));
  const used = new Set();
  for (const f of codeFiles(EXT)) {
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/[a-z][a-z0-9_]*/g)) if (official.has(m[0])) used.add(m[0]);
  }
  const names = [...used].sort();
  const icons = await (await get(ICONS_CSS + names.join(','))).text();
  const face = icons.match(/@font-face\s*\{([^}]*)\}/)[1];
  const url = face.match(/url\(([^)]+)\)/)[1];
  fs.writeFileSync(path.join(OUT, 'material-symbols-outlined.woff2'), await woff2(url));
  fs.writeFileSync(path.join(OUT, 'icon-names.txt'), names.join(','));
  css += '/* íconos: solo los que usa la app; al usar uno nuevo, correr tools/build-fonts.js */\n'
    + `@font-face {${face.replace(url, 'material-symbols-outlined.woff2')}}\n`
    + (icons.match(/\.material-symbols-outlined\s*\{[^}]*\}/) || [''])[0] + '\n';
  fs.writeFileSync(path.join(OUT, 'fonts.css'), css);
  console.log(`build-fonts: ${names.length} íconos, ${fs.readdirSync(OUT).length} archivos en fonts/`);
})().catch((e) => { console.error(e.message); process.exit(1); });
