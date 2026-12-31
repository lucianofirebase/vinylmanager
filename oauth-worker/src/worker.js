/**
 * Vinyl Stock Manager · Firmador OAuth 1.0a para Discogs (Cloudflare Worker + Durable Objects).
 *
 * Por qué existe: OAuth 1.0a firma cada pedido con el Consumer Secret, que no puede estar en la extensión.
 * Este Worker guarda el secreto y las credenciales de cada usuario, y FIRMA los pedidos; no habla con Discogs.
 * Los pedidos los hace la extensión desde la PC del usuario: Discogs limita por IP, y desde Cloudflare
 * responde 429 (las IP de salida de Workers son compartidas). Así cada usuario usa su propio límite.
 *
 * Flujo de conexión (la extensión hace los pedidos a Discogs con los encabezados que firma el Worker):
 *   POST /oauth/begin    {return, state}               → firma de POST /oauth/request_token
 *   (extensión → Discogs: request_token)               → oauth_token + oauth_token_secret
 *   POST /oauth/pending  {return, state, token, secret} → URL de autorización de discogs.com
 *   (el usuario autoriza; Discogs vuelve a…)
 *   GET  /oauth/callback                               → <return>#vsm_oauth=ok&code=<un solo uso>&state=<nonce>
 *   POST /oauth/exchange {code}                        → firma de POST /oauth/access_token + ticket
 *   (extensión → Discogs: access_token)                → token de acceso del usuario
 *   POST /oauth/session  {ticket, token, secret}       → sesión opaca + firma de GET /oauth/identity
 * Uso:
 *   POST /oauth/sign     {url, method?} (Bearer sesión) → firma de un GET a una ruta de READ_PATHS; con method PUT o
 *                                                        DELETE, solo /users/{u}/wants/{id} (agregar o sacar de la lista)
 *   GET  /oauth/me               (Bearer sesión)       → {ok:true} si la sesión vale
 *   POST /oauth/logout           (Bearer sesión)       → borra la sesión
 *
 * Seguridad (ver también oauth-worker/README.md):
 *   - Consumer Secret y clave de cifrado son secretos del Worker; nunca salen de acá (solo firmas por pedido).
 *   - Registros en Durable Objects (store.js): un solo uso atómico, vencimientos y borrado inmediato global.
 *   - Credenciales cifradas con AES-GCM atado a la clave del registro; claves = SHA-256 de sesión / código / token.
 *   - <return> exacto contra ALLOWED_RETURN_URLS; el nonce <state> vuelve y la app solo acepta el suyo.
 *   - CORS solo para ALLOWED_ORIGINS; un Origin ajeno recibe 403 en todas las rutas de la app.
 *   - Se firman solo las lecturas que usa la app (READ_PATHS: ni pedidos, ni mensajes, ni inventario; sin oauth_* en la
 *     consulta, sin ?token=) y, como único cambio posible en la cuenta, agregar o sacar un disco de la lista de deseos.
 *   - No se loguean tokens ni secretos (ver logFailure); los errores no devuelven detalles.
 */
import { buildAuthorizationHeader } from './oauth1.js';
import { OAuthRecord, createStore } from './store.js';

export { OAuthRecord };

const DISCOGS_API = 'https://api.discogs.com';
const DISCOGS_AUTHORIZE = 'https://www.discogs.com/oauth/authorize';
const REQUEST_TTL = 15 * 60;             // request token pendiente de autorizar
const CODE_TTL = 5 * 60;                 // código de vuelta y ticket de cierre
const SESSION_TTL = 180 * 24 * 60 * 60;  // sesión sin uso durante 180 días: vence
const SESSION_REFRESH = 24 * 60 * 60;    // al usarla se renueva, como mucho una vez por día
const SESSION_RE = /^[A-Za-z0-9_-]{40,64}$/;
const STATE_RE = /^[A-Za-z0-9_-]{16,64}$/;
const CODE_RE = /^[A-Za-z0-9_-]{30,40}$/;
// Lo único que se puede leer: lo que usa la app. Para sumar algo hay que publicar el Worker antes que la app
// (test/oauth-worker.test.js compara esta lista con el código de la extensión). La colección, el buscador y los cambios en
// la lista (WANT_METHODS) no los usa la versión pública, pero sí otra versión que usa este mismo servidor: no sacarlos.
const READ_PATHS = [
  /^\/users\/[^/]+$/,
  /^\/users\/[^/]+\/wants$/,
  /^\/users\/[^/]+\/collection\/folders\/0\/releases$/,
  /^\/database\/search$/,
  /^\/releases\/\d+$/,
  /^\/marketplace\/stats\/\d+$/,
  /^\/v3\/marketplace\/shipping\/policies$/
];
// Una barra, un punto, "?", "#" o "%" codificados podrían convertir un nombre de usuario en otra ruta.
const HIDDEN_PATH_RE = /%(2f|5c|2e|3f|23|25)/i;
// Un tramo que es solo "." o ".." sube de carpeta (new URL ya los resuelve). Adentro de un nombre ("uno..dos") es válido.
const DOT_SEGMENT_RE = /(^|\/)\.{1,2}(\/|$)/;
// Lo único que se puede modificar: agregar o sacar un disco de la lista de deseos.
const WANT_METHODS = ['PUT', 'DELETE'];
const WANT_PATH_RE = /^\/users\/[^/]+\/wants\/\d+$/;
const CRED_RE = /^[A-Za-z0-9_-]{8,128}$/; // tokens y secretos que entrega Discogs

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
const badOrigin = (env, request) => { const o = request.headers.get('Origin'); return o !== null && !originAllowed(env, o); };
async function readJson(request) {
  try { const b = await request.json(); return b && typeof b === 'object' ? b : {}; } catch { return {}; }
}
const str = (v) => (typeof v === 'string' ? v : '');

const sign = (env, method, url, args = {}) => buildAuthorizationHeader({ method, url, consumerKey: env.DISCOGS_CONSUMER_KEY, consumerSecret: env.DISCOGS_CONSUMER_SECRET, ...args });

const storeOf = (env) => env.__store || createStore(env.OAUTH_STORE);
async function keyFor(prefix, id) { return prefix + await sha256(id); }
async function save(env, prefix, id, obj, ttl, onlyIfAbsent = false) {
  const key = await keyFor(prefix, id);
  const value = await encrypt(env, obj, key);
  if (onlyIfAbsent) return storeOf(env).add(key, value, ttl);
  await storeOf(env).put(key, value, ttl);
  return true;
}
async function takeRecord(env, prefix, id) { // un solo uso, atómico
  const key = await keyFor(prefix, id);
  const stored = await storeOf(env).take(key);
  return stored ? decrypt(env, stored, key) : null;
}

// Sesión del pedido (Authorization: Bearer). Cada sesión solo lleva a su propio registro.
async function loadSession(env, request) {
  const m = /^Bearer\s+(\S+)$/.exec(request.headers.get('Authorization') || '');
  if (!m || !SESSION_RE.test(m[1])) return null;
  const key = await keyFor('sess:', m[1]);
  const stored = await storeOf(env).get(key);
  if (!stored) return null;
  let rec;
  try { rec = await decrypt(env, stored, key); } catch { return null; }
  if (Date.now() - (rec.refreshed || 0) > SESSION_REFRESH * 1000) {
    rec.refreshed = Date.now();
    await storeOf(env).put(key, await encrypt(env, rec, key), SESSION_TTL);
  }
  return { key, ...rec };
}

async function begin(env, request, url) {
  const b = await readJson(request);
  if (!isAllowedReturn(env, str(b.return)) || !STATE_RE.test(str(b.state))) return json(env, request, 400, { error: 'return' });
  const target = `${DISCOGS_API}/oauth/request_token`;
  const authorization = await sign(env, 'POST', target, { extra: { oauth_callback: `${url.origin}/oauth/callback` } });
  return json(env, request, 200, { url: target, method: 'POST', authorization });
}

async function pending(env, request) {
  const b = await readJson(request);
  const ret = str(b.return), state = str(b.state), token = str(b.token), secret = str(b.secret);
  if (!isAllowedReturn(env, ret) || !STATE_RE.test(state) || !CRED_RE.test(token) || !CRED_RE.test(secret)) return json(env, request, 400, { error: 'request' });
  if (!await save(env, 'req:', token, { secret, ret, state }, REQUEST_TTL, true)) return json(env, request, 409, { error: 'request' });
  return json(env, request, 200, { authorizeUrl: `${DISCOGS_AUTHORIZE}?oauth_token=${encodeURIComponent(token)}` });
}

async function callback(env, url) {
  // Si el usuario cancela, algunos proveedores vuelven con ?denied=<request token> en vez de oauth_token.
  const token = url.searchParams.get('oauth_token') || url.searchParams.get('denied') || '';
  const verifier = url.searchParams.get('oauth_verifier') || '';
  const req = CRED_RE.test(token) ? await takeRecord(env, 'req:', token) : null;
  if (!req) return text(400, 'La autorización venció o ya se usó. Volvé a la app y conectá de nuevo.');
  const back = (params) => redirect(withFragment(req.ret, { ...params, state: req.state }));
  if (!verifier || url.searchParams.has('denied') || verifier.length > 128) return back({ vsm_oauth: 'error', reason: 'denied' });
  const code = randomToken(24);
  await save(env, 'code:', code, { token, secret: req.secret, verifier }, CODE_TTL);
  return back({ vsm_oauth: 'ok', code });
}

async function exchange(env, request) {
  const code = str((await readJson(request)).code);
  const rec = CODE_RE.test(code) ? await takeRecord(env, 'code:', code) : null;
  if (!rec) return json(env, request, 400, { error: 'code' });
  const target = `${DISCOGS_API}/oauth/access_token`;
  const authorization = await sign(env, 'POST', target, { token: rec.token, tokenSecret: rec.secret, extra: { oauth_verifier: rec.verifier } });
  const ticket = randomToken(24); // solo quien canjeó el código puede crear la sesión
  await save(env, 'fin:', ticket, { ok: 1 }, CODE_TTL);
  return json(env, request, 200, { url: target, method: 'POST', authorization, ticket });
}

async function createSession(env, request) {
  const b = await readJson(request);
  const ticket = str(b.ticket), token = str(b.token), secret = str(b.secret);
  if (!CODE_RE.test(ticket) || !CRED_RE.test(token) || !CRED_RE.test(secret)) return json(env, request, 400, { error: 'code' });
  if (!await takeRecord(env, 'fin:', ticket)) return json(env, request, 400, { error: 'code' });
  const session = randomToken();
  const now = Date.now();
  await save(env, 'sess:', session, { token, secret, created: now, refreshed: now }, SESSION_TTL);
  const identityUrl = `${DISCOGS_API}/oauth/identity`;
  return json(env, request, 200, { session, identity: { url: identityUrl, authorization: await sign(env, 'GET', identityUrl, { token, tokenSecret: secret }) } });
}

async function signApi(env, request) {
  const sess = await loadSession(env, request);
  if (!sess) return json(env, request, 401, { error: 'session' });
  let u;
  const b = await readJson(request);
  const method = b.method === undefined ? 'GET' : str(b.method);
  try { u = new URL(str(b.url)); } catch { return json(env, request, 400, { error: 'url' }); }
  if (u.origin !== DISCOGS_API || u.username || u.password || u.hash) return json(env, request, 400, { error: 'url' });
  if (u.pathname.length > 300 || !/^\/[A-Za-z0-9/_.%\-]*$/.test(u.pathname) || DOT_SEGMENT_RE.test(u.pathname) || HIDDEN_PATH_RE.test(u.pathname)) return json(env, request, 400, { error: 'path' });
  for (const k of u.searchParams.keys()) if (/^oauth_/i.test(k)) return json(env, request, 400, { error: 'query' });
  u.searchParams.delete('token'); // nunca firmar junto a un token personal
  if (method === 'GET' && !READ_PATHS.some(re => re.test(u.pathname))) return json(env, request, 400, { error: 'path' });
  if (method !== 'GET' && !(WANT_METHODS.includes(method) && WANT_PATH_RE.test(u.pathname) && !u.search)) return json(env, request, 400, { error: 'method' });
  const target = u.toString();
  return json(env, request, 200, { url: target, method, authorization: await sign(env, method, target, { token: sess.token, tokenSecret: sess.secret }) });
}

export async function handle(request, env) {
  const url = new URL(request.url);
  const p = url.pathname;
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(env, request) });
  if (request.method === 'GET' && p === '/oauth/callback') return callback(env, url);
  // Rutas de la app: un Origin ajeno se rechaza (además de CORS).
  if (badOrigin(env, request)) return json(env, request, 403, { error: 'origin' });
  if (request.method === 'GET' && p === '/oauth/me') {
    return (await loadSession(env, request)) ? json(env, request, 200, { ok: true }) : json(env, request, 401, { error: 'session' });
  }
  if (request.method !== 'POST') return p.startsWith('/oauth/') ? json(env, request, 405, { error: 'method' }) : text(404, 'Not found');
  switch (p) {
    case '/oauth/begin': return begin(env, request, url);
    case '/oauth/pending': return pending(env, request);
    case '/oauth/exchange': return exchange(env, request);
    case '/oauth/session': return createSession(env, request);
    case '/oauth/sign': return signApi(env, request);
    case '/oauth/logout': {
      const sess = await loadSession(env, request);
      if (sess) await storeOf(env).delete(sess.key);
      return json(env, request, 200, { ok: true });
    }
    default: return text(404, 'Not found');
  }
}

// Deja rastro de una falla sin datos sensibles: solo la ruta conocida (sin consulta) y el motivo, si es uno propio.
const ROUTES = ['begin', 'pending', 'callback', 'exchange', 'session', 'sign', 'me', 'logout'].map(r => '/oauth/' + r);
const REASONS = ['store', 'clave de cifrado inválida', 'no se pudo descifrar'];
function logFailure(request, e) {
  const path = new URL(request.url).pathname;
  console.error(JSON.stringify({
    message: 'error interno',
    route: ROUTES.includes(path) ? path : 'otra',
    error: (e instanceof Error && e.name) || 'desconocido',
    reason: e instanceof Error && REASONS.includes(e.message) ? e.message : 'no clasificado'
  }));
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (e) {
      logFailure(request, e);
      return text(500, 'Error interno'); // sin detalles: podrían incluir datos sensibles
    }
  }
};
