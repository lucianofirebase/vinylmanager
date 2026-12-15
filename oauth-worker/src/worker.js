/**
 * Vinyl Stock Manager · Backend de OAuth 1.0a para Discogs (Cloudflare Worker + KV).
 *
 * Por qué existe: OAuth 1.0a firma cada pedido con el Consumer Secret, que no puede estar en la
 * extensión ni en la web. Este Worker guarda el secreto, hace el flujo de autorización y firma los
 * pedidos de lectura a la API de Discogs en nombre de cada usuario conectado.
 *
 * Rutas:
 *   GET  /oauth/start?return=<url>     → pide un request token y redirige a discogs.com/oauth/authorize
 *   GET  /oauth/callback               → Discogs vuelve acá; canjea el verifier por el access token y
 *                                         redirige a <return>#vsm_oauth=ok&code=<código de un solo uso>
 *   POST /oauth/session  {code}        → canjea el código por la sesión (token opaco) + usuario
 *   GET  /oauth/me                     → usuario de la sesión (Authorization: Bearer <sesión>)
 *   POST /oauth/logout                 → borra la sesión
 *   GET  /api/<ruta>?<query>           → GET firmado a https://api.discogs.com/<ruta> (solo lectura)
 *
 * Seguridad:
 *   - Consumer Secret y clave de cifrado como secretos del Worker (wrangler secret put), nunca en el código.
 *   - Los access tokens de cada usuario se guardan cifrados (AES-GCM) en KV, bajo el SHA-256 de la sesión:
 *     un volcado de KV no da ni los tokens ni sesiones usables.
 *   - <return> tiene que empezar con una de ALLOWED_RETURN_URLS; CORS solo para ALLOWED_ORIGINS.
 *   - Request token y código de canje son de un solo uso y vencen (15 min / 2 min).
 *   - El proxy solo hace GET y solo a api.discogs.com: con una sesión robada no se puede modificar la cuenta.
 *   - No se loguean tokens ni secretos.
 */
import { buildAuthorizationHeader } from './oauth1.js';

const DISCOGS_API = 'https://api.discogs.com';
const DISCOGS_AUTHORIZE = 'https://www.discogs.com/oauth/authorize';
const REQUEST_TTL = 15 * 60;            // request token pendiente de autorizar
const CODE_TTL = 2 * 60;                // código de canje que viaja en la URL de vuelta
const SESSION_TTL = 365 * 24 * 60 * 60; // los tokens de Discogs no vencen; la sesión se renueva al usarla
const PASS_HEADERS = ['content-type', 'x-discogs-ratelimit', 'x-discogs-ratelimit-used', 'x-discogs-ratelimit-remaining', 'link'];

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64url(bytes) {
  let bin = '';
  for (const b of new Uint8Array(bytes)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64(str) {
  const s = str.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(s + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0));
}
const randomToken = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));
async function sha256(text) { return b64url(await crypto.subtle.digest('SHA-256', enc.encode(text))); }

async function encKey(env) {
  const raw = fromB64(env.TOKEN_ENC_KEY || '');
  if (raw.length !== 32) throw new Error('TOKEN_ENC_KEY debe ser de 32 bytes en base64');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function encrypt(env, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await encKey(env), enc.encode(JSON.stringify(obj)));
  return `${b64url(iv)}.${b64url(data)}`;
}
async function decrypt(env, text) {
  const [iv, data] = String(text).split('.');
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(iv) }, await encKey(env), fromB64(data));
  return JSON.parse(dec.decode(plain));
}

const list = (v) => String(v || '').split(',').map(s => s.trim()).filter(Boolean);

function corsHeaders(env, request) {
  const origin = request.headers.get('Origin') || '';
  if (!origin || !list(env.ALLOWED_ORIGINS).includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Expose-Headers': 'X-Discogs-Ratelimit, X-Discogs-Ratelimit-Used, X-Discogs-Ratelimit-Remaining, Link',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}
function json(env, request, status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...corsHeaders(env, request) } });
}
function redirect(location) {
  return new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}
// La URL de vuelta tiene que empezar con una de las permitidas (la web en GitHub Pages, la de chrome.identity).
function isAllowedReturn(env, url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.username || u.password) return false;
    const clean = u.origin + u.pathname;
    return list(env.ALLOWED_RETURN_URLS).some(prefix => clean.startsWith(prefix));
  } catch { return false; }
}
function withFragment(url, params) {
  const u = new URL(url);
  u.hash = new URLSearchParams(params).toString();
  return u.toString();
}

function userAgent(env) { return env.USER_AGENT || 'VinylStockManager/1.0 +https://lucianofirebase.github.io/vinylmanager/'; }

async function discogsForm(env, fetchImpl, url, signArgs) {
  const auth = await buildAuthorizationHeader({ method: 'POST', url, consumerKey: env.DISCOGS_CONSUMER_KEY, consumerSecret: env.DISCOGS_CONSUMER_SECRET, ...signArgs });
  const resp = await fetchImpl(url, { method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': userAgent(env) } });
  const text = await resp.text();
  if (!resp.ok) throw Object.assign(new Error(`Discogs ${resp.status}`), { status: resp.status });
  return Object.fromEntries(new URLSearchParams(text));
}

async function signedGet(env, fetchImpl, url, token, tokenSecret) {
  const auth = await buildAuthorizationHeader({ method: 'GET', url, consumerKey: env.DISCOGS_CONSUMER_KEY, consumerSecret: env.DISCOGS_CONSUMER_SECRET, token, tokenSecret });
  return fetchImpl(url, { method: 'GET', headers: { Authorization: auth, Accept: 'application/json', 'User-Agent': userAgent(env) } });
}

async function loadSession(env, request) {
  const m = /^Bearer\s+([A-Za-z0-9_-]{20,})$/.exec(request.headers.get('Authorization') || '');
  if (!m) return null;
  const key = 'sess:' + await sha256(m[1]);
  const stored = await env.OAUTH_KV.get(key);
  if (!stored) return null;
  try { return { key, ...(await decrypt(env, stored)) }; } catch { return null; }
}

async function start(env, request, url, fetchImpl) {
  const ret = url.searchParams.get('return') || '';
  if (!isAllowedReturn(env, ret)) return new Response('URL de vuelta no permitida', { status: 400 });
  const callback = `${url.origin}/oauth/callback`;
  let data;
  try {
    data = await discogsForm(env, fetchImpl, `${DISCOGS_API}/oauth/request_token`, { extra: { oauth_callback: callback } });
  } catch {
    return redirect(withFragment(ret, { vsm_oauth: 'error', reason: 'request_token' }));
  }
  if (!data.oauth_token || !data.oauth_token_secret) return redirect(withFragment(ret, { vsm_oauth: 'error', reason: 'request_token' }));
  await env.OAUTH_KV.put('req:' + data.oauth_token, await encrypt(env, { secret: data.oauth_token_secret, ret }), { expirationTtl: REQUEST_TTL });
  return redirect(`${DISCOGS_AUTHORIZE}?oauth_token=${encodeURIComponent(data.oauth_token)}`);
}

async function callback(env, url, fetchImpl) {
  // Si el usuario cancela, algunos proveedores vuelven con ?denied=<request token> en vez de oauth_token.
  const token = url.searchParams.get('oauth_token') || url.searchParams.get('denied') || '';
  const verifier = url.searchParams.get('oauth_verifier') || '';
  const stored = token ? await env.OAUTH_KV.get('req:' + token) : null;
  if (!stored) return new Response('La autorización venció o ya se usó. Volvé a la app y conectá de nuevo.', { status: 400, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  await env.OAUTH_KV.delete('req:' + token); // un solo uso
  const req = await decrypt(env, stored);
  if (!verifier || url.searchParams.has('denied')) return redirect(withFragment(req.ret, { vsm_oauth: 'error', reason: 'denied' }));
  try {
    const access = await discogsForm(env, fetchImpl, `${DISCOGS_API}/oauth/access_token`, { token, tokenSecret: req.secret, extra: { oauth_verifier: verifier } });
    if (!access.oauth_token || !access.oauth_token_secret) throw new Error('sin access token');
    const idResp = await signedGet(env, fetchImpl, `${DISCOGS_API}/oauth/identity`, access.oauth_token, access.oauth_token_secret);
    if (!idResp.ok) throw new Error('identity ' + idResp.status);
    const identity = await idResp.json();
    const session = randomToken();
    const record = { token: access.oauth_token, secret: access.oauth_token_secret, username: identity.username, userId: identity.id, created: Date.now() };
    await env.OAUTH_KV.put('sess:' + await sha256(session), await encrypt(env, record), { expirationTtl: SESSION_TTL });
    const code = randomToken(24);
    await env.OAUTH_KV.put('code:' + await sha256(code), await encrypt(env, { session, username: identity.username }), { expirationTtl: CODE_TTL });
    return redirect(withFragment(req.ret, { vsm_oauth: 'ok', code }));
  } catch {
    return redirect(withFragment(req.ret, { vsm_oauth: 'error', reason: 'access_token' }));
  }
}

async function exchangeCode(env, request) {
  let body = {};
  try { body = await request.json(); } catch { /* cuerpo inválido */ }
  const code = typeof body.code === 'string' ? body.code : '';
  if (!/^[A-Za-z0-9_-]{20,}$/.test(code)) return json(env, request, 400, { error: 'code' });
  const key = 'code:' + await sha256(code);
  const stored = await env.OAUTH_KV.get(key);
  if (!stored) return json(env, request, 400, { error: 'code' });
  await env.OAUTH_KV.delete(key); // un solo uso
  const { session, username } = await decrypt(env, stored);
  return json(env, request, 200, { session, username });
}

async function proxy(env, request, url, fetchImpl) {
  const sess = await loadSession(env, request);
  if (!sess) return json(env, request, 401, { error: 'session' });
  const path = url.pathname.slice('/api'.length);
  if (!/^\/[A-Za-z0-9/_.\-]*$/.test(path) || path.includes('..') || path.startsWith('/oauth/')) return json(env, request, 400, { error: 'path' });
  const target = new URL(DISCOGS_API + path);
  url.searchParams.forEach((v, k) => { if (k !== 'token') target.searchParams.append(k, v); }); // nunca reenviar un token personal
  const resp = await signedGet(env, fetchImpl, target.toString(), sess.token, sess.secret);
  const headers = { 'Cache-Control': 'no-store', ...corsHeaders(env, request) };
  PASS_HEADERS.forEach(h => { const v = resp.headers.get(h); if (v) headers[h] = v; });
  if (resp.status === 401) {
    // Discogs ya no acepta el token (el usuario revocó el acceso): la sesión no sirve más.
    await env.OAUTH_KV.delete(sess.key);
    return json(env, request, 401, { error: 'session' });
  }
  return new Response(resp.body, { status: resp.status, headers });
}

export async function handle(request, env, fetchImpl = fetch) {
  const url = new URL(request.url);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(env, request) });
  if (request.method === 'GET' && url.pathname === '/oauth/start') return start(env, request, url, fetchImpl);
  if (request.method === 'GET' && url.pathname === '/oauth/callback') return callback(env, url, fetchImpl);
  if (request.method === 'POST' && url.pathname === '/oauth/session') return exchangeCode(env, request);
  if (request.method === 'GET' && url.pathname === '/oauth/me') {
    const sess = await loadSession(env, request);
    return sess ? json(env, request, 200, { username: sess.username }) : json(env, request, 401, { error: 'session' });
  }
  if (request.method === 'POST' && url.pathname === '/oauth/logout') {
    const sess = await loadSession(env, request);
    if (sess) await env.OAUTH_KV.delete(sess.key);
    return json(env, request, 200, { ok: true });
  }
  if (url.pathname.startsWith('/api/')) {
    if (request.method !== 'GET') return json(env, request, 405, { error: 'method' });
    return proxy(env, request, url, fetchImpl);
  }
  return new Response('Not found', { status: 404 });
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch {
      return new Response('Error interno', { status: 500 }); // sin detalles: podrían incluir datos sensibles
    }
  }
};
