#!/usr/bin/env node
/**
 * `node --check` sobre los .js indicados (o sobre todos los de la extensión, tests y tools).
 * Uso: node tools/check-syntax.js [archivo.js ...]
 */
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SKIP = /(?:node_modules|_metadata|xlsx\.full\.min\.js|\.git)/;

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (SKIP.test(p)) continue;
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

const files = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ['discogs-match-extension', 'test', 'tools'].flatMap(d => walk(path.join(ROOT, d)));

let failed = 0;
for (const f of files) {
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  } catch (e) {
    failed++;
    console.error(`Error de sintaxis en ${path.relative(ROOT, f)}:\n${e.stderr.toString()}`);
  }
}
console.log(`check-syntax: ${files.length} archivos, ${failed} con errores.`);
process.exit(failed ? 1 : 0);
