/**
 * Vinyl Stock Manager • Conexión con Discogs por OAuth 1.0a (js/infrastructure/discogs-oauth.js)
 *
 * El Consumer Secret vive solo en el backend (oauth-worker/, un Cloudflare Worker) y la app nunca lo ve.
 * El Worker solo FIRMA: todos los pedidos a Discogs salen de acá, de la PC del usuario, con el encabezado
 * Authorization que devuelve el Worker. Discogs limita por IP y rechaza (429) los pedidos que salen de
 * Cloudflare; así cada usuario usa su propio límite, como con el token personal.
 *
 * Conectar (solo en la extensión, con chrome.identity: Discogs no permite estos pasos desde una página web):
 *   begin → request_token (Discogs) → pending → ventana de autorización de discogs.com → vuelve con un código
 *   → exchange → access_token (Discogs) → session (el Worker guarda las credenciales; acá queda una sesión
 *   opaca y el secreto del usuario se descarta) → identity (Discogs) para el nombre de usuario.
 * Cada conexión lleva un nonce (state): solo se acepta la vuelta con el nonce que generó esta conexión.
 *
 * Sin backend configurado, o en la web, no se ofrece: la cuenta solo se conecta desde la extensión.
 */
(function (global) {
  // URL del Worker desplegado (sin barra final). Vacía = conexión por OAuth desactivada. Ver oauth-worker/README.md.
  const BACKEND_URL = 'https://vsm-discogs-oauth.vinylmanager.workers.dev';

  const STORAGE_KEY = 'discogs_oauth';
  const API_ORIGIN = 'https://api.discogs.com';

  function createDiscogsOAuth({
    backendUrl = BACKEND_URL,
    storage = global.localStorage,
    fetchImpl = (...a) => global.fetch(...a),
    identity = () => (global.chrome && global.chrome.identity) || null,
    randomState = () => {
      const b = new Uint8Array(24);
      global.crypto.getRandomValues(b);
      return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    },
    emit = (detail) => { if (global.document) global.document.dispatchEvent(new CustomEvent('vsm:oauth-change', { detail })); }
  } = {}) {
    let backend = String(backendUrl || '').replace(/\/+$/, '');

    function read() {
      try {
        const v = JSON.parse(storage.getItem(STORAGE_KEY));
        return v && typeof v.session === 'string' && v.session ? v : null;
      } catch { return null; }
    }
    function write(v) {
      try {
        if (v) storage.setItem(STORAGE_KEY, JSON.stringify(v));
        else storage.removeItem(STORAGE_KEY);
      } catch { /* sin almacenamiento: dura lo que la página */ }
    }

    const getIdentity = () => {
      const id = identity();
      return id && typeof id.launchWebAuthFlow === 'function' && typeof id.getRedirectURL === 'function' ? id : null;
    };
    const isConfigured = () => Boolean(backend) && Boolean(getIdentity());
    const isConnected = () => isConfigured() && Boolean(read());
    const getUsername = () => (read() || {}).username || '';
    const fail = (reason, status) => Object.assign(new Error(`Conexión con Discogs: ${reason}`), { reason, status: status || '' });

    async function logoutSession(session) {
      try { await fetchImpl(`${backend}/oauth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${session}` } }); } catch { /* ya se borró acá */ }
    }
    function clear(reason) {
      const s = read();
      write(null);
      if (s) {
        emit({ connected: false, reason });
        if (reason === 'expired') logoutSession(s.session);
      }
    }

    async function backendPost(path, body, session) {
      let resp;
      try {
        resp = await fetchImpl(`${backend}${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session}` } : {}) },
          body: JSON.stringify(body || {})
        });
      } catch { throw fail('network'); }
      let data = {};
      try { data = (await resp.json()) || {}; } catch { /* sin cuerpo */ }
      return { status: resp.status, ok: resp.ok, data };
    }

    // Pedido firmado de la conexión (request_token / access_token), directo a Discogs.
    async function discogsTokenStep(step, signed) {
      let resp;
      try {
        resp = await fetchImpl(signed.url, { method: signed.method || 'POST', headers: { Authorization: signed.authorization, 'Content-Type': 'application/x-www-form-urlencoded' } });
      } catch { throw fail(step, 'net'); }
      const text = await resp.text().catch(() => '');
      if (!resp.ok) throw fail(step, String(resp.status));
      const p = Object.fromEntries(new URLSearchParams(text));
      if (!p.oauth_token || !p.oauth_token_secret) throw fail(step);
      return p;
    }

    // https://api.discogs.com/<ruta>?<query>, sin ?token= (el personal no se mezcla con la cuenta conectada).
    function toApiUrl(apiUrl) {
      const u = new URL(apiUrl);
      if (u.origin !== API_ORIGIN) throw new Error('Solo se firman pedidos a api.discogs.com');
      u.searchParams.delete('token');
      return u.toString();
    }

    async function fetchApi(apiUrl) {
      const s = read();
      if (!s || !backend) throw new Error('Discogs no está conectado');
      const signed = await backendPost('/oauth/sign', { url: toApiUrl(apiUrl) }, s.session);
      if (signed.status === 401) clear('expired'); // sesión borrada o vencida en el backend
      if (!signed.ok) return new Response(JSON.stringify({ message: 'No se pudo firmar el pedido' }), { status: signed.status, headers: { 'Content-Type': 'application/json' } });
      const resp = await fetchImpl(signed.data.url, { method: 'GET', headers: { Authorization: signed.data.authorization, Accept: 'application/json' } });
      if (resp.status === 401) clear('expired'); // el usuario revocó el acceso en Discogs
      return resp;
    }

    // Cambios en la lista de deseos (PUT o DELETE). Un backend viejo ignora method y firma un GET: no sirve, y mandarlo
    // daría 401 como si el acceso estuviera revocado; por eso se comprueba qué firmó.
    async function sendApi(method, apiUrl) {
      const s = read();
      if (!s || !backend) throw new Error('Discogs no está conectado');
      const signed = await backendPost('/oauth/sign', { url: toApiUrl(apiUrl), method }, s.session);
      if (signed.status === 401) { clear('expired'); throw new Error('Sesión vencida'); }
      if (!signed.ok) throw new Error('No se pudo firmar el pedido');
      if (signed.data.method !== method) throw Object.assign(new Error('El backend no firma cambios'), { code: 'unsupported' });
      return fetchImpl(signed.data.url, { method, headers: { Authorization: signed.data.authorization, Accept: 'application/json' } });
    }

    // Lee el resultado que el backend deja en el fragmento (#vsm_oauth=ok&code=… o #vsm_oauth=error&reason=…).
    function parseResult(url) {
      const hash = String(url || '').split('#')[1] || '';
      const p = new URLSearchParams(hash);
      if (!p.has('vsm_oauth')) return null;
      const state = p.get('state') || '';
      return p.get('vsm_oauth') === 'ok' ? { ok: true, code: p.get('code') || '', state } : { ok: false, reason: p.get('reason') || 'unknown', state };
    }

    async function finish(finalUrl, state) {
      const result = parseResult(finalUrl);
      if (!result) throw fail('unknown');
      if (result.state !== state) throw fail('state');
      if (!result.ok) throw fail(result.reason);
      const ex = await backendPost('/oauth/exchange', { code: result.code });
      if (!ex.ok) throw fail('code');
      const access = await discogsTokenStep('access_token', ex.data);
      const created = await backendPost('/oauth/session', { ticket: ex.data.ticket, token: access.oauth_token, secret: access.oauth_token_secret });
      if (!created.ok || !created.data.session) throw fail('code');
      const { session, identity: id } = created.data;
      let username = '';
      try {
        const r = await fetchImpl(id.url, { method: 'GET', headers: { Authorization: id.authorization, Accept: 'application/json' } });
        if (r.ok) username = String((await r.json()).username || '');
      } catch { /* sin usuario no se conecta */ }
      if (!username) { await logoutSession(session); throw fail('access_token'); }
      write({ session, username, connectedAt: Date.now() });
      emit({ connected: true, username });
      return { username };
    }

    async function connect() {
      const id = getIdentity();
      if (!backend || !id) throw fail('config');
      const returnUrl = id.getRedirectURL('discogs');
      const state = randomState();
      const begun = await backendPost('/oauth/begin', { return: returnUrl, state });
      if (!begun.ok) throw fail('request_token');
      const req = await discogsTokenStep('request_token', begun.data);
      const pend = await backendPost('/oauth/pending', { return: returnUrl, state, token: req.oauth_token, secret: req.oauth_token_secret });
      if (!pend.ok) throw fail('request_token');
      let finalUrl;
      const openedAt = Date.now();
      try {
        finalUrl = await id.launchWebAuthFlow({ url: pend.data.authorizeUrl, interactive: true });
      } catch (e) {
        // Chrome rechaza cuando la ventana termina sin volver a la extensión: si se cierra, o si una página del
        // proceso (p. ej. el inicio de sesión de Discogs) no carga. Su mensaje y el tiempo quedan para el registro.
        const err = fail('window');
        err.detail = `${String((e && e.message) || e).slice(0, 120)}; ${Math.round((Date.now() - openedAt) / 1000)} s`;
        throw err;
      }
      return finish(finalUrl, state);
    }

    async function disconnect() {
      const s = read();
      write(null);
      emit({ connected: false, reason: 'logout' });
      if (s && backend) await logoutSession(s.session);
    }

    return {
      isConfigured, isConnected, getUsername, fetchApi, sendApi, toApiUrl, parseResult, connect, disconnect,
      configure(opts = {}) { if ('backendUrl' in opts) backend = String(opts.backendUrl || '').replace(/\/+$/, ''); }
    };
  }

  global.createDiscogsOAuth = createDiscogsOAuth;
  global.DiscogsOAuth = createDiscogsOAuth();
  if (typeof module !== 'undefined' && module.exports) module.exports = { createDiscogsOAuth, BACKEND_URL };
})(typeof window !== 'undefined' ? window : globalThis);
