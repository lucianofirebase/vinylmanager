/**
 * Token personal de Discogs (compatibilidad con usuarios que ya lo tienen guardado): viaja en el encabezado
 * Authorization y no en la URL, no aparece en la consola, y no hay token por defecto en el código.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { openDashboard } = require('../helpers/load-dashboard');

const TOKEN = 'TokenPersonalDePrueba1234567890abcdefXYZ';
const SRC = path.join(__dirname, '..', '..', 'discogs-match-extension');

describe('token personal: en el encabezado, nunca en la URL ni en los registros', () => {
  let ctx;
  const requests = [];
  const consoleLines = [];
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    ctx.page.on('console', (m) => consoleLines.push(m.text()));
    await ctx.page.route('https://api.discogs.com/**', (route) => {
      const r = route.request();
      if (r.method() === 'OPTIONS') {
        return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Accept' }, body: '' });
      }
      requests.push({ url: r.url(), auth: r.headers()['authorization'] || '' });
      return route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: '{"wants":[],"pagination":{"pages":1}}' });
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('un usuario con token guardado sigue autenticado, con el token en el encabezado', async () => {
    await ctx.page.evaluate(async (t) => {
      localStorage.setItem('discogs_token', t);
      await fetchDirect('https://api.discogs.com/users/Lucho/wants?page=1&per_page=100', discogsAuthOptions(localStorage.getItem('discogs_token')));
    }, TOKEN);
    const last = requests.at(-1);
    assert.strictEqual(last.auth, `Discogs token=${TOKEN}`);
    assert.ok(!last.url.includes(TOKEN), 'el token no va en la URL');
  });

  test('las URL que se registran en la consola ocultan tokens y claves', async () => {
    await ctx.page.evaluate(async (t) => {
      await fetchDirect(`https://api.discogs.com/users/Lucho/wants?page=2&token=${t}`);
    }, TOKEN);
    const leaked = consoleLines.filter((l) => l.includes(TOKEN));
    assert.deepStrictEqual(leaked, []);
    assert.ok(consoleLines.some((l) => l.includes('token=***')), 'el registro sigue mostrando la URL, sin el valor');
    const r = await ctx.page.evaluate(() => redactUrl('https://x.test/a?key=1&page=2&secret=s&oauth_signature=z#code=abc'));
    assert.strictEqual(r, 'https://x.test/a?key=***&page=2&secret=***&oauth_signature=***#code=***');
  });

  test('no hay token por defecto en el código ni se arma &token= en las URL de la API', () => {
    const state = fs.readFileSync(path.join(SRC, 'js', 'state.js'), 'utf8');
    const scanner = fs.readFileSync(path.join(SRC, 'js', 'scanner.js'), 'utf8');
    assert.ok(!/DEFAULT_DISCOGS_TOKEN/.test(state));
    assert.ok(!/&token=\$\{/.test(scanner), 'scanner.js no agrega el token a la URL');
  });
});
