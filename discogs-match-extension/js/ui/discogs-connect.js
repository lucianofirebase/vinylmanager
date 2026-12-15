/**
 * "Conectar con Discogs" (OAuth): botón, estado conectado / desconectar y errores.
 * Se dibuja en cada [data-discogs-connect] (asistente de inicio y Ajustes). Si el backend de OAuth no
 * está configurado (DiscogsOAuth.isConfigured() falso) no se muestra nada y queda el token personal.
 * La lógica de la conexión está en js/infrastructure/discogs-oauth.js.
 */
(function () {
  const ERRORS = {
    denied: 'Cancelaste la autorización en Discogs. Podés intentarlo de nuevo cuando quieras.',
    request_token: 'No se pudo iniciar la conexión con Discogs. Probá de nuevo en unos minutos.',
    access_token: 'Discogs no confirmó la autorización. Probá de nuevo.',
    code: 'La autorización venció antes de terminar. Probá de nuevo.',
    network: 'No hay conexión con el servicio de autorización. Revisá tu internet y probá de nuevo.',
    expired: 'Tu conexión con Discogs venció o fue revocada. Conectá de nuevo.',
    state: 'Esa autorización no se inició desde esta ventana, así que no se usó. Si querés conectar tu cuenta, tocá "Conectar con Discogs".',
    config: 'La conexión con Discogs no está disponible en esta versión.'
  };
  let busy = false;
  let lastError = '';

  function render() {
    const slots = document.querySelectorAll('[data-discogs-connect]');
    if (!DiscogsOAuth.isConfigured()) {
      slots.forEach(el => { el.hidden = true; el.innerHTML = ''; });
      return;
    }
    const connected = DiscogsOAuth.isConnected();
    const user = escapeHTML(DiscogsOAuth.getUsername());
    const error = lastError ? `<p class="discogs-connect__error" role="alert">${escapeHTML(lastError)}</p>` : '';
    slots.forEach(el => {
      el.hidden = false;
      el.innerHTML = connected
        ? `<div class="discogs-connect is-connected">
            <span class="material-symbols-outlined discogs-connect__icon" aria-hidden="true">verified_user</span>
            <span class="discogs-connect__text">Conectado con Discogs como <strong>${user}</strong></span>
            <button type="button" class="discogs-connect__link" data-discogs-action="disconnect">Desconectar</button>
          </div>`
        : `<div class="discogs-connect">
            <button type="button" class="discogs-connect__btn" data-discogs-action="connect"${busy ? ' disabled aria-busy="true"' : ''}>
              <span class="material-symbols-outlined" aria-hidden="true">${busy ? 'hourglass_top' : 'link'}</span>
              ${busy ? 'Esperando autorización…' : 'Conectar con Discogs'}
            </button>
            <p class="discogs-connect__hint">Autorizás el acceso en la página oficial de Discogs y volvés acá con tu cuenta conectada. No hace falta generar ningún token.</p>
            ${error}
          </div>`;
    });
  }

  function onConnected(username) {
    lastError = '';
    setLoggedInUser(username);
    showToast(`Cuenta de Discogs conectada: ${username}`, 'success', 3500);
  }

  async function connect() {
    if (busy) return;
    busy = true;
    lastError = '';
    render();
    try {
      // En la web la página se va a Discogs y vuelve con el resultado en la URL (ver handleReturn).
      const webReturnUrl = location.href.split('#')[0];
      const { username } = await DiscogsOAuth.connect({ webReturnUrl, navigate: (url) => location.assign(url) });
      onConnected(username);
    } catch (e) {
      lastError = ERRORS[e && e.reason] || ERRORS.request_token;
      log(`[Discogs] No se completó la conexión (${(e && e.reason) || 'error'}${e && e.status ? ', Discogs ' + e.status : ''}).`, 'error');
    } finally {
      busy = false;
      render();
    }
  }

  async function disconnect() {
    await DiscogsOAuth.disconnect();
    showToast('Cuenta de Discogs desconectada. Si tenías un token personal, se sigue usando ese.', 'info', 4000);
  }

  // Web: al volver de Discogs la URL trae #vsm_oauth=…; se lee, se borra de la barra y se completa.
  async function handleReturn() {
    const href = location.href;
    if (!DiscogsOAuth.parseResult(href)) return;
    history.replaceState(null, '', href.split('#')[0]); // el código no queda en la barra ni en el historial
    if (!DiscogsOAuth.isConfigured()) return;
    busy = true;
    render();
    try {
      const { username } = await DiscogsOAuth.completeFromUrl(href);
      onConnected(username);
    } catch (e) {
      lastError = ERRORS[e && e.reason] || ERRORS.request_token;
    } finally {
      busy = false;
      render();
    }
  }

  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-discogs-action]');
    if (!btn) return;
    e.preventDefault();
    if (btn.getAttribute('data-discogs-action') === 'connect') connect();
    else disconnect();
  });

  document.addEventListener('vsm:oauth-change', e => {
    if (e.detail && e.detail.reason === 'expired') {
      lastError = ERRORS.expired;
      showToast(ERRORS.expired, 'error', 5000);
    }
    render();
  });

  const init = () => { render(); handleReturn(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.DiscogsConnectUI = { render, connect, disconnect, handleReturn };
})();
