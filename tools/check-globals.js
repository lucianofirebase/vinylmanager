#!/usr/bin/env node
/**
 * Revisa las variables/funciones globales declaradas en los scripts que carga dashboard.html
 * (en el orden real de carga) y detecta colisiones entre archivos.
 *
 *  ERROR (siempre falla): un `const`/`let`/`class` de nivel superior que choca con otra
 *    declaración en otro script → en el navegador es un SyntaxError que corta ese script entero.
 *  AVISO (falla solo si es NUEVO): `function`/`var` declarada en dos scripts (la última pisa
 *    a la anterior sin aviso) y reasignaciones `global.X = ...` de facade.js sobre funciones legacy.
 *    Los avisos ya conocidos están en tools/globals-baseline.json.
 *
 * Uso:  node tools/check-globals.js                 → revisa
 *       node tools/check-globals.js --update-baseline → acepta los avisos actuales como conocidos
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const EXT = path.join(ROOT, 'discogs-match-extension');
const BASELINE = path.join(__dirname, 'globals-baseline.json');
const SKIP = new Set(['xlsx.full.min.js']);

const html = fs.readFileSync(path.join(EXT, 'dashboard.html'), 'utf8');
const scripts = [...html.matchAll(/<script\s+[^>]*src="([^"]+)"/g)]
  .map(m => m[1])
  .filter(src => !/^https?:/.test(src) && !SKIP.has(path.basename(src)));

// Declaraciones de nivel superior: empiezan en la columna 0 (el código dentro de IIFEs está indentado).
const DECL = /^(?:(async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)|(class)\s+([A-Za-z_$][\w$]*)|(const|let|var)\s+([A-Za-z_$][\w$]*))/;

const decls = new Map(); // name -> [{file, kind, line}]
const add = (name, rec) => { if (!decls.has(name)) decls.set(name, []); decls.get(name).push(rec); };

for (const src of scripts) {
  const file = path.join(EXT, src);
  if (!fs.existsSync(file)) { console.error(`ERROR: dashboard.html carga ${src}, que no existe.`); process.exitCode = 1; continue; }
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  let inBlockComment = false;
  lines.forEach((line, i) => {
    if (inBlockComment) { if (line.includes('*/')) inBlockComment = false; return; }
    if (/^\s*\/\*/.test(line) && !line.includes('*/')) { inBlockComment = true; return; }
    const m = line.match(DECL);
    if (!m) return;
    if (m[2]) add(m[2], { file: src, kind: 'function', line: i + 1 });
    else if (m[4]) add(m[4], { file: src, kind: 'class', line: i + 1 });
    else if (m[6]) add(m[6], { file: src, kind: m[5], line: i + 1 });
  });
}

const errors = [];
const warnings = []; // {key, msg}

for (const [name, recs] of decls) {
  const files = new Set(recs.map(r => r.file));
  if (files.size < 2) continue;
  const where = recs.map(r => `${r.file}:${r.line} (${r.kind})`).join(', ');
  if (recs.some(r => ['const', 'let', 'class'].includes(r.kind))) {
    errors.push(`"${name}" declarado en varios scripts con const/let/class → SyntaxError en el navegador: ${where}`);
  } else {
    warnings.push({ key: `dup:${name}`, msg: `"${name}" declarado en varios scripts (el último pisa al anterior): ${where}` });
  }
}

// facade.js: global.X = ... sobre algo que ya existe como función legacy de nivel superior
const facadeSrc = scripts.find(s => s.endsWith('facade.js'));
if (facadeSrc) {
  const lines = fs.readFileSync(path.join(EXT, facadeSrc), 'utf8').split(/\r?\n/);
  lines.forEach((line, i) => {
    const m = line.match(/^\s*global\.([A-Za-z_$][\w$]*)\s*=(?!=)/);
    if (!m) return;
    const guarded = /if\s*\(\s*!\s*global\./.test(line) || /if\s*\(\s*!\s*global\./.test(lines[i - 1] || '');
    const legacy = (decls.get(m[1]) || []).filter(r => r.kind === 'function');
    if (legacy.length && !guarded) {
      warnings.push({
        key: `facade:${m[1]}`,
        msg: `facade.js:${i + 1} reasigna "${m[1]}", que ya existe en ${legacy.map(r => `${r.file}:${r.line}`).join(', ')}`
      });
    }
  });
}

if (process.argv.includes('--update-baseline')) {
  const keys = [...new Set(warnings.map(w => w.key))].sort();
  fs.writeFileSync(BASELINE, JSON.stringify({ _comment: 'Avisos conocidos de check-globals.js. Bajar este número es el objetivo; nunca agregar a mano.', known: keys }, null, 2) + '\n');
  console.log(`Baseline actualizado: ${keys.length} avisos conocidos.`);
  process.exit(errors.length ? 1 : 0);
}

const known = new Set(fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, 'utf8')).known : []);
const fresh = warnings.filter(w => !known.has(w.key));
const resolved = [...known].filter(k => !warnings.some(w => w.key === k));

errors.forEach(e => console.error(`ERROR: ${e}`));
fresh.forEach(w => console.error(`NUEVO: ${w.msg}`));
if (resolved.length) console.log(`Resueltos (sacar del baseline con --update-baseline): ${resolved.join(', ')}`);
console.log(`check-globals: ${scripts.length} scripts, ${errors.length} errores, ${fresh.length} avisos nuevos, ${warnings.length - fresh.length} avisos conocidos.`);

if (errors.length || fresh.length) process.exit(1);
