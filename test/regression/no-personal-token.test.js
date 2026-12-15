/**
 * Sin token personal: la única forma de usar la API de Discogs es la cuenta conectada ("Conectar con Discogs",
 * test/regression/discogs-connect.test.js). Lo que guardaban versiones anteriores (token personal, token sacado
 * de la página de Discogs, modo de pruebas) se borra al abrir la app, no se envía y no queda en los registros.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { openDashboard } = require('../helpers/load-dashboard');

const TOKEN = 'TokenPersonalDePrueba1234567890abcdefXYZ';
const SRC = path.join(__dirname, '..', '..', 'discogs-match-extension');
const read = (...p) => fs.readFileSync(path.join(SRC, ...p), 'utf8');

describe('sin token personal', () => {
  let ctx;
  const requests = [];
  const consoleLines = [];
  before(async () => {
    ctx = await openDashboard({
      mode: 'extension',
      // Lo que dejaba guardado una versión anterior, antes de que cargue la app.
      initScript: `localStorage.setItem('discogs_token', '${TOKEN}');
        localStorage.setItem('discogs_client_token', 'cliente${TOKEN}');
        localStorage.setItem('discogs_session_disconnected', 'true');
        chrome.storage.local.set({ discogs_token: '${TOKEN}', discogs_client_token: 'x' });`
    });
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

  test('los tokens y el modo de pruebas de versiones anteriores se borran al abrir la app', async () => {
    const r = await ctx.page.evaluate(async () => ({
      local: ['discogs_token', 'discogs_client_token', 'discogs_session_disconnected'].map(k => localStorage.getItem(k)),
      ext: await new Promise(res => chrome.storage.local.get(['discogs_token', 'discogs_client_token'], res))
    }));
    assert.deepStrictEqual(r, { local: [null, null, null], ext: {} });
  });

  test('sin cuenta conectada, los pedidos a la API salen sin ningún token', async () => {
    await ctx.page.evaluate(() => fetchDirect('https://api.discogs.com/users/Lucho/wants?page=1&per_page=100'));
    assert.strictEqual(requests.at(-1).auth, '');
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

  test('el código no pide, guarda, lee de Discogs ni arma un token', () => {
    const html = read('dashboard.html');
    assert.ok(!/settings-discogs-token|discogs-token-input|developers/.test(html), 'sin campo ni enlace para generar token');
    assert.ok(!/DEFAULT_DISCOGS_TOKEN|getDiscogsAuthHeader|ensureDiscogsClientToken/.test(read('js', 'state.js')));
    assert.ok(!/client_token|getClientToken/.test(read('content.js')), 'no se toma el token de la página de Discogs');
    assert.ok(!/&token=\$\{/.test(read('js', 'scanner.js')), 'scanner.js no agrega el token a la URL');
    assert.ok(!JSON.parse(read('manifest.json')).permissions.includes('cookies'), 'ya no lee cookies de Discogs');
  });
});
