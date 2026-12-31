/**
 * Firmador OAuth 1.0a (oauth-worker/): el Worker firma y la extensión hace los pedidos a Discogs.
 * Acá el test hace de extensión contra un Discogs simulado que verifica cada firma. Cubre: flujo completo,
 * un solo uso con pedidos simultáneos, vencimientos, validaciones (vuelta, state, orígenes, URLs firmables),
 * aislamiento entre usuarios, rotación de la clave y que el Worker nunca llama a Discogs.
 * Sin red: los Durable Objects se reemplazan por un simulador que, como el real, atiende de a un pedido.
 */
const { test, describe, before } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pathToFileURL } = require('url');

const { createDiscogsOAuth } = require('../discogs-match-extension/js/infrastructure/discogs-oauth');

const load = (f) => import(pathToFileURL(path.join(__dirname, '..', 'oauth-worker', 'src', f)).href);

const CONSUMER = { key: 'ck_test', secret: 'cs_test_secret' };
const RETURN_WEB = 'https://lucianofirebase.github.io/vinylmanager/discogs-match-extension/dashboard.html';
const RETURN_EXT = 'https://abcdefghijklmnop.chromiumapp.org/discogs';
const ORIGIN = 'chrome-extension://abcdefghijklmnop';
const STATE = 'st_' + 'a'.repeat(30);
const W = 'https://w.example';

// Simulador de Durable Objects: una instancia por nombre, almacenamiento propio, pedidos en serie.
function makeDurableObjects(RecordClass) {
  const objects = new Map();
  return {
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
}
const dump = (env) => [...env.OAUTH_STORE.objects.entries()].map(([k, o]) => k + '=' + JSON.stringify([...o.storage.data.values()])).join('\n');
const liveRecords = (env) => [...env.OAUTH_STORE.objects.entries()].filter(([, o]) => o.storage.data.size);
const keyOf = (prefix, id) => prefix + crypto.createHash('sha256').update(id).digest('base64url');

let OAuthRecord;
function makeEnv() {
  return {
    DISCOGS_CONSUMER_KEY: CONSUMER.key,
    DISCOGS_CONSUMER_SECRET: CONSUMER.secret,
    TOKEN_ENC_KEY: Buffer.alloc(32, 7).toString('base64'),
    ALLOWED_ORIGINS: `https://lucianofirebase.github.io,${ORIGIN}`,
    ALLOWED_RETURN_URLS: `${RETURN_WEB},${RETURN_EXT}`,
    OAUTH_STORE: makeDurableObjects(OAuthRecord)
  };
}

// Discogs simulado: emite tokens y rechaza cualquier pedido mal firmado.
function makeDiscogs(oauth1, who = { id: 42, username: 'Lucho', suffix: '' }) {
  const tokens = { req: { token: 'reqtoken' + who.suffix, secret: 'reqsecret' + who.suffix }, acc: { token: 'acctoken' + who.suffix, secret: 'accsecret' + who.suffix }, verifier: 'verif123' + who.suffix };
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
    const u = new URL(url);
    if (u.pathname === '/oauth/request_token') {
      const p = await verify(method, url, auth, '');
      if (!p || p.oauth_callback !== `${W}/oauth/callback`) return new Response('bad', { status: 401 });
      return new Response(`oauth_token=${tokens.req.token}&oauth_token_secret=${tokens.req.secret}&oauth_callback_confirmed=true`);
    }
    if (u.pathname === '/oauth/access_token') {
      const p = await verify(method, url, auth, tokens.req.secret);
      if (!p || p.oauth_token !== tokens.req.token || p.oauth_verifier !== tokens.verifier) return new Response('bad', { status: 401 });
      return new Response(`oauth_token=${tokens.acc.token}&oauth_token_secret=${tokens.acc.secret}`);
    }
    const p = await verify(method, url, auth, tokens.acc.secret);
    if (!p || p.oauth_token !== tokens.acc.token || revoked) return new Response('{"message":"unauthorized"}', { status: 401 });
    if (u.pathname === '/oauth/identity') return Response.json({ id: who.id, username: who.username });
    return Response.json({ path: u.pathname, query: u.search, as: who.username });
  }
  return { fetchImpl, tokens, who, revoke: () => { revoked = true; } };
}

describe('firmador OAuth 1.0a de Discogs (Worker)', () => {
  let oauth1, worker;
  before(async () => { oauth1 = await load('oauth1.js'); worker = await load('worker.js'); OAuthRecord = worker.OAuthRecord; });

  const call = (env, p, { method = 'GET', body, session, origin = ORIGIN, headers = {} } = {}) => worker.handle(new Request(W + p, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { ...(origin ? { Origin: origin } : {}), ...(session ? { Authorization: `Bearer ${session}` } : {}), ...headers }
  }), env);
  const post = (env, p, body, opts = {}) => call(env, p, { ...opts, method: 'POST', body });
  const form = async (discogs, signed) => {
    const r = await discogs.fetchImpl(signed.url, { method: signed.method, headers: { Authorization: signed.authorization } });
    assert.strictEqual(r.status, 200, 'Discogs acepta la firma de ' + signed.url);
    return Object.fromEntries(new URLSearchParams(await r.text()));
  };
  const fragment = (r) => Object.fromEntries(new URLSearchParams(new URL(r.headers.get('Location')).hash.slice(1)));

  // Hasta que Discogs vuelve al callback (pasos de la extensión: begin → request_token → pending).
  async function startFlow(env, discogs, ret = RETURN_EXT, state = STATE) {
    const begun = await post(env, '/oauth/begin', { return: ret, state });
    assert.strictEqual(begun.status, 200);
    const req = await form(discogs, await begun.json());
    const pend = await post(env, '/oauth/pending', { return: ret, state, token: req.oauth_token, secret: req.oauth_token_secret });
    assert.strictEqual(pend.status, 200);
    assert.strictEqual((await pend.json()).authorizeUrl, 'https://www.discogs.com/oauth/authorize?oauth_token=' + discogs.tokens.req.token);
  }
  const callback = (env, discogs, verifier = discogs.tokens.verifier) => call(env, `/oauth/callback?oauth_token=${discogs.tokens.req.token}&oauth_verifier=${verifier}`, { origin: null });

  async function connect(env, discogs, ret = RETURN_EXT) {
    await startFlow(env, discogs, ret);
    const cb = await callback(env, discogs);
    assert.strictEqual(cb.status, 302);
    const back = new URL(cb.headers.get('Location'));
    assert.strictEqual(back.origin + back.pathname, ret);
    const frag = fragment(cb);
    assert.strictEqual(frag.vsm_oauth, 'ok');
    assert.strictEqual(frag.state, STATE, 'el nonce de la app vuelve intacto');
    const ex = await post(env, '/oauth/exchange', { code: frag.code });
    assert.strictEqual(ex.status, 200);
    const exData = await ex.json();
    const acc = await form(discogs, exData);
    const created = await post(env, '/oauth/session', { ticket: exData.ticket, token: acc.oauth_token, secret: acc.oauth_token_secret });
    assert.strictEqual(created.status, 200);
    const { session, identity } = await created.json();
    const id = await discogs.fetchImpl(identity.url, { headers: { Authorization: identity.authorization } });
    return { session, username: (await id.json()).username, code: frag.code, ticket: exData.ticket };
  }
  async function signedGet(env, discogs, session, url) {
    const r = await post(env, '/oauth/sign', { url }, { session });
    if (r.status !== 200) return { status: r.status };
    const s = await r.json();
    const resp = await discogs.fetchImpl(s.url, { headers: { Authorization: s.authorization } });
    return { status: resp.status, url: s.url, body: await resp.json() };
  }

  test('firma HMAC-SHA1: ejemplo oficial de la especificación OAuth 1.0', async () => {
    const h = await oauth1.buildAuthorizationHeader({
      method: 'GET', url: 'http://photos.example.net/photos?file=vacation.jpg&size=original',
      consumerKey: 'dpf43f3p2l4k3l03', consumerSecret: 'kd94hf93k423kf44', token: 'nnch734d00sl2jdk', tokenSecret: 'pfkkdhi9sl3r4s00',
      timestamp: 1191242096, nonce: 'kllo9940pd9333jh'
    });
    assert.match(h, /oauth_signature="tR3%2BTy81lMeYAr%2FFid0kMTYa%2FWM%3D"/);
    assert.strictEqual(oauth1.percentEncode("a b!*'()~"), 'a%20b%21%2A%27%28%29~');
  });

  test('flujo completo sin que el Worker llame nunca a Discogs; nada legible queda guardado', async (t) => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = () => { throw new Error('el Worker no debe llamar a la red'); };
    t.after(() => { globalThis.fetch = realFetch; });
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    const { session, username, code, ticket } = await connect(env, discogs);
    assert.strictEqual(username, 'Lucho');
    assert.match(session, /^[A-Za-z0-9_-]{40,}$/);
    // Código y ticket son de un solo uso.
    assert.strictEqual((await post(env, '/oauth/exchange', { code })).status, 400);
    assert.strictEqual((await post(env, '/oauth/session', { ticket, token: 'acctoken', secret: 'accsecret' })).status, 400);
    // Guardado: ni la sesión, ni el código, ni los tokens de Discogs, ni el secreto de la app; solo queda la sesión.
    const all = dump(env);
    for (const secret of [session, code, ticket, 'reqtoken', 'reqsecret', 'acctoken', 'accsecret', 'verif123', CONSUMER.secret]) assert.ok(!all.includes(secret), `no se guarda ${secret}`);
    assert.deepStrictEqual(liveRecords(env).map(([k]) => k), [keyOf('sess:', session)]);
  });

  test('firma de pedidos: GET a la API con la cuenta del usuario, sin ?token=, con CORS', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    const { session } = await connect(env, discogs);
    const r = await signedGet(env, discogs, session, 'https://api.discogs.com/users/Lucho/wants?page=2&per_page=100&token=PERSONAL');
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.url, 'https://api.discogs.com/users/Lucho/wants?page=2&per_page=100');
    assert.deepStrictEqual(r.body, { path: '/users/Lucho/wants', query: '?page=2&per_page=100', as: 'Lucho' });
    const raw = await post(env, '/oauth/sign', { url: 'https://api.discogs.com/marketplace/stats/123?curr_abbr=USD' }, { session });
    assert.strictEqual(raw.headers.get('Access-Control-Allow-Origin'), ORIGIN);
    assert.strictEqual(raw.headers.get('Cache-Control'), 'no-store');
    assert.doesNotMatch(JSON.stringify(await raw.json()), /accsecret|cs_test_secret/, 'la firma no expone secretos');
    assert.strictEqual((await call(env, '/oauth/me', { session })).status, 200);
  });

  test('firma de pedidos: rechaza sin sesión, otros sitios, rutas de OAuth y parámetros oauth_*', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    const { session } = await connect(env, discogs);
    const sign = (url, s = session) => post(env, '/oauth/sign', { url }, { session: s });
    assert.strictEqual((await sign('https://api.discogs.com/users/x/wants', null)).status, 401);
    assert.strictEqual((await sign('https://api.discogs.com/users/x/wants', 'x'.repeat(43))).status, 401);
    for (const bad of ['https://evil.example/users/x', 'http://api.discogs.com/users/x', 'https://user:pw@api.discogs.com/users/x',
      'https://api.discogs.com/oauth/identity', 'https://api.discogs.com/users/x/wants?oauth_token=1', 'https://api.discogs.com/users/x#frag', 'no es url']) {
      assert.strictEqual((await sign(bad)).status, 400, bad);
    }
    assert.strictEqual((await call(env, '/oauth/sign', { session })).status, 405, 'solo POST');
  });

  test('lecturas: solo las que usa la app; pedidos, mensajes, inventario y lo demás de la cuenta, no', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    const { session } = await connect(env, discogs);
    const status = async (path) => (await post(env, '/oauth/sign', { url: 'https://api.discogs.com' + path }, { session })).status;
    for (const path of ['/users/Lucho', '/users/con.punto-y_guion', '/users/Lucho/wants?page=1&per_page=100', '/users/Lucho/collection/folders/0/releases?page=1', '/database/search?type=release&artist=X',
      '/releases/123', '/marketplace/stats/123?curr_abbr=USD', '/v3/marketplace/shipping/policies?seller_id=1&country=Uruguay']) assert.strictEqual(await status(path), 200, path);
    for (const path of ['/marketplace/orders', '/marketplace/orders/1-1', '/marketplace/orders/1-1/messages', '/marketplace/listings/1', '/marketplace/fee/10', '/marketplace/price_suggestions/1', '/users/Lucho/inventory', '/users/Lucho/lists',
      '/users/Lucho/contributions', '/users/Lucho/collection/value', '/users/Lucho/collection/fields', '/users/Lucho/collection/folders', '/users/Lucho/collection/folders/1/releases', '/users/Lucho/wants/1', '/inventory/export', '/lists/1',
      '/releases/123/rating/Lucho', '/releases/abc', '/v3/marketplace/orders', '/', '/users', '/users/',
      '/users/Lucho%2Finventory', '/users/Lucho%2finventory', '/users/..%2F..%2Fmarketplace%2Forders', '/users/Lucho%5Cinventory', '/users/Lucho%3Fx', '/users/Lucho%252Finventory']) assert.strictEqual(await status(path), 400, path);
  });

  // Discogs no contesta sin firma: si el servidor rechaza un nombre, esa tienda o esa colección no se puede leer.
  test('nombres con signos o dos puntos seguidos: la app los pide, el servidor los firma y llegan enteros', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    const { session } = await connect(env, discogs);
    const app = createDiscogsOAuth({ backendUrl: W, emit() {}, identity: () => null,
      storage: { getItem: () => JSON.stringify({ session, username: 'Lucho' }), setItem() {}, removeItem() {} },
      fetchImpl: (url, init) => (url.startsWith(W) ? worker.handle(new Request(url, { ...init, headers: { ...init.headers, Origin: ORIGIN } }), env) : discogs.fetchImpl(url, init)) });
    for (const name of ['tienda', 'uno.dos', "o'neil", 'uno!', '(uno)', 'uno*', 'uno~', 'uno dos', 'ñandú', 'uno..dos', 'uno...', '..uno']) {
      const r = await app.fetchApi(`https://api.discogs.com/users/${encodeURIComponent(name)}/collection/folders/0/releases?page=1`);
      assert.strictEqual(r.status, 200, name);
      const { path: asked, query } = await r.json();
      assert.strictEqual(decodeURIComponent(asked), `/users/${name}/collection/folders/0/releases`);
      assert.strictEqual(query, '?page=1');
    }
    for (const bad of ['/users/x/../../marketplace/orders', '/users/%2e%2e/%2e%2e/marketplace/orders', '/users/../marketplace/orders', '/users/..', '/users/x/..', '/users/x/./inventory']) {
      assert.strictEqual((await post(env, '/oauth/sign', { url: 'https://api.discogs.com' + bad }, { session })).status, 400, bad);
    }
  });

  // Si la app empieza a leer algo nuevo, hay que permitirlo en worker.js y publicarlo antes de que salga la app.
  test('todo lo que la app le pide a la API está permitido', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    const { session } = await connect(env, discogs);
    const root = path.join(__dirname, '../discogs-match-extension/js');
    const paths = fs.readdirSync(root, { recursive: true }).filter(f => /\.js$/.test(f)).flatMap(f => {
      const code = fs.readFileSync(path.join(root, f), 'utf8');
      return [...code.matchAll(/`(?:https:\/\/api\.discogs\.com|\$\{API\}|\$\{this\.baseUrl\})?(\/(?:users|releases|masters|artists|labels|database|marketplace|inventory|lists|v3|oauth)\/(?:[^`$]|\$\{[^}]*\})*)`/g)].map(m => m[1].replace(/\$\{[^}]*\}/g, '1'));
    });
    assert.ok(paths.length >= 6, `encontró ${paths.length}`);
    for (const p of new Set(paths)) {
      const method = /\/wants\/1$/.test(p) ? 'PUT' : 'GET';
      assert.strictEqual((await post(env, '/oauth/sign', { url: 'https://api.discogs.com' + p, method }, { session })).status, 200, p);
    }
  });

  test('cambios: solo agregar o sacar un disco de la lista de deseos, y dice qué método firmó', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    const { session } = await connect(env, discogs);
    const sign = (method, path) => post(env, '/oauth/sign', { url: 'https://api.discogs.com' + path, method }, { session });
    const get = await (await post(env, '/oauth/sign', { url: 'https://api.discogs.com/users/x' }, { session })).json();
    assert.strictEqual(get.method, 'GET');
    for (const method of ['PUT', 'DELETE']) {
      const r = await sign(method, '/users/Lucho/wants/123');
      assert.strictEqual(r.status, 200);
      assert.strictEqual((await r.json()).method, method);
      for (const bad of ['/users/Lucho', '/users/Lucho/wants', '/users/Lucho/wants/123/x', '/users/Lucho/wants/abc', '/users/Lucho/wants/123?notes=x', '/users/Lucho%2Fcollection/wants/123', '/users/Lucho/collection/folders/1/releases/123', '/marketplace/listings/1']) {
        assert.strictEqual((await sign(method, bad)).status, 400, `${method} ${bad}`);
      }
    }
    for (const method of ['POST', 'PATCH', 'put', '', 1, null]) assert.strictEqual((await sign(method, '/users/Lucho/wants/123')).status, 400, String(method));
  });

  test('orígenes: uno ajeno no puede usar ninguna ruta de la app ni recibe CORS', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    const { session } = await connect(env, discogs);
    for (const [p, body] of [['/oauth/begin', { return: RETURN_EXT, state: STATE }], ['/oauth/pending', {}], ['/oauth/exchange', { code: 'c'.repeat(32) }],
      ['/oauth/session', {}], ['/oauth/sign', { url: 'https://api.discogs.com/users/x' }], ['/oauth/logout', {}]]) {
      assert.strictEqual((await post(env, p, body, { session, origin: 'https://evil.example' })).status, 403, p);
    }
    assert.strictEqual((await call(env, '/oauth/me', { session, origin: 'null' })).status, 403);
    const pre = await call(env, '/oauth/sign', { method: 'OPTIONS', origin: 'https://evil.example' });
    assert.strictEqual(pre.headers.get('Access-Control-Allow-Origin'), null);
    assert.strictEqual((await call(env, '/oauth/me', { session })).status, 200, 'la sesión sigue viva');
  });

  test('inicio: solo páginas de vuelta exactas, state válido, y un pedido pendiente no se puede pisar', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    for (const bad of ['https://evil.example/', 'http://lucianofirebase.github.io/vinylmanager/discogs-match-extension/dashboard.html',
      'https://lucianofirebase.github.io/vinylmanager/', 'https://lucianofirebase.github.io/vinylmanager/otra.html',
      'https://user:pw@lucianofirebase.github.io/vinylmanager/discogs-match-extension/dashboard.html',
      'https://abcdefghijklmnop.chromiumapp.org/otra', 'https://otraextension.chromiumapp.org/discogs', 'javascript:alert(1)', '']) {
      assert.strictEqual((await post(env, '/oauth/begin', { return: bad, state: STATE })).status, 400, bad);
      assert.strictEqual((await post(env, '/oauth/pending', { return: bad, state: STATE, token: 'reqtoken', secret: 'reqsecret' })).status, 400, bad);
    }
    for (const badState of ['', 'corto', 'x'.repeat(65), 'a b'.repeat(8)]) {
      assert.strictEqual((await post(env, '/oauth/begin', { return: RETURN_EXT, state: badState })).status, 400, 'state ' + badState);
    }
    for (const [token, secret] of [['', 'reqsecret'], ['reqtoken', ''], ['a"b<c>de', 'reqsecret'], ['reqtoken', 'x'.repeat(200)]]) {
      assert.strictEqual((await post(env, '/oauth/pending', { return: RETURN_EXT, state: STATE, token, secret })).status, 400, token + '/' + secret);
    }
    await startFlow(env, discogs);
    const again = await post(env, '/oauth/pending', { return: RETURN_WEB, state: 'otro_state_' + 'b'.repeat(20), token: 'reqtoken', secret: 'otrosecreto' });
    assert.strictEqual(again.status, 409, 'no se reemplaza un pedido pendiente');
    assert.deepStrictEqual(fragment(await callback(env, discogs)).state, STATE, 'vuelve a donde y con el state del pedido original');
  });

  test('callback: un solo uso, cancelación y token desconocido', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    await startFlow(env, discogs);
    assert.deepStrictEqual(fragment(await call(env, '/oauth/callback?denied=reqtoken', { origin: null })), { vsm_oauth: 'error', reason: 'denied', state: STATE });
    assert.strictEqual((await callback(env, discogs)).status, 400, 'el request token ya se usó');
    await startFlow(env, discogs);
    assert.deepStrictEqual(fragment(await call(env, '/oauth/callback?oauth_token=reqtoken', { origin: null })), { vsm_oauth: 'error', reason: 'denied', state: STATE });
    assert.strictEqual((await call(env, '/oauth/callback?oauth_token=inventado&oauth_verifier=v', { origin: null })).status, 400);
    assert.strictEqual((await call(env, '/oauth/callback', { origin: null })).status, 400);
  });

  test('un solo uso aunque lleguen pedidos simultáneos (callback, código y ticket)', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    await startFlow(env, discogs);
    const cbs = await Promise.all(Array.from({ length: 5 }, () => callback(env, discogs)));
    const okCb = cbs.filter(r => r.status === 302);
    assert.strictEqual(okCb.length, 1, 'el request token se usa una sola vez');
    const { code } = fragment(okCb[0]);
    const exchanges = await Promise.all(Array.from({ length: 8 }, () => post(env, '/oauth/exchange', { code })));
    assert.deepStrictEqual(exchanges.map(r => r.status).sort(), [200, 400, 400, 400, 400, 400, 400, 400]);
    const { ticket } = await exchanges.find(r => r.status === 200).json();
    const sessions = await Promise.all(Array.from({ length: 6 }, () => post(env, '/oauth/session', { ticket, token: 'acctoken', secret: 'accsecret' })));
    assert.deepStrictEqual(sessions.map(r => r.status).sort(), [200, 400, 400, 400, 400, 400]);
  });

  test('vencimientos: request token, código y sesión sin uso caducan', async (t) => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    const realNow = Date.now;
    t.after(() => { Date.now = realNow; });
    let offset = 0;
    Date.now = () => realNow() + offset;
    await startFlow(env, discogs);
    offset = 16 * 60 * 1000;
    assert.strictEqual((await callback(env, discogs)).status, 400, 'request token: 15 minutos');
    offset = 0;
    await startFlow(env, discogs);
    const { code } = fragment(await callback(env, discogs));
    offset = 6 * 60 * 1000;
    assert.strictEqual((await post(env, '/oauth/exchange', { code })).status, 400, 'código: 5 minutos');
    offset = 0;
    const { session } = await connect(env, discogs);
    const me = () => call(env, '/oauth/me', { session });
    offset = 170 * 86400000; assert.strictEqual((await me()).status, 200, 'usada a los 170 días: se renueva');
    offset = 340 * 86400000; assert.strictEqual((await me()).status, 200, '170 días después del último uso');
    offset = 521 * 86400000; assert.strictEqual((await me()).status, 401, 'más de 180 días sin uso: vencida');
  });

  test('aislamiento: cada sesión solo firma para la cuenta que la autorizó', async () => {
    const env = makeEnv();
    const da = makeDiscogs(oauth1, { id: 1, username: 'Ana', suffix: 'A' });
    const db = makeDiscogs(oauth1, { id: 2, username: 'Beto', suffix: 'B' });
    const a = await connect(env, da);
    const b = await connect(env, db);
    assert.deepStrictEqual([a.username, b.username], ['Ana', 'Beto']);
    const both = { fetchImpl: (url, init) => (init.headers.Authorization.includes('acctokenA') ? da : db).fetchImpl(url, init) };
    assert.strictEqual((await signedGet(env, both, a.session, 'https://api.discogs.com/users/x/wants')).body.as, 'Ana');
    assert.strictEqual((await signedGet(env, both, b.session, 'https://api.discogs.com/users/x/wants')).body.as, 'Beto');
    for (const fake of [a.session.slice(0, -1) + (a.session.endsWith('A') ? 'B' : 'A'), a.session + 'x', a.session.toLowerCase(), 'A'.repeat(43)]) {
      if (fake !== a.session) assert.strictEqual((await call(env, '/oauth/me', { session: fake })).status, 401, fake);
    }
    // Copiar el registro cifrado de Ana en el lugar del de Beto no da acceso (cifrado atado a su clave).
    const recA = env.OAUTH_STORE.objects.get(keyOf('sess:', a.session));
    const recB = env.OAUTH_STORE.objects.get(keyOf('sess:', b.session));
    recB.storage.data.set('r', structuredClone(recA.storage.data.get('r')));
    assert.strictEqual((await call(env, '/oauth/me', { session: b.session })).status, 401);
    // Cerrar la sesión de Beto no afecta la de Ana.
    await post(env, '/oauth/logout', {}, { session: b.session });
    assert.strictEqual((await call(env, '/oauth/me', { session: a.session })).status, 200);
  });

  test('logout borra la sesión al instante', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    const { session } = await connect(env, discogs);
    assert.strictEqual((await post(env, '/oauth/logout', {}, { session })).status, 200);
    assert.strictEqual((await call(env, '/oauth/me', { session })).status, 401);
    assert.strictEqual((await post(env, '/oauth/sign', { url: 'https://api.discogs.com/users/x' }, { session })).status, 401);
    assert.deepStrictEqual(liveRecords(env), []);
  });

  test('rotación de la clave de cifrado: las sesiones existentes siguen funcionando', async () => {
    const env = makeEnv(); const discogs = makeDiscogs(oauth1);
    const { session } = await connect(env, discogs);
    env.TOKEN_ENC_KEY_PREVIOUS = env.TOKEN_ENC_KEY;
    env.TOKEN_ENC_KEY = Buffer.alloc(32, 9).toString('base64');
    assert.strictEqual((await signedGet(env, discogs, session, 'https://api.discogs.com/users/x')).status, 200);
    delete env.TOKEN_ENC_KEY_PREVIOUS;
    assert.strictEqual((await call(env, '/oauth/me', { session })).status, 401, 'sin la clave anterior, lo cifrado con ella ya no se lee');
  });

  test('los errores internos no dan detalles, y el registro no lleva datos', async (t) => {
    const env = makeEnv();
    const logged = [];
    t.mock.method(console, 'error', (m) => logged.push(m));
    const broken = await worker.default.fetch(new Request(W + '/oauth/exchange', { method: 'POST', body: JSON.stringify({ code: 'c'.repeat(32) }) }), { ...env, OAUTH_STORE: { idFromName: () => { throw new Error('secreto interno'); } } });
    assert.strictEqual(broken.status, 500);
    assert.strictEqual(await broken.text(), 'Error interno');
    assert.deepStrictEqual(logged.map(m => JSON.parse(m)), [{ message: 'error interno', route: '/oauth/exchange', error: 'Error', reason: 'no clasificado' }]);
    // Una ruta desconocida o la consulta de la URL podrían traer datos: no se registran.
    logged.length = 0;
    await worker.default.fetch({ method: 'GET', url: W + '/oauth/callback?oauth_token=tokenprivado', get headers() { throw new Error('tokenprivado'); } }, { get OAUTH_STORE() { throw new Error('tokenprivado'); } });
    assert.strictEqual(logged.length, 1);
    assert.ok(!logged[0].includes('tokenprivado'));
  });

  test('el ID fijo de la extensión (manifest "key") coincide con los permitidos en wrangler.toml', () => {
    const fs = require('fs');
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
