/**
 * "Conectar con Discogs" (OAuth 1.0a) en la app: sin backend configurado no aparece y nada cambia; con
 * backend, la extensión conecta con chrome.identity, la web vuelve con #vsm_oauth=…, los pedidos a la API
 * pasan firmados por el backend (sin el token personal), y desconectar / revocar / cancelar se manejan.
 * Backend y chrome.identity simulados: sin red.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const BACKEND = 'https://oauth.test';
const CODE = 'C'.repeat(32);
const SESSION = 'S'.repeat(43);

async function fakeBackend(page) {
  const calls = [];
  let revoked = false;
  await page.route(`${BACKEND}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() !== 'OPTIONS') calls.push({ method: req.method(), path: url.pathname + url.search, auth: req.headers()['authorization'] || '', body: req.postData() || '' });
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'X-Discogs-Ratelimit-Remaining', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    if (url.pathname === '/oauth/session') {
      const ok = JSON.parse(req.postData() || '{}').code === CODE;
      return route.fulfill({ status: ok ? 200 : 400, headers: cors, contentType: 'application/json', body: JSON.stringify(ok ? { session: SESSION, username: 'Lucho' } : { error: 'code' }) });
    }
    if (url.pathname === '/oauth/logout') return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '{"ok":true}' });
    if (url.pathname.startsWith('/api/')) {
      if (revoked) return route.fulfill({ status: 401, headers: cors, contentType: 'application/json', body: '{"error":"session"}' });
      return route.fulfill({ status: 200, headers: { ...cors, 'X-Discogs-Ratelimit-Remaining': '58' }, contentType: 'application/json', body: JSON.stringify({ via: 'backend', path: url.pathname, search: url.search }) });
    }
    return route.fulfill({ status: 404, headers: cors, body: '' });
  });
  return { calls, revoke: () => { revoked = true; } };
}

const slotText = (page, name) => page.evaluate((n) => {
  const el = document.querySelector(`[data-discogs-connect="${n}"]`);
  return { hidden: el.hidden, text: el.textContent.replace(/\s+/g, ' ').trim() };
}, name);

describe('conectar con Discogs (OAuth)', () => {
  let ctx, backend;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    backend = await fakeBackend(ctx.page);
    await ctx.page.evaluate(() => {
      window.__toasts = [];
      window.showToast = (m) => window.__toasts.push(String(m));
      window.__identity = { urls: [], next: null };
      chrome.identity = {
        getRedirectURL: (p) => 'https://abcdefghijklmnop.chromiumapp.org/' + p,
        // Como el backend real: devuelve el state que recibió en /oauth/start.
        launchWebAuthFlow: async ({ url }) => {
          window.__identity.urls.push(url);
          const n = window.__identity.next;
          if (n instanceof Error) throw n;
          return n.replace('STATE', new URL(url).searchParams.get('state'));
        }
      };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('sin backend configurado no se ofrece y los pedidos siguen como antes', async () => {
    const r = await ctx.page.evaluate(() => {
      DiscogsOAuth.configure({ backendUrl: '' });
      DiscogsConnectUI.render();
      return {
      configured: DiscogsOAuth.isConfigured(),
      slots: [...document.querySelectorAll('[data-discogs-connect]')].map(el => el.hidden && el.innerHTML === '')
      };
    });
    assert.strictEqual(r.configured, false);
    assert.deepStrictEqual(r.slots, [true, true]);
  });

  test('extensión: "Conectar con Discogs" abre la autorización y vuelve con la cuenta conectada', async () => {
    await ctx.page.evaluate((b) => { DiscogsOAuth.configure({ backendUrl: b }); DiscogsConnectUI.render(); }, BACKEND);
    const before = await slotText(ctx.page, 'settings');
    assert.strictEqual(before.hidden, false);
    assert.match(before.text, /Conectar con Discogs .*No hace falta generar ningún token/);

    await ctx.page.evaluate((code) => { window.__identity.next = 'https://abcdefghijklmnop.chromiumapp.org/discogs#vsm_oauth=ok&code=' + code + '&state=STATE'; }, CODE);
    await ctx.page.evaluate(() => document.querySelector('[data-discogs-connect="settings"] [data-discogs-action="connect"]').click());
    await ctx.page.waitForFunction(() => DiscogsOAuth.isConnected());
    const r = await ctx.page.evaluate(() => ({
      startUrl: window.__identity.urls[0],
      username: state.username,
      stored: localStorage.getItem('discogs_username'),
      toast: window.__toasts.at(-1)
    }));
    const start = new URL(r.startUrl);
    assert.strictEqual(start.origin + start.pathname, 'https://oauth.test/oauth/start');
    assert.strictEqual(start.searchParams.get('return'), 'https://abcdefghijklmnop.chromiumapp.org/discogs');
    assert.match(start.searchParams.get('state'), /^[A-Za-z0-9_-]{32}$/);
    assert.strictEqual(r.username, 'Lucho');
    assert.strictEqual(r.stored, 'Lucho');
    assert.match(r.toast, /Cuenta de Discogs conectada: Lucho/);
    assert.match((await slotText(ctx.page, 'wizard')).text, /Conectado con Discogs como Lucho Desconectar/);
    const exchange = backend.calls.find(c => c.path === '/oauth/session');
    assert.deepStrictEqual(JSON.parse(exchange.body), { code: CODE });
  });

  test('con la cuenta conectada, los pedidos a la API van firmados por el backend y sin el token personal', async () => {
    const r = await ctx.page.evaluate(async () => {
      const text = await fetchDirect('https://api.discogs.com/users/Lucho/wants?page=1&per_page=100&token=PERSONAL123');
      return { body: JSON.parse(text), remaining: discogsRateLimiter.state.remaining };
    });
    assert.deepStrictEqual(r.body, { via: 'backend', path: '/api/users/Lucho/wants', search: '?page=1&per_page=100' });
    const call = backend.calls.filter(c => c.path.startsWith('/api/')).at(-1);
    assert.strictEqual(call.auth, `Bearer ${SESSION}`);
    assert.ok(!call.path.includes('PERSONAL123'), 'el token personal no viaja al backend');
    assert.ok(r.remaining !== null, 'el limitador lee los encabezados que reenvía el backend');
    // La sesión no se escribe en el registro de la app.
    const logText = await ctx.page.evaluate(() => (document.getElementById('log-container') || document.body).textContent);
    assert.ok(!logText.includes(SESSION));
  });

  test('con la cuenta conectada se puede escanear sin token personal', async () => {
    const r = await ctx.page.evaluate(() => {
      ['discogs_token', 'discogs_client_token'].forEach(k => localStorage.removeItem(k));
      localStorage.setItem('buyer_country', 'Uruguay');
      window.__alerts = [];
      window.alert = (m) => window.__alerts.push(String(m));
      return { personal: getDiscogsAuthHeader(), ok: checkScanPrerequisites(), alerts: window.__alerts };
    });
    assert.deepStrictEqual(r, { personal: null, ok: true, alerts: [] });
  });

  test('si Discogs revoca el acceso, se desconecta solo y avisa', async () => {
    backend.revoke();
    const r = await ctx.page.evaluate(async () => {
      try { await fetchDirect('https://api.discogs.com/users/Lucho/wants?page=1'); } catch (e) { /* esperado */ }
      return { connected: DiscogsOAuth.isConnected(), toast: window.__toasts.at(-1) };
    });
    assert.strictEqual(r.connected, false);
    assert.match(r.toast, /venció o fue revocada/);
    assert.match((await slotText(ctx.page, 'settings')).text, /Conectar con Discogs .*venció o fue revocada/);
  });

  test('cancelar la ventana de autorización o un error del backend muestran el motivo', async () => {
    await ctx.page.evaluate(() => { window.__identity.next = new Error('The user did not approve access.'); });
    await ctx.page.evaluate(() => document.querySelector('[data-discogs-connect="settings"] [data-discogs-action="connect"]').click());
    await ctx.page.waitForFunction(() => /Cancelaste la autorización/.test(document.querySelector('[data-discogs-connect="settings"]').textContent));
    await ctx.page.evaluate(() => { window.__identity.next = 'https://abcdefghijklmnop.chromiumapp.org/discogs#vsm_oauth=error&reason=access_token&state=STATE'; });
    await ctx.page.evaluate(() => document.querySelector('[data-discogs-connect="settings"] [data-discogs-action="connect"]').click());
    await ctx.page.waitForFunction(() => /Discogs no confirmó la autorización/.test(document.querySelector('[data-discogs-connect="settings"]').textContent));
    assert.strictEqual(await ctx.page.evaluate(() => DiscogsOAuth.isConnected()), false);
  });

  test('extensión: una vuelta con otro state no se acepta ni se canjea', async () => {
    const before = backend.calls.filter(c => c.path === '/oauth/session').length;
    await ctx.page.evaluate((code) => { window.__identity.next = 'https://abcdefghijklmnop.chromiumapp.org/discogs#vsm_oauth=ok&code=' + code + '&state=OTRO_STATE_DE_UN_ATACANTE'; }, CODE);
    await ctx.page.evaluate(() => document.querySelector('[data-discogs-connect="settings"] [data-discogs-action="connect"]').click());
    await ctx.page.waitForFunction(() => /no se inició desde esta ventana/.test(document.querySelector('[data-discogs-connect="settings"]').textContent));
    assert.strictEqual(await ctx.page.evaluate(() => DiscogsOAuth.isConnected()), false);
    assert.strictEqual(backend.calls.filter(c => c.path === '/oauth/session').length, before, 'el código no se canjea');
  });

  test('web: un enlace con un código ajeno (sin conexión iniciada acá) no conecta otra cuenta', async () => {
    const r = await ctx.page.evaluate(async (code) => {
      sessionStorage.removeItem('discogs_oauth_state');
      history.replaceState(null, '', location.pathname + '#vsm_oauth=ok&code=' + code + '&state=' + 'z'.repeat(32));
      await DiscogsConnectUI.handleReturn();
      return { connected: DiscogsOAuth.isConnected(), hash: location.hash };
    }, CODE);
    assert.deepStrictEqual(r, { connected: false, hash: '' });
  });

  test('web: al volver de Discogs con #vsm_oauth=ok se conecta y el código desaparece de la URL', async () => {
    const r = await ctx.page.evaluate(async (code) => {
      // connect() en la web guarda el nonce y navega a Discogs; acá se simula la ida.
      let went = '';
      const identity = chrome.identity;
      delete chrome.identity; // la web no tiene chrome.identity
      DiscogsOAuth.connect({ webReturnUrl: location.href.split('#')[0], navigate: (u) => { went = u; } });
      chrome.identity = identity;
      const state = new URL(went).searchParams.get('state');
      if (sessionStorage.getItem('discogs_oauth_state') !== state) throw new Error('nonce no guardado');
      history.replaceState(null, '', location.pathname + '#vsm_oauth=ok&code=' + code + '&state=' + state);
      await DiscogsConnectUI.handleReturn();
      return { connected: DiscogsOAuth.isConnected(), hash: location.hash, user: window.state.username };
    }, CODE);
    assert.deepStrictEqual(r, { connected: true, hash: '', user: 'Lucho' });
  });

  test('desconectar borra la sesión acá y en el backend', async () => {
    await ctx.page.evaluate(() => document.querySelector('[data-discogs-connect="settings"] [data-discogs-action="disconnect"]').click());
    await ctx.page.waitForFunction(() => !DiscogsOAuth.isConnected());
    // El aviso al backend sale después de borrar la sesión local: esperar a que llegue.
    for (let i = 0; i < 100 && !backend.calls.some(c => c.path === '/oauth/logout'); i++) await new Promise(r => setTimeout(r, 20));
    const logout = backend.calls.filter(c => c.path === '/oauth/logout').at(-1);
    assert.strictEqual(logout.auth, `Bearer ${SESSION}`);
    assert.strictEqual(await ctx.page.evaluate(() => localStorage.getItem('discogs_oauth')), null);
    // Sin cuenta ni token, el aviso pide conectar la cuenta (no un token).
    const pre = await ctx.page.evaluate(() => { window.__alerts = []; const ok = checkScanPrerequisites(); return { ok, alert: window.__alerts[0] }; });
    assert.strictEqual(pre.ok, false);
    assert.match(pre.alert, /Conectá tu cuenta de Discogs/);
    assert.match((await slotText(ctx.page, 'wizard')).text, /Conectar con Discogs/);
  });
});
