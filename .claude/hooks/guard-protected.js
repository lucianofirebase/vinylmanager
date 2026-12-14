#!/usr/bin/env node
/**
 * PreToolUse (Edit|Write|MultiEdit|NotebookEdit): bloquea ediciones a archivos generados o sensibles.
 * Con --only-under=<dir>/ además bloquea cualquier escritura fuera de ese directorio (lo usa el agente qa).
 * Exit 2 = bloquear; el mensaje de stderr le llega a Claude.
 */
const path = require('node:path');

const PROTECTED = [
  [/\.zip$/i, 'los .zip se generan en el release (skill release), no se editan'],
  [/(^|\/)xlsx\.full\.min\.js$/i, 'librería de terceros minificada'],
  [/(^|\/)_metadata\//i, 'metadatos generados por Chrome'],
  [/(^|\/)discogs-match-extension\/dashboard\.css$/i, 'CSS legacy protegido (no se regenera): modificarlo requiere autorización explícita del usuario; los estilos nuevos van en header.css, controls.css, motion.css o theme-noir.css'],
  [/(^|\/)scripts\/config\.json$/i, 'configuración local del usuario'],
  [/(^|\/)package-lock\.json$/i, 'lo mantiene npm'],
  [/(^|\/)tools\/globals-baseline\.json$/i, 'se regenera con `node tools/check-globals.js --update-baseline`, no a mano']
];

let raw = '';
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => {
  let input;
  try { input = JSON.parse(raw.replace(/^\uFEFF/, '') || '{}'); } catch { process.exit(0); }
  const ti = input.tool_input || {};
  const file = ti.file_path || ti.notebook_path || ti.path;
  if (!file) process.exit(0);

  const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  const rel = path.relative(root, path.resolve(root, file)).split(path.sep).join('/');

  for (const [rx, why] of PROTECTED) {
    if (rx.test(rel)) {
      process.stderr.write(`Bloqueado: ${rel} está protegido (${why}).\n`);
      process.exit(2);
    }
  }

  const only = process.argv.find(a => a.startsWith('--only-under='));
  if (only) {
    const dir = only.split('=')[1].replace(/\\/g, '/');
    if (rel.startsWith('..') || !rel.startsWith(dir)) {
      process.stderr.write(`Bloqueado: este agente solo puede escribir dentro de ${dir} (intentó ${rel}).\n`);
      process.exit(2);
    }
  }
  process.exit(0);
});
