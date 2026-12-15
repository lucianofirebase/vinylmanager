/**
 * "Conectar con Discogs" (OAuth): botón, estado conectado / desconectar y errores.
 * Se dibuja en cada [data-discogs-connect] (asistente de inicio y Ajustes). Es la única forma de conectar la
 * cuenta: solo existe en la extensión (DiscogsOAuth.isConfigured()); en otro contexto se avisa eso.
 * La lógica de la conexión está en js/infrastructure/discogs-oauth.js.
 */
(function () {
  const ERRORS = {
    denied: 'Cancelaste la autorización en Discogs. Podés intentarlo de nuevo cuando quieras.',
    window: 'La ventana de Discogs se cerró antes de terminar la autorización. Probá de nuevo.',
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
      slots.forEach(el => {
        el.hidden = false;
        el.innerHTML = '<p class="discogs-connect__hint">Para conectar tu cuenta de Discogs, usá la extensión de Chrome.</p>';
      });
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
      const { username } = await DiscogsOAuth.connect();
      onConnected(username);
    } catch (e) {
      lastError = ERRORS[e && e.reason] || ERRORS.request_token;
      showToast(lastError, 'error', 5000);
      log(`[Discogs] No se completó la conexión (${(e && e.reason) || 'error'}${e && e.status ? ', Discogs ' + e.status : ''}${e && e.detail ? ': ' + e.detail : ''}).`, 'error');
    } finally {
      busy = false;
      render();
    }
  }

  // Desconectar: borra la sesión y vuelve al asistente inicial (js/app.js).
  function disconnect() {
    return disconnectUserSession(true);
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

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
  else render();

  window.DiscogsConnectUI = { render, connect, disconnect };
})();
