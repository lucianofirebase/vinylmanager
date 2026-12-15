/**
 * Vinyl Stock Manager • Conexión con Discogs por OAuth 1.0a (js/infrastructure/discogs-oauth.js)
 *
 * El Consumer Secret vive solo en el backend (oauth-worker/, un Cloudflare Worker): la app nunca lo ve.
 * Flujo: "Conectar con Discogs" abre <backend>/oauth/start → el usuario autoriza en discogs.com → el
 * backend vuelve a la app con un código de un solo uso → la app lo canjea por una sesión opaca.
 * Con sesión, los pedidos a api.discogs.com se hacen a <backend>/api/... y el backend los firma.
 *
 * Mientras BACKEND_URL esté vacío la conexión no se ofrece y todo sigue como antes (token personal).
 * El token personal sigue funcionando si no hay sesión OAuth (compatibilidad hasta validar OAuth).
 */
(function (global) {
  // URL del Worker desplegado (sin barra final), p. ej. 'https://vsm-discogs-oauth.<cuenta>.workers.dev'.
  // Vacía = conexión por OAuth desactivada. Ver oauth-worker/README.md.
  const BACKEND_URL = '';

  const STORAGE_KEY = 'discogs_oauth';
  const API_ORIGIN = 'https://api.discogs.com';

  function createDiscogsOAuth({
    backendUrl = BACKEND_URL,
    storage = global.localStorage,
    fetchImpl = (...a) => global.fetch(...a),
    identity = () => (global.chrome && global.chrome.identity) || null,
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

    const isConfigured = () => Boolean(backend);
    const isConnected = () => isConfigured() && Boolean(read());
    const getUsername = () => (read() || {}).username || '';

    function clear(reason) {
      const had = Boolean(read());
      write(null);
      if (had) emit({ connected: false, reason });
    }

    // https://api.discogs.com/<ruta>?<query> → <backend>/api/<ruta>?<query> (sin ?token=: no se manda al backend)
    function toBackendUrl(apiUrl) {
      const u = new URL(apiUrl);
      if (u.origin !== API_ORIGIN) throw new Error('Solo se firman pedidos a api.discogs.com');
      u.searchParams.delete('token');
      return `${backend}/api${u.pathname}${u.search}`;
    }

    async function fetchApi(apiUrl) {
      const s = read();
      if (!s || !backend) throw new Error('Discogs no está conectado');
      const resp = await fetchImpl(toBackendUrl(apiUrl), { method: 'GET', headers: { Authorization: `Bearer ${s.session}`, Accept: 'application/json' } });
      if (resp.status === 401) clear('expired'); // revocado en Discogs o sesión borrada en el backend
      return resp;
    }

    // La URL a la que el backend vuelve: en la extensión, la de chrome.identity; en la web, la página actual.
    function startUrl(returnUrl) {
      return `${backend}/oauth/start?return=${encodeURIComponent(returnUrl)}`;
    }

    // Lee el resultado que el backend deja en el fragmento (#vsm_oauth=ok&code=… o #vsm_oauth=error&reason=…).
    function parseResult(url) {
      const hash = String(url || '').split('#')[1] || '';
      const p = new URLSearchParams(hash);
      if (!p.has('vsm_oauth')) return null;
      return p.get('vsm_oauth') === 'ok' ? { ok: true, code: p.get('code') || '' } : { ok: false, reason: p.get('reason') || 'unknown' };
    }

    async function completeFromUrl(url) {
      const result = parseResult(url);
      if (!result) throw Object.assign(new Error('Sin resultado de autorización'), { reason: 'unknown' });
      if (!result.ok) throw Object.assign(new Error('Autorización no completada'), { reason: result.reason });
      let resp;
      try {
        resp = await fetchImpl(`${backend}/oauth/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: result.code }) });
      } catch {
        throw Object.assign(new Error('Sin conexión con el servicio de autorización'), { reason: 'network' });
      }
      if (!resp.ok) throw Object.assign(new Error('El código de autorización no es válido'), { reason: 'code' });
      const data = await resp.json();
      if (!data || !data.session || !data.username) throw Object.assign(new Error('Respuesta inválida'), { reason: 'code' });
      write({ session: data.session, username: data.username, connectedAt: Date.now() });
      emit({ connected: true, username: data.username });
      return { username: data.username };
    }

    // Extensión: ventana de autorización de Chrome (chrome.identity), vuelve sola.
    // Web: navega a Discogs; al volver, la página llama a completeFromUrl(location.href).
    async function connect({ webReturnUrl, navigate } = {}) {
      if (!backend) throw Object.assign(new Error('Conexión con Discogs no configurada'), { reason: 'config' });
      const id = identity();
      if (id && typeof id.launchWebAuthFlow === 'function' && typeof id.getRedirectURL === 'function') {
        let finalUrl;
        try {
          finalUrl = await id.launchWebAuthFlow({ url: startUrl(id.getRedirectURL('discogs')), interactive: true });
        } catch {
          // Chrome rechaza cuando el usuario cierra la ventana: equivale a cancelar.
          throw Object.assign(new Error('Ventana de autorización cerrada'), { reason: 'denied' });
        }
        return completeFromUrl(finalUrl);
      }
      navigate(startUrl(webReturnUrl));
      return new Promise(() => {}); // la página se va a Discogs
    }

    async function disconnect() {
      const s = read();
      write(null);
      emit({ connected: false, reason: 'logout' });
      if (s && backend) {
        try { await fetchImpl(`${backend}/oauth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${s.session}` } }); } catch { /* ya se borró acá */ }
      }
    }

    return {
      isConfigured, isConnected, getUsername, fetchApi, toBackendUrl, parseResult, completeFromUrl, connect, disconnect,
      configure(opts = {}) { if ('backendUrl' in opts) backend = String(opts.backendUrl || '').replace(/\/+$/, ''); }
    };
  }

  global.createDiscogsOAuth = createDiscogsOAuth;
  global.DiscogsOAuth = createDiscogsOAuth();
  if (typeof module !== 'undefined' && module.exports) module.exports = { createDiscogsOAuth, BACKEND_URL };
})(typeof window !== 'undefined' ? window : globalThis);
