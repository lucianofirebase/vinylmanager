/**
 * Vinyl Stock Manager · Backend de OAuth 1.0a para Discogs (Cloudflare Worker + Durable Objects).
 *
 * Por qué existe: OAuth 1.0a firma cada pedido con el Consumer Secret, que no puede estar en la
 * extensión ni en la web. Este Worker guarda el secreto, hace el flujo de autorización y firma los
 * pedidos de lectura a la API de Discogs en nombre de cada usuario conectado.
 *
 * Rutas:
 *   GET  /oauth/start?return=<url>&state=<nonce>  → request token y redirección a discogs.com/oauth/authorize
 *   GET  /oauth/callback                           → Discogs vuelve acá; canjea el verifier por el access token
 *                                                    y redirige a <return>#vsm_oauth=ok&code=<un solo uso>&state=<nonce>
 *   POST /oauth/session  {code}                    → canjea el código por la sesión (token opaco) + usuario
 *   GET  /oauth/me                                 → usuario de la sesión (Authorization: Bearer <sesión>)
 *   POST /oauth/logout                             → borra la sesión
 *   GET  /api/<ruta>?<query>                       → GET firmado a https://api.discogs.com/<ruta> (solo lectura)
 *
 * Seguridad (ver también oauth-worker/README.md):
 *   - Consumer Secret y clave de cifrado son secretos del Worker (wrangler secret put), nunca en el código.
 *   - Registros en Durable Objects (store.js): canje de un solo uso atómico y borrado inmediato en todo el mundo.
 *   - Tokens de cada usuario cifrados con AES-GCM; el cifrado queda atado a la clave del registro (AAD),
 *     y las claves son el SHA-256 de la sesión / código: lo guardado no da ni tokens ni sesiones usables.
 *   - <return> debe coincidir exactamente (origen + ruta) con ALLOWED_RETURN_URLS; el nonce <state> de la app
 *     vuelve en el fragmento y la app solo acepta el que generó (evita conectar a alguien a una cuenta ajena).
 *   - CORS y orígenes: solo ALLOWED_ORIGINS; un Origin no permitido se rechaza en las rutas con sesión o código.
 *   - El proxy solo hace GET y solo a api.discogs.com; no acepta parámetros oauth_* ni reenvía ?token=.
 *   - No se loguean tokens ni secretos; los errores no devuelven detalles.
 */
import { buildAuthorizationHeader } from './oauth1.js';
import { OAuthRecord, createStore } from './store.js';

export { OAuthRecord };

const DISCOGS_API = 'https://api.discogs.com';
const DISCOGS_AUTHORIZE = 'https://www.discogs.com/oauth/authorize';
const REQUEST_TTL = 15 * 60;             // request token pendiente de autorizar
const CODE_TTL = 2 * 60;                 // código de canje que viaja en la URL de vuelta
const SESSION_TTL = 180 * 24 * 60 * 60;  // sesión sin uso durante 180 días: vence
const SESSION_REFRESH = 24 * 60 * 60;    // al usarla se renueva, como mucho una vez por día
const PASS_HEADERS = ['content-type', 'x-discogs-ratelimit', 'x-discogs-ratelimit-used', 'x-discogs-ratelimit-remaining', 'link'];
const SESSION_RE = /^[A-Za-z0-9_-]{40,64}$/;
const STATE_RE = /^[A-Za-z0-9_-]{16,64}$/;

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64url(bytes) {
  let bin = '';
  for (const b of new Uint8Array(bytes)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64(str) {
  const s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(s + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0));
}
const randomToken = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));
async function sha256(text) { return b64url(await crypto.subtle.digest('SHA-256', enc.encode(text))); }

async function importKey(b64) {
  const raw = fromB64(b64);
  if (raw.length !== 32) throw new Error('clave de cifrado inválida');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
// aad = clave del registro: un valor cifrado no sirve si se lo copia bajo otra clave.
async function encrypt(env, obj, aad) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, await importKey(env.TOKEN_ENC_KEY), enc.encode(JSON.stringify(obj)));
  return `${b64url(iv)}.${b64url(data)}`;
}
// Rotación: si TOKEN_ENC_KEY cambió, lo cifrado con la anterior (TOKEN_ENC_KEY_PREVIOUS) se sigue leyendo.
async function decrypt(env, text, aad) {
  const [iv, data] = String(text).split('.');
  for (const k of [env.TOKEN_ENC_KEY, env.TOKEN_ENC_KEY_PREVIOUS].filter(Boolean)) {
    try {
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(iv), additionalData: enc.encode(aad) }, await importKey(k), fromB64(data));
      return JSON.parse(dec.decode(plain));
    } catch { /* probar la siguiente */ }
  }
  throw new Error('no se pudo descifrar');
}

const list = (v) => String(v || '').split(',').map(s => s.trim()).filter(Boolean);
const originAllowed = (env, origin) => list(env.ALLOWED_ORIGINS).includes(origin);

function corsHeaders(env, request) {
  const origin = request.headers.get('Origin') || '';
  if (!origin || !originAllowed(env, origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept',
    'Access-Control-Expose-Headers': 'X-Discogs-Ratelimit, X-Discogs-Ratelimit-Used, X-Discogs-Ratelimit-Remaining, Link',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}
const BASE_HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
function json(env, request, status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...BASE_HEADERS, ...corsHeaders(env, request) } });
}
function text(status, body) {
  return new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...BASE_HEADERS } });
}
function redirect(location) {
  return new Response(null, { status: 302, headers: { Location: location, ...BASE_HEADERS } });
}
// La URL de vuelta tiene que coincidir exactamente (origen + ruta) con una permitida.
function isAllowedReturn(env, url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.username || u.password) return false;
    return list(env.ALLOWED_RETURN_URLS).includes(u.origin + u.pathname);
  } catch { return false; }
}
function withFragment(url, params) {
  const u = new URL(url);
  u.hash = new URLSearchParams(params).toString();
  return u.toString();
}
// Un Origin presente y no permitido se rechaza (defensa extra, además de CORS).
function badOrigin(env, request) {
  const origin = request.headers.get('Origin');
  return origin !== null && !originAllowed(env, origin);
}

const errStatus = (e) => String((e && e.status) || 'net');

function userAgent(env) { return env.USER_AGENT || 'VinylStockManager/1.0 +https://lucianofirebase.github.io/vinylmanager/'; }

async function discogsForm(env, fetchImpl, url, signArgs) {
  const auth = await buildAuthorizationHeader({ method: 'POST', url, consumerKey: env.DISCOGS_CONSUMER_KEY, consumerSecret: env.DISCOGS_CONSUMER_SECRET, ...signArgs });
  const resp = await fetchImpl(url, { method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': userAgent(env) } });
  const body = await resp.text();
  if (!resp.ok) throw Object.assign(new Error(`Discogs ${resp.status}`), { status: resp.status });
  return Object.fromEntries(new URLSearchParams(body));
}

async function signedGet(env, fetchImpl, url, token, tokenSecret) {
  const auth = await buildAuthorizationHeader({ method: 'GET', url, consumerKey: env.DISCOGS_CONSUMER_KEY, consumerSecret: env.DISCOGS_CONSUMER_SECRET, token, tokenSecret });
  return fetchImpl(url, { method: 'GET', headers: { Authorization: auth, Accept: 'application/json', 'User-Agent': userAgent(env) } });
}

const storeOf = (env) => env.__store || createStore(env.OAUTH_STORE);

// Sesión del pedido (Authorization: Bearer). Cada sesión solo lleva a su propio registro: la clave es el
// SHA-256 del token, y el registro está cifrado con esa clave como AAD.
async function loadSession(env, request) {
  const m = /^Bearer\s+(\S+)$/.exec(request.headers.get('Authorization') || '');
  if (!m || !SESSION_RE.test(m[1])) return null;
  const key = 'sess:' + await sha256(m[1]);
  const store = storeOf(env);
  const stored = await store.get(key);
  if (!stored) return null;
  let rec;
  try { rec = await decrypt(env, stored, key); } catch { return null; }
  if (Date.now() - (rec.refreshed || 0) > SESSION_REFRESH * 1000) {
    rec.refreshed = Date.now();
    await store.put(key, await encrypt(env, rec, key), SESSION_TTL);
  }
  return { key, ...rec };
}

async function start(env, url, fetchImpl) {
  const ret = url.searchParams.get('return') || '';
  const state = url.searchParams.get('state') || '';
  if (!isAllowedReturn(env, ret)) return text(400, 'URL de vuelta no permitida');
  if (!STATE_RE.test(state)) return text(400, 'Falta el parámetro state');
  const callback = `${url.origin}/oauth/callback`;
  let data;
  try {
    data = await discogsForm(env, fetchImpl, `${DISCOGS_API}/oauth/request_token`, { extra: { oauth_callback: callback } });
  } catch (e) {
    // status: solo el código HTTP de Discogs (o 'net'), para diagnosticar sin datos sensibles.
    return redirect(withFragment(ret, { vsm_oauth: 'error', reason: 'request_token', status: errStatus(e), state }));
  }
  if (!data.oauth_token || !data.oauth_token_secret) return redirect(withFragment(ret, { vsm_oauth: 'error', reason: 'request_token', state }));
  const key = 'req:' + await sha256(data.oauth_token);
  await storeOf(env).put(key, await encrypt(env, { secret: data.oauth_token_secret, ret, state }, key), REQUEST_TTL);
  return redirect(`${DISCOGS_AUTHORIZE}?oauth_token=${encodeURIComponent(data.oauth_token)}`);
}

async function callback(env, url, fetchImpl) {
  // Si el usuario cancela, algunos proveedores vuelven con ?denied=<request token> en vez de oauth_token.
  const token = url.searchParams.get('oauth_token') || url.searchParams.get('denied') || '';
  const verifier = url.searchParams.get('oauth_verifier') || '';
  const key = 'req:' + await sha256(token);
  const store = storeOf(env);
  const stored = token ? await store.take(key) : null; // un solo uso, atómico
  if (!stored) return text(400, 'La autorización venció o ya se usó. Volvé a la app y conectá de nuevo.');
  const req = await decrypt(env, stored, key);
  const back = (params) => redirect(withFragment(req.ret, { ...params, state: req.state }));
  if (!verifier || url.searchParams.has('denied')) return back({ vsm_oauth: 'error', reason: 'denied' });
  try {
    const access = await discogsForm(env, fetchImpl, `${DISCOGS_API}/oauth/access_token`, { token, tokenSecret: req.secret, extra: { oauth_verifier: verifier } });
    if (!access.oauth_token || !access.oauth_token_secret) throw new Error('sin access token');
    const idResp = await signedGet(env, fetchImpl, `${DISCOGS_API}/oauth/identity`, access.oauth_token, access.oauth_token_secret);
    if (!idResp.ok) throw new Error('identity');
    const identity = await idResp.json();
    if (!identity || !identity.username) throw new Error('identity');
    const session = randomToken();
    const sessKey = 'sess:' + await sha256(session);
    const now = Date.now();
    await store.put(sessKey, await encrypt(env, { token: access.oauth_token, secret: access.oauth_token_secret, username: identity.username, userId: identity.id, created: now, refreshed: now }, sessKey), SESSION_TTL);
    const code = randomToken(24);
    const codeKey = 'code:' + await sha256(code);
    await store.put(codeKey, await encrypt(env, { session, username: identity.username }, codeKey), CODE_TTL);
    return back({ vsm_oauth: 'ok', code });
  } catch (e) {
    return back({ vsm_oauth: 'error', reason: 'access_token', status: errStatus(e) });
  }
}

async function exchangeCode(env, request) {
  let body = {};
  try { body = await request.json(); } catch { /* cuerpo inválido */ }
  const code = typeof body.code === 'string' ? body.code : '';
  if (!/^[A-Za-z0-9_-]{30,40}$/.test(code)) return json(env, request, 400, { error: 'code' });
  const key = 'code:' + await sha256(code);
  const stored = await storeOf(env).take(key); // un solo uso, atómico
  if (!stored) return json(env, request, 400, { error: 'code' });
  const { session, username } = await decrypt(env, stored, key);
  return json(env, request, 200, { session, username });
}

async function proxy(env, request, url, fetchImpl) {
  const sess = await loadSession(env, request);
  if (!sess) return json(env, request, 401, { error: 'session' });
  const path = url.pathname.slice('/api'.length);
  if (path.length > 300 || !/^\/[A-Za-z0-9/_.\-]*$/.test(path) || path.includes('..') || path.startsWith('/oauth/')) return json(env, request, 400, { error: 'path' });
  const target = new URL(DISCOGS_API + path);
  for (const [k, v] of url.searchParams) {
    if (/^oauth_/i.test(k)) return json(env, request, 400, { error: 'query' }); // no mezclar con la firma
    if (k !== 'token') target.searchParams.append(k, v); // nunca reenviar un token personal
  }
  const resp = await signedGet(env, fetchImpl, target.toString(), sess.token, sess.secret);
  if (resp.status === 401) {
    // Discogs ya no acepta el token (el usuario revocó el acceso): la sesión no sirve más.
    await storeOf(env).delete(sess.key);
    return json(env, request, 401, { error: 'session' });
  }
  const headers = { ...BASE_HEADERS, ...corsHeaders(env, request) };
  PASS_HEADERS.forEach(h => { const v = resp.headers.get(h); if (v) headers[h] = v; });
  return new Response(resp.body, { status: resp.status, headers });
}

export async function handle(request, env, fetchImpl = fetch) {
  const url = new URL(request.url);
  const p = url.pathname;
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(env, request) });
  if (request.method === 'GET' && p === '/oauth/start') return start(env, url, fetchImpl);
  if (request.method === 'GET' && p === '/oauth/callback') return callback(env, url, fetchImpl);
  // Rutas con código o sesión: un Origin ajeno se rechaza.
  if (badOrigin(env, request)) return json(env, request, 403, { error: 'origin' });
  if (request.method === 'POST' && p === '/oauth/session') return exchangeCode(env, request);
  if (request.method === 'GET' && p === '/oauth/me') {
    const sess = await loadSession(env, request);
    return sess ? json(env, request, 200, { username: sess.username }) : json(env, request, 401, { error: 'session' });
  }
  if (request.method === 'POST' && p === '/oauth/logout') {
    const sess = await loadSession(env, request);
    if (sess) await storeOf(env).delete(sess.key);
    return json(env, request, 200, { ok: true });
  }
  if (p.startsWith('/api/')) {
    if (request.method !== 'GET') return json(env, request, 405, { error: 'method' });
    return proxy(env, request, url, fetchImpl);
  }
  return text(404, 'Not found');
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch {
      return text(500, 'Error interno'); // sin detalles: podrían incluir datos sensibles
    }
  }
};
