/**
 * Permisos de la extensión: los mínimos. Cada permiso de más es un aviso al instalar ("tabs" = leer tu historial;
 * "declarativeNetRequest" = bloquear contenido en cualquier página). Con el permiso sobre discogs.com alcanza.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const EXT = path.join(__dirname, '../discogs-match-extension');
const manifest = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
const extensionId = [...crypto.createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex').slice(0, 32)]
  .map(c => String.fromCharCode(97 + parseInt(c, 16))).join('');

test('el manifest pide solo los permisos que se usan', () => {
  assert.deepStrictEqual([...manifest.permissions].sort(), ['declarativeNetRequestWithHostAccess', 'identity', 'scripting', 'storage', 'unlimitedStorage']);
});

test('la regla de red solo toca los pedidos de la propia extensión', () => {
  const rules = JSON.parse(fs.readFileSync(path.join(EXT, 'rules.json'), 'utf8'));
  rules.forEach(r => assert.deepStrictEqual(r.condition.initiatorDomains, [extensionId]));
});

test('cada permiso está justificado en los textos de la tienda', () => {
  const doc = fs.readFileSync(path.join(__dirname, '../docs/chrome-web-store.md'), 'utf8');
  manifest.permissions.forEach(p => assert.ok(doc.includes('| `' + p + '`'), p));
  assert.ok(!doc.includes('| `tabs` |'));
});
