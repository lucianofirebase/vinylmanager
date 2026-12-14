/**
 * Genera discogs-match-extension/utility-gaps.css: las clases de Tailwind que el código usa
 * y que dashboard.css no tiene. dashboard.css se compiló mirando solo dashboard.html y dashboard.js
 * y además tiene CSS propio agregado a mano, así que no se puede regenerar entero sin perder estilos
 * (es CSS legacy protegido, ver .claude/rules/ui.md).
 * Este archivo cubre solo lo que falta (como type-scale.css para los tamaños de texto).
 *
 * Uso: npm run build:css-gaps   (descarga tailwindcss@3.4.19 con npx la primera vez)
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execSync } = require('node:child_process');

const EXT = path.join(__dirname, '..', 'discogs-match-extension');
const OUT = path.join(EXT, 'utility-gaps.css');

// Separa un CSS en bloques de primer nivel: { head, body } (body sin las llaves exteriores).
function topLevelBlocks(css) {
  const blocks = [];
  let depth = 0, start = 0, headEnd = -1;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === '{') { if (depth === 0) headEnd = i; depth++; }
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        blocks.push({ head: css.slice(start, headEnd).trim(), body: css.slice(headEnd + 1, i) });
        start = i + 1;
      }
    }
  }
  return blocks;
}

const stripComments = css => css.replace(/\/\*[\s\S]*?\*\//g, '');
const selectorsOf = head => head.split(',').map(s => s.trim()).filter(Boolean);

function existingSelectors(css) {
  const set = new Set();
  const visit = text => topLevelBlocks(text).forEach(b => {
    if (b.head.startsWith('@media') || b.head.startsWith('@supports')) visit(b.body);
    else selectorsOf(b.head).forEach(s => set.add(s));
  });
  visit(stripComments(css));
  return set;
}

function missingRules(generated, existing, existingKeyframes) {
  const isClassRule = head => selectorsOf(head).every(s => s.startsWith('.'));
  const isNew = head => selectorsOf(head).some(s => !existing.has(s));
  const out = [];
  for (const b of topLevelBlocks(stripComments(generated))) {
    if (b.head.startsWith('@keyframes')) {
      const name = b.head.replace('@keyframes', '').trim();
      if (!existingKeyframes.has(name)) out.push(`${b.head} {${b.body}}`);
    } else if (b.head.startsWith('@media')) {
      const inner = topLevelBlocks(b.body).filter(r => isClassRule(r.head) && isNew(r.head));
      if (inner.length) out.push(`${b.head} {\n${inner.map(r => `  ${r.head} {${r.body}}`).join('\n')}\n}`);
    } else if (isClassRule(b.head) && isNew(b.head)) {
      out.push(`${b.head} {${b.body}}`);
    }
  }
  return out;
}

function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-gaps-'));
  const generatedPath = path.join(tmp, 'tailwind.css');
  // Comando fijo (sin datos de entrada del usuario): versión de Tailwind con la que se compiló dashboard.css.
  execSync(`npx -y tailwindcss@3.4.19 -c tailwind.config.js -i tailwind-input.css -o "${generatedPath}"`, { cwd: EXT, stdio: 'inherit' });

  const current = fs.readFileSync(path.join(EXT, 'dashboard.css'), 'utf8');
  const existingKeyframes = new Set([...current.matchAll(/@keyframes\s+([\w-]+)/g)].map(m => m[1]));
  const rules = missingRules(fs.readFileSync(generatedPath, 'utf8'), existingSelectors(current), existingKeyframes);
  fs.rmSync(tmp, { recursive: true, force: true });

  const header = `/* Generado por tools/build-utility-gaps.js (npm run build:css-gaps). No editar a mano.\n` +
    `   Clases de Tailwind que usa el código y que dashboard.css no incluye. */\n\n`;
  fs.writeFileSync(OUT, (header + rules.join('\n\n') + '\n').replace(/\r?\n/g, '\r\n'));
  console.log(`utility-gaps.css: ${rules.length} reglas`);
}

if (require.main === module) main();
module.exports = { topLevelBlocks, existingSelectors, missingRules };
