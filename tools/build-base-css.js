/**
 * Genera discogs-match-extension/base.css: las clases de Tailwind que usan dashboard.html y js/, con los colores
 * y la letra de tokens.css (ver tailwind.config.js). Reemplaza a dashboard.css + utility-gaps.css + type-scale.css.
 * Uso: npm run build:css   (descarga tailwindcss@3.4.19 con npx la primera vez)
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execSync } = require('node:child_process');

const EXT = path.join(__dirname, '..', 'discogs-match-extension');
const OUT = path.join(EXT, 'base.css');

// El código pide tamaños de 8.5 a 17 px, pensados para etiquetas en mayúsculas: cada uno va al de la escala de tokens.css que le toca.
const SIZES = { '8.5': 14, '9': 14, '9.5': 14, '10': 14, '10.5': 14, '11': 14, '11.5': 14, '12': 14, '13': 14, '14': 16, '15': 16, '17': 18 };

// Los pasos de 10 y 14 px de Tailwind (2.5 y 3.5) van a los de la lista de espacios de la app: 8, 12 o 16.
function evenSpaces(css) {
  return css.replace(/((?:padding|margin)-?([a-z]*)|(?:row-|column-)?gap): (0\.625|0\.875)rem/g,
    (m, prop, side, rem) => `${prop}: ${rem === '0.875' ? '1rem' : side && prop.startsWith('padding') ? '0.5rem' : '0.75rem'}`);
}

function readable(css) {
  return evenSpaces(css)
    .replace(/(\.(?:sm\\:|md\\:|lg\\:)?text-\\\[[^{]+\{\s*font-size:\s*)([\d.]+)px/g, (m, pre, px) => `${pre}${SIZES[px] || px}px`)
    .replace(/(\.(?:sm\\:|md\\:|lg\\:)?text-xs\s*\{\s*font-size:\s*)0\.75rem/g, '$10.875rem')
    .replace(/(\.(?:sm\\:|md\\:|lg\\:)?text-sm\s*\{\s*font-size:\s*)0\.875rem/g, '$11rem')
    .replace(/(\.(?:sm\\:|md\\:|lg\\:)?text-[34]xl\s*\{\s*font-size:\s*)[\d.]+rem/g, '$12rem')
    .replace(/text-transform: uppercase/g, 'text-transform: none')
    .replace(/font-weight: 900/g, 'font-weight: 800')
    .replace(/font-style: italic/g, 'font-style: normal');
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-base-'));
const generated = path.join(tmp, 'base.css');
const input = path.join(tmp, 'in.css');
fs.writeFileSync(input, '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n');
execSync(`npx -y tailwindcss@3.4.19 -c tailwind.config.js -i "${input}" -o "${generated}"`, { cwd: EXT, stdio: 'inherit' });
const css = readable(fs.readFileSync(generated, 'utf8'));
fs.rmSync(tmp, { recursive: true, force: true });
fs.writeFileSync(OUT, '/* Generado por tools/build-base-css.js (npm run build:css). No editar a mano. */\n' + css);
console.log(`base.css: ${Math.round(css.length / 1024)} KB`);
