// Discogs Matcher Pro - Popup Controller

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

function openOrFocusTab(targetPath) {
  if (typeof chrome !== 'undefined' && chrome.tabs) {
    const fullTarget = chrome.runtime.getURL(targetPath);
    const basePath = chrome.runtime.getURL('dashboard.html');

    chrome.tabs.query({}, (tabs) => {
      const existingTab = tabs && tabs.find(t => t.url && t.url.startsWith(basePath));
      if (existingTab && existingTab.id) {
        chrome.tabs.update(existingTab.id, { active: true, url: fullTarget });
        if (existingTab.windowId) {
          chrome.windows.update(existingTab.windowId, { focused: true });
        }
      } else {
        chrome.tabs.create({ url: fullTarget });
      }
    });
  } else {
    window.open(targetPath, '_blank');
  }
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
