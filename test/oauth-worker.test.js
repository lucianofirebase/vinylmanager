/**
 * Backend de OAuth 1.0a (oauth-worker/): firma, flujo completo contra un Discogs simulado que verifica
 * cada firma, proxy de solo lectura, CORS y validaciones (URL de vuelta, state, un solo uso con pedidos
 * simultáneos, vencimientos, revocación, aislamiento entre usuarios).
 * Sin red: fetch se reemplaza por el Discogs simulado y los Durable Objects por un simulador que, como el
 * real, procesa los pedidos de cada objeto de a uno.
 */
const { test, describe, before } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

const load = (f) => import(pathToFileURL(path.join(__dirname, '..', 'oauth-worker', 'src', f)).href);

const CONSUMER = { key: 'ck_test', secret: 'cs_test_secret' };
const RETURN_WEB = 'https://lucianofirebase.github.io/vinylmanager/discogs-match-extension/dashboard.html';
const RETURN_EXT = 'https://abcdefghijklmnop.chromiumapp.org/discogs';
const STATE = 'st_' + 'a'.repeat(30);

// Simulador de Durable Objects: una instancia por nombre, almacenamiento propio, pedidos en serie.
function makeDurableObjects(RecordClass) {
  const objects = new Map();
  const ns = {
    objects,
    idFromName: (name) => name,
    get(name) {
      if (!objects.has(name)) {
        const data = new Map();
        const storage = {
          data,
          get: async (k) => data.get(k),
          put: async (k, v) => { data.set(k, structuredClone(v)); },
          deleteAll: async () => { data.clear(); },
          setAlarm: async () => {}, deleteAlarm: async () => {}
        };
        objects.set(name, { instance: new RecordClass({ storage }), storage, queue: Promise.resolve() });
      }
      const obj = objects.get(name);
      return {
        fetch(url, init) {
          const run = obj.queue.then(async () => { await new Promise(r => setTimeout(r, Math.random() * 3)); return obj.instance.fetch(new Request(url, init)); });
          obj.queue = run.catch(() => {});
          return run;
        }
      };
    }
  };
  return ns;
}
const dump = (env) => [...env.OAUTH_STORE.objects.entries()].map(([k, o]) => k + '=' + JSON.stringify([...o.storage.data.values()])).join('\n');

let OAuthRecord;
function makeEnv() {
  return {
    DISCOGS_CONSUMER_KEY: CONSUMER.key,
    DISCOGS_CONSUMER_SECRET: CONSUMER.secret,
    TOKEN_ENC_KEY: Buffer.alloc(32, 7).toString('base64'),
    ALLOWED_ORIGINS: 'https://lucianofirebase.github.io,chrome-extension://abcdefghijklmnop',
    ALLOWED_RETURN_URLS: `${RETURN_WEB},${RETURN_EXT}`,
    OAUTH_STORE: makeDurableObjects(OAuthRecord)
  };
}

// Discogs simulado: emite tokens y rechaza cualquier pedido mal firmado.
function makeDiscogs(oauth1, who = { id: 42, username: 'Lucho', suffix: '' }) {
  const calls = [];
  const tokens = { req: { token: 'reqtok' + who.suffix, secret: 'reqsecret' + who.suffix }, acc: { token: 'acctok' + who.suffix, secret: 'accsecret' + who.suffix } };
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
      if (!p || p.oauth_token !== tokens.req.token || p.oauth_verifier !== 'verif123' + who.suffix) return new Response('bad', { status: 401 });
      return new Response(`oauth_token=${tokens.acc.token}&oauth_token_secret=${tokens.acc.secret}`);
    }
    const p = await verify(method, url, auth, tokens.acc.secret);
    if (!p || p.oauth_token !== tokens.acc.token || revoked) return new Response('{"message":"unauthorized"}', { status: 401 });
    if (u.pathname === '/oauth/identity') return Response.json({ id: who.id, username: who.username });
    return new Response(JSON.stringify({ path: u.pathname, query: u.search, as: who.username }), {
      headers: { 'Content-Type': 'application/json', 'X-Discogs-Ratelimit-Remaining': '57', 'X-Secret-Internal': 'no' }
    });
  }
  return { fetchImpl, calls, tokens, who, revoke: () => { revoked = true; } };
}

describe('backend OAuth 1.0a de Discogs', () => {
  let oauth1, worker;
  before(async () => { oauth1 = await load('oauth1.js'); worker = await load('worker.js'); OAuthRecord = worker.OAuthRecord; });

  test('firma HMAC-SHA1: ejemplo oficial de la especificación OAuth 1.0', async () => {
    const h = await oauth1.buildAuthorizationHeader({
      method: 'GET', url: 'http://photos.example.net/photos?file=vacation.jpg&size=original',
      consumerKey: 'dpf43f3p2l4k3l03', consumerSecret: 'kd94hf93k423kf44', token: 'nnch734d00sl2jdk', tokenSecret: 'pfkkdhi9sl3r4s00',
      timestamp: 1191242096, nonce: 'kllo9940pd9333jh'
    });
    assert.match(h, /oauth_signature="tR3%2BTy81lMeYAr%2FFid0kMTYa%2FWM%3D"/);
    assert.strictEqual(oauth1.percentEncode("a b!*'()~"), 'a%20b%21%2A%27%28%29~');
  });

  const startReq = (ret = RETURN_WEB, state = STATE) => new Request(`https://w.example/oauth/start?return=${encodeURIComponent(ret)}&state=${encodeURIComponent(state)}`);
  async function connect(env, discogs, ret = RETURN_WEB) {
    const t = discogs.tokens.req.token;
    const r1 = await worker.handle(startReq(ret), env, discogs.fetchImpl);
    assert.strictEqual(r1.status, 302);
    assert.strictEqual(r1.headers.get('Location'), 'https://www.discogs.com/oauth/authorize?oauth_token=' + t);
    const r2 = await worker.handle(new Request(`https://w.example/oauth/callback?oauth_token=${t}&oauth_verifier=verif123${discogs.who.suffix}`), env, discogs.fetchImpl);
    assert.strictEqual(r2.status, 302);
    const back = new URL(r2.headers.get('Location'));
    const frag = new URLSearchParams(back.hash.slice(1));
    assert.strictEqual(back.origin + back.pathname, ret);
    assert.strictEqual(frag.get('vsm_oauth'), 'ok');
    assert.strictEqual(frag.get('state'), STATE, 'el nonce de la app vuelve intacto');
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
    // En el almacenamiento no queda nada legible: ni la sesión, ni el código, ni los tokens de Discogs.
    const all = dump(env);
    for (const secret of [session, code, 'reqtok', 'acctok', 'accsecret', 'reqsecret', CONSUMER.secret]) assert.ok(!all.includes(secret), `no se guarda ${secret}`);
    // Lo canjeado y lo usado ya no está guardado.
    assert.strictEqual([...env.OAUTH_STORE.objects.values()].filter(o => o.storage.data.size).length, 1, 'solo queda la sesión');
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
    assert.strictEqual((await call('/api/users/x/wants?oauth_token=x', { headers: { Authorization: `Bearer ${session}` } })).status, 400);
    const pre = await call('/api/x', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
    assert.strictEqual(pre.headers.get('Access-Control-Allow-Origin'), null);
    // Un origen ajeno no puede usar una sesión ni canjear códigos, aunque los tenga.
    assert.strictEqual((await call('/api/users/x/wants', { headers: { Authorization: `Bearer ${session}`, Origin: 'https://evil.example' } })).status, 403);
    assert.strictEqual((await call('/oauth/session', { method: 'POST', body: '{"code":"x"}', headers: { Origin: 'https://evil.example' } })).status, 403);
    assert.strictEqual((await call('/oauth/logout', { method: 'POST', headers: { Authorization: `Bearer ${session}`, Origin: 'null' } })).status, 403);
    assert.strictEqual((await call('/oauth/me', { headers: { Authorization: `Bearer ${session}` } })).status, 200, 'la sesión sigue viva');
  });

  test('start: solo vuelve a las páginas permitidas (exactas) y exige state', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    for (const bad of ['https://evil.example/', 'http://lucianofirebase.github.io/vinylmanager/discogs-match-extension/dashboard.html',
      'https://lucianofirebase.github.io/vinylmanager/', 'https://lucianofirebase.github.io/vinylmanager/otra.html',
      'https://lucianofirebase.github.io/vinylmanager/discogs-match-extension/dashboard.html/../x',
      'https://user:pw@lucianofirebase.github.io/vinylmanager/discogs-match-extension/dashboard.html',
      'https://abcdefghijklmnop.chromiumapp.org/otra', 'https://otraextension.chromiumapp.org/discogs', 'javascript:alert(1)']) {
      const r = await worker.handle(startReq(bad), env, discogs.fetchImpl);
      assert.strictEqual(r.status, 400, bad);
    }
    for (const badState of ['', 'corto', 'x'.repeat(65), 'a b'.repeat(8)]) {
      assert.strictEqual((await worker.handle(startReq(RETURN_WEB, badState), env, discogs.fetchImpl)).status, 400, 'state ' + badState);
    }
    assert.strictEqual(discogs.calls.length, 0, 'nada llega a Discogs si la vuelta o el state no son válidos');
    const { username } = await connect(env, discogs, RETURN_EXT);
    assert.strictEqual(username, 'Lucho');
  });

  test('callback: un solo uso, cancelación y verifier inválido vuelven a la app con el error', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    const start = () => worker.handle(startReq(), env, discogs.fetchImpl);
    const cb = (q) => worker.handle(new Request('https://w.example/oauth/callback?' + q), env, discogs.fetchImpl);
    const frag = (r) => Object.fromEntries(new URLSearchParams(new URL(r.headers.get('Location')).hash.slice(1)));

    await start();
    assert.deepStrictEqual(frag(await cb('denied=reqtok')), { vsm_oauth: 'error', reason: 'denied', state: STATE });
    assert.strictEqual((await cb('oauth_token=reqtok&oauth_verifier=verif123')).status, 400, 'el request token ya se usó');

    await start();
    assert.deepStrictEqual(frag(await cb('oauth_token=reqtok&oauth_verifier=MAL')), { vsm_oauth: 'error', reason: 'access_token', status: '401', state: STATE });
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

  test('canje de un solo uso aunque lleguen pedidos simultáneos (código y callback)', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    await worker.handle(startReq(), env, discogs.fetchImpl);
    const cbs = await Promise.all(Array.from({ length: 5 }, () => worker.handle(new Request('https://w.example/oauth/callback?oauth_token=reqtok&oauth_verifier=verif123'), env, discogs.fetchImpl)));
    const okCb = cbs.filter(r => r.status === 302);
    assert.strictEqual(okCb.length, 1, 'el request token se usa una sola vez');
    const code = new URLSearchParams(new URL(okCb[0].headers.get('Location')).hash.slice(1)).get('code');
    const exchanges = await Promise.all(Array.from({ length: 8 }, () => worker.handle(new Request('https://w.example/oauth/session', { method: 'POST', body: JSON.stringify({ code }) }), env)));
    assert.deepStrictEqual(exchanges.map(r => r.status).sort(), [200, 400, 400, 400, 400, 400, 400, 400]);
  });

  test('vencimientos: el código, el request token y la sesión sin uso caducan', async (t) => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    const realNow = Date.now;
    t.after(() => { Date.now = realNow; });
    let offset = 0;
    Date.now = () => realNow() + offset;
    // Request token: 15 minutos.
    await worker.handle(startReq(), env, discogs.fetchImpl);
    offset = 16 * 60 * 1000;
    assert.strictEqual((await worker.handle(new Request('https://w.example/oauth/callback?oauth_token=reqtok&oauth_verifier=verif123'), env, discogs.fetchImpl)).status, 400);
    // Código de canje: 2 minutos.
    offset = 0;
    await worker.handle(startReq(), env, discogs.fetchImpl);
    const cb = await worker.handle(new Request('https://w.example/oauth/callback?oauth_token=reqtok&oauth_verifier=verif123'), env, discogs.fetchImpl);
    const code = new URLSearchParams(new URL(cb.headers.get('Location')).hash.slice(1)).get('code');
    offset = 3 * 60 * 1000;
    assert.strictEqual((await worker.handle(new Request('https://w.example/oauth/session', { method: 'POST', body: JSON.stringify({ code }) }), env)).status, 400);
    // Sesión: se renueva con el uso y vence tras 180 días sin uso.
    offset = 0;
    const { session } = await connect(env, discogs);
    const me = () => worker.handle(new Request('https://w.example/oauth/me', { headers: { Authorization: `Bearer ${session}` } }), env);
    offset = 170 * 86400000; assert.strictEqual((await me()).status, 200, 'usada a los 170 días: se renueva');
    offset = 340 * 86400000; assert.strictEqual((await me()).status, 200, '170 días después del último uso');
    offset = 521 * 86400000; assert.strictEqual((await me()).status, 401, 'más de 180 días sin uso: vencida');
  });

  test('aislamiento: cada sesión solo da acceso a la cuenta que la autorizó', async () => {
    const env = makeEnv();
    const da = makeDiscogs(oauth1, { id: 1, username: 'Ana', suffix: 'A' });
    const db = makeDiscogs(oauth1, { id: 2, username: 'Beto', suffix: 'B' });
    const a = await connect(env, da);
    const b = await connect(env, db);
    assert.notStrictEqual(a.session, b.session);
    // Un Discogs que responde con la cuenta dueña del token que firmó el pedido.
    const both = (url, init) => (init.headers.Authorization.includes('acctokA') ? da : db).fetchImpl(url, init);
    const get = async (session) => (await worker.handle(new Request('https://w.example/api/users/x/wants', { headers: { Authorization: `Bearer ${session}` } }), env, both)).json();
    assert.strictEqual((await get(a.session)).as, 'Ana');
    assert.strictEqual((await get(b.session)).as, 'Beto');
    // Sesiones parecidas o inventadas no sirven.
    for (const fake of [a.session.slice(0, -1) + (a.session.endsWith('A') ? 'B' : 'A'), a.session + 'x', a.session.toLowerCase(), 'A'.repeat(43)]) {
      const r = await worker.handle(new Request('https://w.example/oauth/me', { headers: { Authorization: `Bearer ${fake}` } }), env);
      if (fake !== a.session) assert.strictEqual(r.status, 401, fake);
    }
    // Copiar el registro cifrado de Ana en el lugar del de Beto no da acceso a la cuenta de Ana (cifrado atado a su clave).
    const objs = [...env.OAUTH_STORE.objects.entries()].filter(([, o]) => o.storage.data.size);
    const [, recA] = objs.find(([k]) => k === 'sess:' + require('crypto').createHash('sha256').update(a.session).digest('base64url'));
    const [, recB] = objs.find(([k]) => k === 'sess:' + require('crypto').createHash('sha256').update(b.session).digest('base64url'));
    recB.storage.data.set('r', structuredClone(recA.storage.data.get('r')));
    const r = await worker.handle(new Request('https://w.example/oauth/me', { headers: { Authorization: `Bearer ${b.session}` } }), env);
    assert.strictEqual(r.status, 401);
    // Cerrar la sesión de Beto no afecta la de Ana.
    await worker.handle(new Request('https://w.example/oauth/logout', { method: 'POST', headers: { Authorization: `Bearer ${b.session}` } }), env);
    assert.strictEqual((await get(a.session)).as, 'Ana');
  });

  test('rotación de la clave de cifrado: las sesiones existentes siguen funcionando', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    const { session } = await connect(env, discogs);
    env.TOKEN_ENC_KEY_PREVIOUS = env.TOKEN_ENC_KEY;
    env.TOKEN_ENC_KEY = Buffer.alloc(32, 9).toString('base64');
    const me = await worker.handle(new Request('https://w.example/oauth/me', { headers: { Authorization: `Bearer ${session}` } }), env);
    assert.strictEqual(me.status, 200);
    delete env.TOKEN_ENC_KEY_PREVIOUS;
    const me2 = await worker.handle(new Request('https://w.example/oauth/me', { headers: { Authorization: `Bearer ${session}` } }), env);
    assert.strictEqual(me2.status, 401, 'sin la clave anterior, lo cifrado con ella ya no se lee');
  });

  test('las respuestas no se guardan en caché y los errores no dan detalles', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    const { session } = await connect(env, discogs);
    const r = await worker.handle(new Request('https://w.example/api/users/x/wants', { headers: { Authorization: `Bearer ${session}` } }), env, discogs.fetchImpl);
    assert.strictEqual(r.headers.get('Cache-Control'), 'no-store');
    const broken = await worker.default.fetch(new Request('https://w.example/oauth/session', { method: 'POST', body: '{"code":"' + 'c'.repeat(32) + '"}' }), { ...env, OAUTH_STORE: { idFromName: () => { throw new Error('secreto interno'); } } });
    assert.strictEqual(broken.status, 500);
    assert.strictEqual(await broken.text(), 'Error interno');
  });

  test('el ID fijo de la extensión (manifest "key") coincide con los permitidos en wrangler.toml', () => {
    const fs = require('fs');
    const crypto = require('crypto');
    const root = path.join(__dirname, '..');
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'discogs-match-extension', 'manifest.json'), 'utf8'));
    assert.ok(manifest.key, 'manifest.json tiene "key": el ID es el mismo en todas las instalaciones');
    const id = [...crypto.createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex').slice(0, 32)]
      .map(c => String.fromCharCode(97 + parseInt(c, 16))).join('');
    const toml = fs.readFileSync(path.join(root, 'oauth-worker', 'wrangler.toml'), 'utf8');
    const v = (name) => (new RegExp('^' + name + ' = "([^"]*)"', 'm').exec(toml) || [])[1] || '';
    assert.ok(v('ALLOWED_ORIGINS').split(',').includes('chrome-extension://' + id));
    assert.ok(v('ALLOWED_RETURN_URLS').split(',').includes(`https://${id}.chromiumapp.org/discogs`));
    assert.ok(!/REEMPLAZAR/.test(toml.replace(/^#.*$/gm, '')), 'no quedan valores por completar');
  });
});
