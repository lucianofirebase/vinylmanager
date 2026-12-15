/**
 * Backend de OAuth 1.0a (oauth-worker/): firma, flujo completo contra un Discogs simulado que verifica
 * cada firma, proxy de solo lectura, CORS y validaciones (URL de vuelta, un solo uso, revocación).
 * Sin red: fetch se reemplaza por el Discogs simulado.
 */
const { test, describe, before } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const load = (f) => import(pathToFileURL(path.join(__dirname, '..', 'oauth-worker', 'src', f)).href);

const CONSUMER = { key: 'ck_test', secret: 'cs_test_secret' };
const RETURN_WEB = 'https://lucianofirebase.github.io/vinylmanager/discogs-match-extension/dashboard.html';

function makeEnv() {
  const store = new Map();
  return {
    DISCOGS_CONSUMER_KEY: CONSUMER.key,
    DISCOGS_CONSUMER_SECRET: CONSUMER.secret,
    TOKEN_ENC_KEY: Buffer.alloc(32, 7).toString('base64'),
    ALLOWED_ORIGINS: 'https://lucianofirebase.github.io,chrome-extension://abcdefghijklmnop',
    ALLOWED_RETURN_URLS: 'https://lucianofirebase.github.io/vinylmanager/,https://abcdefghijklmnop.chromiumapp.org/',
    OAUTH_KV: {
      store,
      async get(k) { return store.has(k) ? store.get(k) : null; },
      async put(k, v) { store.set(k, v); },
      async delete(k) { store.delete(k); }
    }
  };
}

// Discogs simulado: emite tokens y rechaza cualquier pedido mal firmado.
function makeDiscogs(oauth1) {
  const calls = [];
  const tokens = { req: { token: 'reqtok', secret: 'reqsecret' }, acc: { token: 'acctok', secret: 'accsecret' } };
  let revoked = false;
  const parseAuth = (h) => Object.fromEntries([...String(h).replace(/^OAuth /, '').matchAll(/(\w+)="([^"]*)"/g)].map(m => [m[1], decodeURIComponent(m[2])]));
  async function verify(method, url, auth, tokenSecret) {
    const p = parseAuth(auth);
    const { oauth_signature: sig, ...rest } = p;
    const expected = await oauth1.hmacSha1Base64(`${oauth1.percentEncode(CONSUMER.secret)}&${oauth1.percentEncode(tokenSecret)}`, oauth1.signatureBaseString(method, url, rest));
    return sig === expected && p.oauth_consumer_key === CONSUMER.key ? p : null;
  }
  async function fetchImpl(url, init = {}) {
    const method = init.method || 'GET';
    const auth = init.headers.Authorization;
    calls.push({ url, method, ua: init.headers['User-Agent'] });
    const u = new URL(url);
    if (u.pathname === '/oauth/request_token') {
      const p = await verify(method, url, auth, '');
      if (!p || !p.oauth_callback) return new Response('bad', { status: 401 });
      return new Response(`oauth_token=${tokens.req.token}&oauth_token_secret=${tokens.req.secret}&oauth_callback_confirmed=true`);
    }
    if (u.pathname === '/oauth/access_token') {
      const p = await verify(method, url, auth, tokens.req.secret);
      if (!p || p.oauth_token !== tokens.req.token || p.oauth_verifier !== 'verif123') return new Response('bad', { status: 401 });
      return new Response(`oauth_token=${tokens.acc.token}&oauth_token_secret=${tokens.acc.secret}`);
    }
    const p = await verify(method, url, auth, tokens.acc.secret);
    if (!p || p.oauth_token !== tokens.acc.token || revoked) return new Response('{"message":"unauthorized"}', { status: 401 });
    if (u.pathname === '/oauth/identity') return Response.json({ id: 42, username: 'Lucho' });
    return new Response(JSON.stringify({ path: u.pathname, query: u.search }), {
      headers: { 'Content-Type': 'application/json', 'X-Discogs-Ratelimit-Remaining': '57', 'X-Secret-Internal': 'no' }
    });
  }
  return { fetchImpl, calls, revoke: () => { revoked = true; } };
}

describe('backend OAuth 1.0a de Discogs', () => {
  let oauth1, worker;
  before(async () => { oauth1 = await load('oauth1.js'); worker = await load('worker.js'); });

  test('firma HMAC-SHA1: ejemplo oficial de la especificación OAuth 1.0', async () => {
    const h = await oauth1.buildAuthorizationHeader({
      method: 'GET', url: 'http://photos.example.net/photos?file=vacation.jpg&size=original',
      consumerKey: 'dpf43f3p2l4k3l03', consumerSecret: 'kd94hf93k423kf44', token: 'nnch734d00sl2jdk', tokenSecret: 'pfkkdhi9sl3r4s00',
      timestamp: 1191242096, nonce: 'kllo9940pd9333jh'
    });
    assert.match(h, /oauth_signature="tR3%2BTy81lMeYAr%2FFid0kMTYa%2FWM%3D"/);
    assert.strictEqual(oauth1.percentEncode("a b!*'()~"), 'a%20b%21%2A%27%28%29~');
  });

  async function connect(env, discogs, ret = RETURN_WEB) {
    const r1 = await worker.handle(new Request(`https://w.example/oauth/start?return=${encodeURIComponent(ret)}`), env, discogs.fetchImpl);
    assert.strictEqual(r1.status, 302);
    assert.strictEqual(r1.headers.get('Location'), 'https://www.discogs.com/oauth/authorize?oauth_token=reqtok');
    const r2 = await worker.handle(new Request('https://w.example/oauth/callback?oauth_token=reqtok&oauth_verifier=verif123'), env, discogs.fetchImpl);
    assert.strictEqual(r2.status, 302);
    const back = new URL(r2.headers.get('Location'));
    const frag = new URLSearchParams(back.hash.slice(1));
    assert.strictEqual(back.origin + back.pathname, ret);
    assert.strictEqual(frag.get('vsm_oauth'), 'ok');
    const r3 = await worker.handle(new Request('https://w.example/oauth/session', { method: 'POST', body: JSON.stringify({ code: frag.get('code') }), headers: { Origin: 'https://lucianofirebase.github.io' } }), env);
    assert.strictEqual(r3.status, 200);
    return { ...(await r3.json()), code: frag.get('code') };
  }

  test('flujo completo: autorizar, volver con código, canjearlo por la sesión', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    const { session, username, code } = await connect(env, discogs);
    assert.strictEqual(username, 'Lucho');
    assert.match(session, /^[A-Za-z0-9_-]{40,}$/);
    // El código es de un solo uso.
    const again = await worker.handle(new Request('https://w.example/oauth/session', { method: 'POST', body: JSON.stringify({ code }) }), env);
    assert.strictEqual(again.status, 400);
    // En KV no queda nada legible: ni la sesión ni los tokens de Discogs.
    const dump = [...env.OAUTH_KV.store.entries()].join('\n');
    for (const secret of [session, 'acctok', 'accsecret', 'reqsecret', CONSUMER.secret]) assert.ok(!dump.includes(secret), `KV no contiene ${secret}`);
    // Todos los pedidos a Discogs llevan un User-Agent propio (lo pide la documentación de la API).
    assert.ok(discogs.calls.every(c => /^VinylStockManager\//.test(c.ua)));
  });

  test('proxy: GET firmado con el token del usuario, sin reenviar ?token=, con encabezados de límite y CORS', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    const { session } = await connect(env, discogs);
    const resp = await worker.handle(new Request('https://w.example/api/users/Lucho/wants?page=2&per_page=100&token=PERSONAL', {
      headers: { Authorization: `Bearer ${session}`, Origin: 'https://lucianofirebase.github.io' }
    }), env, discogs.fetchImpl);
    assert.strictEqual(resp.status, 200);
    const body = await resp.json();
    assert.strictEqual(body.path, '/users/Lucho/wants');
    assert.strictEqual(body.query, '?page=2&per_page=100');
    assert.strictEqual(resp.headers.get('X-Discogs-Ratelimit-Remaining'), '57');
    assert.strictEqual(resp.headers.get('X-Secret-Internal'), null, 'solo pasan los encabezados permitidos');
    assert.strictEqual(resp.headers.get('Access-Control-Allow-Origin'), 'https://lucianofirebase.github.io');
    assert.match(resp.headers.get('Access-Control-Expose-Headers'), /X-Discogs-Ratelimit-Remaining/);
    const me = await worker.handle(new Request('https://w.example/oauth/me', { headers: { Authorization: `Bearer ${session}` } }), env);
    assert.deepStrictEqual(await me.json(), { username: 'Lucho' });
  });

  test('proxy: rechaza sin sesión, métodos de escritura, rutas raras y orígenes no permitidos', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    const { session } = await connect(env, discogs);
    const call = (u, init = {}) => worker.handle(new Request('https://w.example' + u, init), env, discogs.fetchImpl);
    assert.strictEqual((await call('/api/users/x/wants')).status, 401);
    assert.strictEqual((await call('/api/users/x/wants', { headers: { Authorization: 'Bearer ' + 'x'.repeat(43) } })).status, 401);
    assert.strictEqual((await call('/api/users/x/wants/1', { method: 'PUT', headers: { Authorization: `Bearer ${session}` } })).status, 405);
    assert.strictEqual((await call('/api/oauth/identity', { headers: { Authorization: `Bearer ${session}` } })).status, 400);
    assert.strictEqual((await call('/api/a%2F..%2Fb', { headers: { Authorization: `Bearer ${session}` } })).status, 400);
    const pre = await call('/api/x', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
    assert.strictEqual(pre.headers.get('Access-Control-Allow-Origin'), null);
  });

  test('start: solo vuelve a URLs permitidas (web y chrome.identity)', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    for (const bad of ['https://evil.example/', 'http://lucianofirebase.github.io/vinylmanager/', 'https://lucianofirebase.github.io/otro/', 'https://user:pw@lucianofirebase.github.io/vinylmanager/', 'javascript:alert(1)']) {
      const r = await worker.handle(new Request(`https://w.example/oauth/start?return=${encodeURIComponent(bad)}`), env, discogs.fetchImpl);
      assert.strictEqual(r.status, 400, bad);
    }
    const { username } = await connect(env, discogs, 'https://abcdefghijklmnop.chromiumapp.org/discogs');
    assert.strictEqual(username, 'Lucho');
  });

  test('callback: un solo uso, cancelación y verifier inválido vuelven a la app con el error', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    const start = () => worker.handle(new Request(`https://w.example/oauth/start?return=${encodeURIComponent(RETURN_WEB)}`), env, discogs.fetchImpl);
    const cb = (q) => worker.handle(new Request('https://w.example/oauth/callback?' + q), env, discogs.fetchImpl);
    const frag = (r) => Object.fromEntries(new URLSearchParams(new URL(r.headers.get('Location')).hash.slice(1)));

    await start();
    assert.deepStrictEqual(frag(await cb('denied=reqtok')), { vsm_oauth: 'error', reason: 'denied' });
    assert.strictEqual((await cb('oauth_token=reqtok&oauth_verifier=verif123')).status, 400, 'el request token ya se usó');

    await start();
    assert.deepStrictEqual(frag(await cb('oauth_token=reqtok&oauth_verifier=MAL')), { vsm_oauth: 'error', reason: 'access_token' });
    assert.strictEqual((await cb('oauth_token=inventado&oauth_verifier=verif123')).status, 400);
  });

  test('si el usuario revoca el acceso en Discogs, la sesión se borra; logout también', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    const a = await connect(env, discogs);
    discogs.revoke();
    const r = await worker.handle(new Request('https://w.example/api/users/Lucho/wants', { headers: { Authorization: `Bearer ${a.session}` } }), env, discogs.fetchImpl);
    assert.deepStrictEqual([r.status, await r.json()], [401, { error: 'session' }]);
    const me = await worker.handle(new Request('https://w.example/oauth/me', { headers: { Authorization: `Bearer ${a.session}` } }), env);
    assert.strictEqual(me.status, 401);

    const env2 = makeEnv(); const discogs2 = makeDiscogs(oauth1);
    const b = await connect(env2, discogs2);
    await worker.handle(new Request('https://w.example/oauth/logout', { method: 'POST', headers: { Authorization: `Bearer ${b.session}` } }), env2);
    const me2 = await worker.handle(new Request('https://w.example/oauth/me', { headers: { Authorization: `Bearer ${b.session}` } }), env2);
    assert.strictEqual(me2.status, 401);
  });
});
