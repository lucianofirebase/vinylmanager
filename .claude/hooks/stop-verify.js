#!/usr/bin/env node
/**
 * Stop: antes de que Claude dé la tarea por terminada, si hay cambios sin commitear en
 * código de la extensión o en tests, corre la suite completa (unit + globales + smoke + caracterización).
 * Si falla, exit 2: Claude recibe el resumen y sigue trabajando en vez de terminar.
 */
const { spawnSync } = require('node:child_process');

let raw = '';
process.stdin.on('data', (c) => { raw += c; });
process.stdin.on('end', () => {
  let input = {};
  try { input = JSON.parse(raw.replace(/^\uFEFF/, '') || '{}'); } catch {}
  if (input.stop_hook_active) process.exit(0); // evita bucles: ya se bloqueó una vez en este turno

  const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  const status = spawnSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' });
  if (status.status !== 0) process.exit(0);
  const relevant = status.stdout.split(/\r?\n/).some(l =>
    /(discogs-match-extension\/.*\.(js|html)|test\/.*\.(js|html|json)|tools\/.*\.js|package\.json)$/.test(l.trim()));
  if (!relevant) process.exit(0);

  const steps = [
    ['test:unit'], ['check:globals'], ['test:browser']
  ];
  for (const [script] of steps) {
    const r = spawnSync('npm', ['run', '--silent', script], { cwd: root, encoding: 'utf8', shell: true, timeout: 240000 });
    if (r.status !== 0) {
      const out = `${r.stdout || ''}\n${r.stderr || ''}`.split(/\r?\n/).filter(Boolean);
      const tail = out.filter(l => /✖|Error|NUEVO|ERROR|fail/.test(l)).slice(0, 25);
      process.stderr.write(`Verificación final: falló \`npm run ${script}\`.\n${(tail.length ? tail : out.slice(-25)).join('\n')}\n`);
      process.exit(2);
    }
  }
  process.exit(0);
});
