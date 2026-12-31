#!/usr/bin/env node
/**
 * Arma el .zip para subir a la Chrome Web Store: dist/discogs-match-extension-store-v<versión>.zip
 *
 *   node tools/build-store-zip.js                 paquete normal (actualizaciones)
 *   node tools/build-store-zip.js --first-upload  primera subida: agrega keys/discogs-match-extension.pem
 *                                                 como key.pem, para que la tienda conserve el ID actual
 *                                                 (kakkfindfpnbdppeekefacbnbjbejlio, el que acepta el Worker)
 *
 * - Controla los límites de nombre y descripción en cada idioma de _locales/ (que va en el zip).
 * - Saca el campo "key" del manifest (la tienda no lo acepta: el ID lo fija ella o key.pem).
 * - Deja afuera lo que no es de la extensión: _metadata/, dashboard.css (diseño viejo, ya no se carga), fuentes de Tailwind, generador de íconos, README,
 *   yt-relay.html (se sirve desde GitHub Pages) y cualquier .zip.
 * - Usa el tar.exe de Windows (bsdtar), que escribe rutas con "/" (Compress-Archive de PowerShell 5 usa "\").
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'discogs-match-extension');
const EXCLUDE = new Set(['_metadata', 'dashboard.css', 'tailwind-input.css', 'tailwind.config.js', 'generate_icons.js', 'README.md', 'yt-relay.html']);
const firstUpload = process.argv.includes('--first-upload');

const manifest = JSON.parse(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8'));
delete manifest.key;
// Límites de la tienda: la subida falla con un error genérico si se pasan.
const LIMITS = { name: 75, short_name: 12, description: 132 };
// Los textos "__MSG_x__" salen de _locales/<idioma>/messages.json: se controla cada idioma.
const localesDir = path.join(SRC, '_locales');
const locales = fs.existsSync(localesDir) ? fs.readdirSync(localesDir) : [];
const messagesOf = (lang) => JSON.parse(fs.readFileSync(path.join(localesDir, lang, 'messages.json'), 'utf8'));
const resolve = (value, messages) => String(value || '').replace(/__MSG_(\w+)__/g, (m, k) => {
  if (!messages[k]) { console.error(`manifest.json: falta "${k}" en _locales.`); process.exit(1); }
  return messages[k].message;
});
for (const lang of locales.length ? locales : [null]) {
  const messages = lang ? messagesOf(lang) : {};
  for (const [field, max] of Object.entries(LIMITS)) {
    const len = [...resolve(manifest[field], messages)].length;
    if (len > max) { console.error(`manifest.json${lang ? ` (${lang})` : ''}: "${field}" tiene ${len} caracteres; la Chrome Web Store acepta hasta ${max}.`); process.exit(1); }
  }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vsm-store-'));
const copy = (from, to) => {
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (EXCLUDE.has(e.name) || e.name.endsWith('.zip')) continue;
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory()) { fs.mkdirSync(b); copy(a, b); } else fs.copyFileSync(a, b);
  }
};
copy(SRC, tmp);
fs.writeFileSync(path.join(tmp, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
if (firstUpload) {
  const pem = path.join(ROOT, 'keys', 'discogs-match-extension.pem');
  if (!fs.existsSync(pem)) { console.error('Falta keys/discogs-match-extension.pem'); process.exit(1); }
  fs.copyFileSync(pem, path.join(tmp, 'key.pem'));
}

const out = path.join(ROOT, 'dist', `discogs-match-extension-store-v${manifest.version}${firstUpload ? '-first-upload' : ''}.zip`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.rmSync(out, { force: true });
const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
execFileSync(tar, ['-a', '-c', '-f', out, '-C', tmp, ...fs.readdirSync(tmp)]);
fs.rmSync(tmp, { recursive: true, force: true });

const kb = Math.round(fs.statSync(out).size / 1024);
console.log(`build-store-zip: ${path.relative(ROOT, out)} (${kb} KB, versión ${manifest.version}${firstUpload ? ', con key.pem' : ''})`);
