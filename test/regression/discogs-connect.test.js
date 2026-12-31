/**
 * "Conectar con Discogs" (OAuth 1.0a) en la extensión. El Worker solo firma y los pedidos a Discogs salen
 * de la app (Discogs limita por IP). Se simulan el Worker, Discogs y chrome.identity: sin red.
 * Cubre: no se ofrece sin backend o en la web; conectar; pedidos firmados directo a Discogs sin el token
 * personal; escanear sin token; revocación; cancelar / errores; state ajeno; desconectar.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const BACKEND = 'https://oauth.test';
const CODE = 'C'.repeat(32);
const TICKET = 'T'.repeat(32);
const SESSION = 'S'.repeat(43);
const SECRETS = ['REQSECRET1234', 'ACCSECRET1234'];
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Expose-Headers': 'X-Discogs-Ratelimit-Remaining'
};

async function fakeServices(page) {
  const calls = [];
  const flags = { revoked: false, requestTokenStatus: 200, lastState: '' };
  const reply = (route, status, body, extra = {}) => route.fulfill({ status, headers: { ...CORS, ...extra }, contentType: typeof body === 'string' ? 'text/plain' : 'application/json', body: typeof body === 'string' ? body : JSON.stringify(body) });

  // Worker simulado: devuelve "firmas" fijas y controla códigos, ticket y sesión.
  await page.route(`${BACKEND}/**`, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS, body: '' });
    const url = new URL(req.url());
    if (url.pathname === '/__test/last-state') return reply(route, 200, flags.lastState);
    const body = JSON.parse(req.postData() || '{}');
    calls.push({ to: 'backend', path: url.pathname, auth: req.headers()['authorization'] || '', body });
    switch (url.pathname) {
      case '/oauth/begin':
        flags.lastState = body.state;
        return reply(route, 200, { url: 'https://api.discogs.com/oauth/request_token', method: 'POST', authorization: 'OAuth begin-sig' });
      case '/oauth/pending':
        return body.token === 'REQTOKEN1234' && body.state === flags.lastState
          ? reply(route, 200, { authorizeUrl: 'https://www.discogs.com/oauth/authorize?oauth_token=REQTOKEN1234' })
          : reply(route, 400, { error: 'request' });
      case '/oauth/exchange':
        return body.code === CODE
          ? reply(route, 200, { url: 'https://api.discogs.com/oauth/access_token', method: 'POST', authorization: 'OAuth exchange-sig', ticket: TICKET })
          : reply(route, 400, { error: 'code' });
      case '/oauth/session':
        return body.ticket === TICKET && body.token === 'ACCTOKEN1234' && body.secret === 'ACCSECRET1234'
          ? reply(route, 200, { session: SESSION, identity: { url: 'https://api.discogs.com/oauth/identity', authorization: 'OAuth identity-sig' } })
          : reply(route, 400, { error: 'code' });
      case '/oauth/sign': {
        if (req.headers()['authorization'] !== `Bearer ${SESSION}`) return reply(route, 401, { error: 'session' });
        const u = new URL(body.url);
        u.searchParams.delete('token');
        return reply(route, 200, { url: u.toString(), authorization: 'OAuth sign-sig' });
      }
      case '/oauth/logout': return reply(route, 200, { ok: true });
      default: return reply(route, 404, { error: 'x' });
    }
  });

  // Discogs simulado: solo acepta las "firmas" del Worker simulado.
  await page.route('https://api.discogs.com/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS, body: '' });
    const url = new URL(req.url());
    const auth = req.headers()['authorization'] || '';
    calls.push({ to: 'discogs', method: req.method(), url: req.url(), auth });
    if (url.pathname === '/oauth/request_token') {
      if (flags.requestTokenStatus !== 200) return reply(route, flags.requestTokenStatus, 'You are making requests too quickly.');
      return auth === 'OAuth begin-sig' ? reply(route, 200, 'oauth_token=REQTOKEN1234&oauth_token_secret=REQSECRET1234&oauth_callback_confirmed=true') : reply(route, 401, 'bad');
    }
    if (url.pathname === '/oauth/access_token') {
      return auth === 'OAuth exchange-sig' ? reply(route, 200, 'oauth_token=ACCTOKEN1234&oauth_token_secret=ACCSECRET1234') : reply(route, 401, 'bad');
    }
    if (url.pathname === '/oauth/identity') return auth === 'OAuth identity-sig' ? reply(route, 200, { id: 42, username: 'Lucho' }) : reply(route, 401, {});
    if (auth !== 'OAuth sign-sig' || flags.revoked) return reply(route, 401, { message: 'You must authenticate to access this resource.' });
    return reply(route, 200, { via: 'discogs-directo', path: url.pathname, search: url.search }, { 'X-Discogs-Ratelimit-Remaining': '58' });
  });
  return { calls, flags };
}

const slotText = (page, name) => page.evaluate((n) => {
  const el = document.querySelector(`[data-discogs-connect="${n}"]`);
  return { hidden: el.hidden, text: el.textContent.replace(/\s+/g, ' ').trim() };
}, name);
const clickAction = (page, action) => page.evaluate((a) => document.querySelector(`[data-discogs-connect="settings"] [data-discogs-action="${a}"]`).click(), action);
const waitSettingsText = (page, re) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-discogs-connect="settings"]').textContent), re.source);

describe('conectar con Discogs (OAuth, la extensión hace los pedidos)', () => {
  let ctx, svc;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    svc = await fakeServices(ctx.page);
    await ctx.page.evaluate((backend) => {
      window.__toasts = [];
      window.showToast = (m) => window.__toasts.push(String(m));
      window.__identity = { urls: [], next: null };
      // Como chrome.identity: abre la autorización y devuelve la URL final (la del callback del Worker).
      chrome.identity = {
        getRedirectURL: (p) => 'https://abcdefghijklmnop.chromiumapp.org/' + p,
        launchWebAuthFlow: async ({ url }) => {
          window.__identity.urls.push(url);
          const n = window.__identity.next;
          if (n instanceof Error) throw n;
          const state = await (await fetch(backend + '/__test/last-state')).text();
          return n.replace('STATE', state);
        }
      };
    }, BACKEND);
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('sin backend, o en la web (sin chrome.identity), no se ofrece el botón y se avisa que es para la extensión', async () => {
    const r = await ctx.page.evaluate((backend) => {
      const hiddenAll = () => [...document.querySelectorAll('[data-discogs-connect]')].map(el =>
        !el.hidden && !el.querySelector('[data-discogs-action]') && /usá la extensión de Chrome/.test(el.textContent));
      DiscogsOAuth.configure({ backendUrl: '' });
      DiscogsConnectUI.render();
      const noBackend = { configured: DiscogsOAuth.isConfigured(), slots: hiddenAll() };
      DiscogsOAuth.configure({ backendUrl: backend });
      const identity = chrome.identity;
      delete chrome.identity;
      DiscogsConnectUI.render();
      const web = { configured: DiscogsOAuth.isConfigured(), slots: hiddenAll() };
      chrome.identity = identity;
      DiscogsConnectUI.render();
      return { noBackend, web, extension: DiscogsOAuth.isConfigured() };
    }, BACKEND);
    assert.deepStrictEqual(r, { noBackend: { configured: false, slots: [true, true] }, web: { configured: false, slots: [true, true] }, extension: true });
  });

  test('el primer inicio no tiene token ni usuario manual, y sin cuenta no deja cargar la lista', async () => {
    const r = await ctx.page.evaluate(() => ({
      tokenFields: document.querySelectorAll('#settings-discogs-token, #discogs-token-input').length,
      manualUser: document.querySelectorAll('#wizard-manual-username, #manual-username, #wizard-detection-status').length,
      syncDisabled: document.getElementById('wizard-sync-btn').disabled,
      user: state.username,
      header: document.getElementById('username-display') ? document.getElementById('username-display').textContent : 'Sin cuenta'
    }));
    assert.deepStrictEqual(r, { tokenFields: 0, manualUser: 0, syncDisabled: true, user: '', header: 'Sin cuenta' });
  });

  test('conectar: Discogs recibe los pedidos desde la app, firmados por el Worker, y vuelve conectado', async () => {
    assert.match((await slotText(ctx.page, 'settings')).text, /Conectar con Discogs .*No hace falta generar ningún token/);
    await ctx.page.evaluate((code) => { window.__identity.next = 'https://abcdefghijklmnop.chromiumapp.org/discogs#vsm_oauth=ok&code=' + code + '&state=STATE'; }, CODE);
    svc.calls.length = 0;
    await clickAction(ctx.page, 'connect');
    await ctx.page.waitForFunction(() => DiscogsOAuth.isConnected());
    const steps = svc.calls.map(c => c.to === 'backend' ? 'worker ' + c.path : 'discogs ' + new URL(c.url).pathname);
    assert.deepStrictEqual(steps, ['worker /oauth/begin', 'discogs /oauth/request_token', 'worker /oauth/pending', 'worker /oauth/exchange', 'discogs /oauth/access_token', 'worker /oauth/session', 'discogs /oauth/identity']);
    const begin = svc.calls[0].body;
    assert.strictEqual(begin.return, 'https://abcdefghijklmnop.chromiumapp.org/discogs');
    assert.match(begin.state, /^[A-Za-z0-9_-]{32}$/);
    const r = await ctx.page.evaluate(() => ({
      authorizeUrl: window.__identity.urls.at(-1),
      username: state.username,
      syncEnabled: !document.getElementById('wizard-sync-btn').disabled,
      toast: window.__toasts.at(-1),
      stored: JSON.stringify(localStorage) + JSON.stringify(sessionStorage)
    }));
    assert.strictEqual(r.authorizeUrl, 'https://www.discogs.com/oauth/authorize?oauth_token=REQTOKEN1234');
    assert.strictEqual(r.username, 'Lucho');
    assert.strictEqual(r.syncEnabled, true, 'con la cuenta conectada se puede cargar la lista');
    assert.match(r.toast, /Cuenta de Discogs conectada: Lucho/);
    for (const s of SECRETS) assert.ok(!r.stored.includes(s), `la app no guarda ${s}`);
    assert.match((await slotText(ctx.page, 'wizard')).text, /Conectado con Discogs como Lucho Desconectar/);
  });

  test('con la cuenta conectada, cada pedido se firma en el Worker y va directo a Discogs, sin el token personal', async () => {
    svc.calls.length = 0;
    const r = await ctx.page.evaluate(async () => {
      const text = await fetchDirect('https://api.discogs.com/users/Lucho/wants?page=1&per_page=100&token=PERSONAL123');
      return { body: JSON.parse(text), remaining: discogsRateLimiter.state.remaining };
    });
    assert.deepStrictEqual(r.body, { via: 'discogs-directo', path: '/users/Lucho/wants', search: '?page=1&per_page=100' });
    const sign = svc.calls.find(c => c.path === '/oauth/sign');
    assert.strictEqual(sign.auth, `Bearer ${SESSION}`);
    const toDiscogs = svc.calls.filter(c => c.to === 'discogs');
    assert.strictEqual(toDiscogs.length, 1);
    assert.strictEqual(toDiscogs[0].auth, 'OAuth sign-sig');
    assert.ok(!JSON.stringify(svc.calls).includes('PERSONAL123'), 'el token personal no viaja');
    assert.ok(r.remaining !== null, 'el limitador lee los encabezados de Discogs');
    const logText = await ctx.page.evaluate(() => (document.getElementById('log-container') || document.body).textContent);
    assert.ok(!logText.includes(SESSION));
  });

  test('con la cuenta conectada se puede escanear', async () => {
    const r = await ctx.page.evaluate(() => {
      localStorage.setItem('buyer_country', 'Uruguay');
      window.__alerts = [];
      window.alert = (m) => window.__alerts.push(String(m));
      return { ok: checkScanPrerequisites(), alerts: window.__alerts };
    });
    assert.deepStrictEqual(r, { ok: true, alerts: [] });
  });

  test('si Discogs rechaza la cuenta (acceso revocado), se desconecta, avisa y borra la sesión del Worker', async () => {
    svc.flags.revoked = true;
    svc.calls.length = 0;
    const r = await ctx.page.evaluate(async () => {
      try { await fetchDirect('https://api.discogs.com/users/Lucho/wants?page=1'); } catch (e) { /* esperado */ }
      return { connected: DiscogsOAuth.isConnected(), toast: window.__toasts.at(-1) };
    });
    svc.flags.revoked = false;
    assert.strictEqual(r.connected, false);
    assert.match(r.toast, /venció o fue revocada/);
    for (let i = 0; i < 100 && !svc.calls.some(c => c.path === '/oauth/logout'); i++) await new Promise(res => setTimeout(res, 20));
    assert.strictEqual(svc.calls.find(c => c.path === '/oauth/logout').auth, `Bearer ${SESSION}`);
    assert.match((await slotText(ctx.page, 'settings')).text, /Conectar con Discogs .*venció o fue revocada/);
  });

  test('cancelar, Discogs saturado (429) o un state ajeno muestran el motivo y no conectan', async () => {
    // La ventana de autorización termina sin volver: no se asume que el usuario canceló, y el registro guarda
    // el motivo de Chrome y cuánto estuvo abierta.
    await ctx.page.evaluate(() => { window.__logs = []; const orig = window.log; window.log = (m, t) => { window.__logs.push(String(m)); return orig(m, t); }; });
    await ctx.page.evaluate(() => { window.__identity.next = new Error('The user did not approve access.'); });
    await clickAction(ctx.page, 'connect');
    await waitSettingsText(ctx.page, /La ventana de Discogs se cerró antes de terminar/);
    assert.ok((await ctx.page.evaluate(() => window.__logs)).some(l => /\(window: The user did not approve access\.; \d+ s\)/.test(l)));

    await ctx.page.evaluate(() => { window.__identity.next = 'https://abcdefghijklmnop.chromiumapp.org/discogs#vsm_oauth=error&reason=denied&state=STATE'; });
    await clickAction(ctx.page, 'connect');
    await waitSettingsText(ctx.page, /Cancelaste la autorización/);

    svc.flags.requestTokenStatus = 429;
    await ctx.page.evaluate(() => { window.__logs = []; });
    await clickAction(ctx.page, 'connect');
    await waitSettingsText(ctx.page, /No se pudo iniciar la conexión/);
    svc.flags.requestTokenStatus = 200;
    assert.ok((await ctx.page.evaluate(() => window.__logs)).some(l => /request_token, Discogs 429/.test(l)));

    const exchangesBefore = svc.calls.filter(c => c.path === '/oauth/exchange').length;
    await ctx.page.evaluate((code) => { window.__identity.next = 'https://abcdefghijklmnop.chromiumapp.org/discogs#vsm_oauth=ok&code=' + code + '&state=OTRO_STATE_DE_UN_ATACANTE'; }, CODE);
    await clickAction(ctx.page, 'connect');
    await waitSettingsText(ctx.page, /no se inició desde esta ventana/);
    assert.strictEqual(svc.calls.filter(c => c.path === '/oauth/exchange').length, exchangesBefore, 'el código ajeno no se canjea');
    assert.strictEqual(await ctx.page.evaluate(() => DiscogsOAuth.isConnected()), false);
  });

  test('desconectar borra la sesión acá y en el Worker', async () => {
    await ctx.page.evaluate((code) => { window.__identity.next = 'https://abcdefghijklmnop.chromiumapp.org/discogs#vsm_oauth=ok&code=' + code + '&state=STATE'; }, CODE);
    await clickAction(ctx.page, 'connect');
    await ctx.page.waitForFunction(() => DiscogsOAuth.isConnected());
    svc.calls.length = 0;
    await clickAction(ctx.page, 'disconnect');
    await ctx.page.waitForFunction(() => !DiscogsOAuth.isConnected());
    for (let i = 0; i < 100 && !svc.calls.some(c => c.path === '/oauth/logout'); i++) await new Promise(res => setTimeout(res, 20));
    assert.strictEqual(svc.calls.find(c => c.path === '/oauth/logout').auth, `Bearer ${SESSION}`);
    assert.strictEqual(await ctx.page.evaluate(() => localStorage.getItem('discogs_oauth')), null);
    assert.match((await slotText(ctx.page, 'wizard')).text, /Conectar con Discogs/);
    const after = await ctx.page.evaluate(() => ({ user: state.username, syncDisabled: document.getElementById('wizard-sync-btn').disabled }));
    assert.deepStrictEqual(after, { user: '', syncDisabled: true });
    const pre = await ctx.page.evaluate(() => { window.__alerts = []; const ok = checkScanPrerequisites(); return { ok, alert: window.__alerts[0] }; });
    assert.strictEqual(pre.ok, false);
    assert.match(pre.alert, /Conectá tu cuenta de Discogs/);
  });
});
