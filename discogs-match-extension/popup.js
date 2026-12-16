// Discogs Matcher Pro - Popup Controller

document.addEventListener('DOMContentLoaded', async () => {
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
    statusEl.style.color = username ? '' : '#E02B20';
  }
  if (dot) {
    dot.style.background = username ? '#10B981' : '#E02B20';
    dot.style.boxShadow = username ? '0 0 6px rgba(16, 185, 129, 0.4)' : 'none';
  }
}
