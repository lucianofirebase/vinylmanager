/**
 * "Conectar con Discogs" (OAuth): botón, estado conectado / desconectar y errores.
 * Se dibuja en cada [data-discogs-connect] (asistente de inicio y Ajustes). Es la única forma de conectar la
 * cuenta: solo existe en la extensión (DiscogsOAuth.isConfigured()); en otro contexto se avisa eso.
 * La lógica de la conexión está en js/infrastructure/discogs-oauth.js.
 */
(function () {
  // Motivo de error → texto (se traduce al mostrarlo, así sigue el idioma elegido).
  const ERROR_REASONS = ['denied', 'window', 'request_token', 'access_token', 'code', 'network', 'expired', 'state', 'config'];
  const errorText = (reason) => t('connect.err.' + (ERROR_REASONS.includes(reason) ? reason : 'request_token'));
  let busy = false;
  let lastError = '';

  function render() {
    const slots = document.querySelectorAll('[data-discogs-connect]');
    if (!DiscogsOAuth.isConfigured()) {
      slots.forEach(el => {
        el.hidden = false;
        el.innerHTML = '<p class="discogs-connect__hint">' + t('connect.webOnly') + '</p>';
      });
      return;
    }
    const connected = DiscogsOAuth.isConnected();
    const user = escapeHTML(DiscogsOAuth.getUsername());
    const error = lastError ? `<p class="discogs-connect__error" role="alert">${escapeHTML(errorText(lastError))}</p>` : '';
    slots.forEach(el => {
      el.hidden = false;
      el.innerHTML = connected
        ? `<div class="discogs-connect is-connected">
            <span class="material-symbols-outlined discogs-connect__icon" aria-hidden="true">verified_user</span>
            <span class="discogs-connect__text">${t('connect.connectedAs', { user })}</span>
            <button type="button" class="discogs-connect__link" data-discogs-action="disconnect">${t('connect.disconnect')}</button>
          </div>`
        : `<div class="discogs-connect">
            <button type="button" class="discogs-connect__btn" data-discogs-action="connect"${busy ? ' disabled aria-busy="true"' : ''}>
              <span class="material-symbols-outlined" aria-hidden="true">${busy ? 'hourglass_top' : 'link'}</span>
              ${busy ? t('connect.waiting') : t('connect.button')}
            </button>
            <p class="discogs-connect__hint">${t('connect.hint')}</p>
            ${error}
          </div>`;
    });
  }

  function onConnected(username) {
    lastError = '';
    setLoggedInUser(username);
    retryFailedShippingPolicies();
    showToast(t('connect.toast', { user: username }), 'success', 3500);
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
      lastError = (e && e.reason) || 'request_token';
      showToast(errorText(lastError), 'error', 5000);
      log(t('connect.failLog', { detail: `${(e && e.reason) || 'error'}${e && e.status ? ', Discogs ' + e.status : ''}${e && e.detail ? ': ' + e.detail : ''}` }), 'error');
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
      lastError = 'expired';
      showToast(errorText('expired'), 'error', 5000);
    }
    render();
  });
  document.addEventListener('vsm:language-change', render);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
  else render();

  window.DiscogsConnectUI = { render, connect, disconnect };
})();
