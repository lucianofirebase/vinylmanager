// Wishlist Matcher for Discogs: ventana chica de la extensión

document.addEventListener('DOMContentLoaded', async () => {
  const versionTag = document.getElementById('popup-version');
  if (versionTag && typeof chrome !== 'undefined' && chrome.runtime?.getManifest) versionTag.textContent = 'v' + chrome.runtime.getManifest().version;

  const openDashboardBtn = document.getElementById('open-dashboard-btn');
  const popupUsername = document.getElementById('popup-username');
  const popupStatusLabel = document.getElementById('popup-status-label');

  // Cuenta conectada con "Conectar con Discogs" (la guarda js/infrastructure/discogs-oauth.js)
  showConnectedAccount(popupUsername, popupStatusLabel);

  // Main Dashboard Action (re-uses existing tab or opens new one)
  if (openDashboardBtn) {
    openDashboardBtn.addEventListener('click', () => {
      openOrFocusTab('dashboard.html');
    });
  }
});

// Si la app ya está abierta, la trae al frente sin tocarla: antes le volvía a cargar la dirección, y eso cortaba un
// análisis en curso. getContexts ve las pestañas de la propia extensión sin pedir el permiso "tabs".
async function openOrFocusTab(targetPath) {
  if (typeof chrome === 'undefined' || !chrome.tabs) { window.open(targetPath, '_blank'); return; }
  const url = chrome.runtime.getURL(targetPath);
  let open = null;
  try {
    const contexts = await chrome.runtime.getContexts({ contextTypes: ['TAB'] });
    open = contexts.find(c => c.tabId >= 0 && String(c.documentUrl || '').startsWith(url));
  } catch (e) { /* navegador sin getContexts: se abre una pestaña nueva */ }
  if (!open) { chrome.tabs.create({ url }); return; }
  chrome.tabs.update(open.tabId, { active: true });
  chrome.windows.update(open.windowId, { focused: true });
}

function showConnectedAccount(userEl, statusEl) {
  const dot = document.getElementById('popup-status-dot');
  let username = '';
  try {
    const saved = JSON.parse(localStorage.getItem('discogs_oauth'));
    username = (saved && saved.session && saved.username) || '';
  } catch (e) {}

  if (userEl) userEl.textContent = username || t('popup.notConnected');
  if (statusEl) {
    statusEl.textContent = username ? t('popup.active') : t('popup.disconnected');
    statusEl.classList.toggle('is-off', !username);
  }
  if (dot) dot.classList.toggle('is-off', !username);
}
