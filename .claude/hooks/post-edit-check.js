#!/usr/bin/env node
/**
 * PostToolUse (Edit|Write|MultiEdit): después de editar un .js corre `node --check`;
 * si el archivo es de la extensión (o dashboard.html), corre además tools/check-globals.js.
 * Exit 2 = el error le llega a Claude para que lo corrija en el acto.
 */
const path = require('node:path');
const { spawnSync } = require('node:child_process');

let raw = '';
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => {
  let input;
  try { input = JSON.parse(raw.replace(/^\uFEFF/, '') || '{}'); } catch { process.exit(0); }
  const file = (input.tool_input || {}).file_path;
  if (!file) process.exit(0);

  const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  const abs = path.resolve(root, file);
  const rel = path.relative(root, abs).split(path.sep).join('/');
  if (rel.startsWith('..') || /node_modules\//.test(rel)) process.exit(0);

  const problems = [];

  if (rel.endsWith('.js') && !rel.endsWith('xlsx.full.min.js')) {
    const r = spawnSync(process.execPath, ['--check', abs], { encoding: 'utf8' });
    if (r.status !== 0) problems.push(`Error de sintaxis en ${rel}:\n${r.stderr.trim()}`);
  }

  if (/^discogs-match-extension\/(.*\.js|dashboard\.html)$/.test(rel)) {
    const r = spawnSync(process.execPath, [path.join(root, 'tools', 'check-globals.js')], { encoding: 'utf8', cwd: root });
    if (r.status !== 0) problems.push(`check-globals falló tras editar ${rel}:\n${(r.stderr || r.stdout).trim()}`);
  }

  if (problems.length) {
    process.stderr.write(problems.join('\n\n') + '\n');
    process.exit(2);
  }
  process.exit(0);
});
