/**
 * Vinyl Stock Manager • Network & Proxy Layer (js/network.js)
 * Background tab proxy, direct fetch, exponential backoff, rate limiting & file downloads
 */

// Resilient Exponential Backoff with Jitter for Network & Discogs Rate-Limiting
let globalRateLimitCooldownPromise = null;

async function retryOnRateLimit(fn, retries = 5, initialDelay = 2200) {
  // If another request is currently waiting out a cooldown, queue behind it
  if (globalRateLimitCooldownPromise) {
    await globalRateLimitCooldownPromise;
  }

  let delay = initialDelay;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      // 1. Check for session expiration: abort retries immediately to protect progress
      if (error && (error.isSessionExpired || (error.message && error.message.toLowerCase().includes('session expired')))) {
        console.warn('[SessionGuard] Sesión expirada detectada. Abortando reintentos para solicitar reautenticación.');
        throw error;
      }

      // 2. Check for rate limiting (429 or explicit flag)
      const isRateLimit = error && (
        error.isRateLimited || 
        (error.message && (error.message.includes('429') || error.message.toLowerCase().includes('too many requests')))
      );

      if (isRateLimit && attempt <= retries) {
        // Compute backoff with +/- 20% randomized jitter to prevent synchronous re-bursts
        const jitterMultiplier = 0.8 + (Math.random() * 0.4); // 0.8 to 1.2
        const sleepTimeMs = Math.round(delay * jitterMultiplier);
        const sleepSec = (sleepTimeMs / 1000).toFixed(1);

        log(`[Anti-Rate-Limit] Límite de consultas Discogs detectado. Pausando ${sleepSec}s (reintento ${attempt}/${retries})...`, 'action');
        if (logLatestTicker) logLatestTicker.textContent = `[Enfriamiento ${sleepSec}s] Protegiendo sesión ante límite 429...`;

        // Establish global lock so parallel batch requests pause as well
        let cooldownResolver;
        globalRateLimitCooldownPromise = new Promise(res => { cooldownResolver = res; });

        await new Promise(resolve => setTimeout(resolve, sleepTimeMs));

        globalRateLimitCooldownPromise = null;
        if (cooldownResolver) cooldownResolver();

        delay = Math.min(delay * 2.2, 45000); // Exponential backoff capped at 45 seconds
      } else {
        throw error;
      }
    }
  }
}

// Direct fetch (no proxy)
async function fetchDirect(url, options = {}) {
  return retryOnRateLimit(async () => {
    console.log(`[DirectFetch] Iniciando fetch directo para URL: ${redactUrl(url)}`);
    try {
      const headers = {
        'Accept': 'application/json, text/html, */*'
      };
      if (url.includes('api.discogs.com')) {
        let authHeader = (options.headers && options.headers['Authorization']) || 
          (typeof getDiscogsAuthHeader === 'function' ? getDiscogsAuthHeader() : null);
        if (!authHeader && typeof ensureDiscogsClientToken === 'function') {
          authHeader = await ensureDiscogsClientToken();
        }
        if (authHeader) {
          headers['Authorization'] = authHeader;
        }
      }
      if (options.headers) {
        Object.assign(headers, options.headers);
      }

      // API de Discogs: frenar antes de quedarse sin pedidos (ver js/infrastructure/discogs-rate-limiter.js).
      const isDiscogsApi = url.includes('api.discogs.com');
      if (isDiscogsApi) {
        const waited = await discogsRateLimiter.waitTurn();
        if (waited > 0) console.log(`[RateLimit] Quedaban pocos pedidos a la API de Discogs: espera de ${(waited / 1000).toFixed(1)}s`);
      }
      // Con la cuenta conectada por OAuth, el backend firma el pedido (js/infrastructure/discogs-oauth.js);
      // si no, sigue el token personal de siempre.
      const viaOAuth = isDiscogsApi && (options.method || 'GET') === 'GET' && DiscogsOAuth.isConnected();
      const response = viaOAuth
        ? await DiscogsOAuth.fetchApi(url)
        : await fetch(url, {
          method: options.method || 'GET',
          headers: headers
        });
      if (isDiscogsApi) discogsRateLimiter.noteResponse(response.headers);
      console.log(`[DirectFetch] Status respuesta: ${response.status} para URL: ${redactUrl(url)}`);
      if (response.status === 429) {
        throw new Error(`HTTP Error 429: Too Many Requests`);
      }
      if (!response.ok) {
        throw new Error(`HTTP Error ${response.status}`);
      }
      const text = await response.text();
      console.log(`[DirectFetch] Éxito. Descargados ${text.length} bytes.`);
      return text;
    } catch (error) {
      console.warn(`[DirectFetch] Error en fetch directo para URL: ${redactUrl(url)}:`, error.message);
      // In web mode without extension privileges, browser blocks cross-origin requests.
      // Attempt proxy fallback for API requests:
      if (!IS_EXTENSION && (error.message?.includes('Failed to fetch') || error.name === 'TypeError')) {
        try {
          console.log(`[DirectFetch] Intentando proxy CORS para: ${redactUrl(url)}`);
          const proxyUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`;
          const proxyResp = await fetch(proxyUrl);
          if (proxyResp.ok) {
            const proxyText = await proxyResp.text();
            console.log(`[DirectFetch] Éxito vía proxy CORS. ${proxyText.length} bytes.`);
            return proxyText;
          }
        } catch (proxyErr) {
          console.error(`[DirectFetch] Proxy CORS falló:`, proxyErr.message);
        }
      }
      throw error;
    }
  });
}

// Singleton lock for proxy tab creation to eliminate race conditions
let activeProxyTabPromise = null;
const managedProxyTabIds = new Set();

/**
 * Ensures there is at most ONE valid Discogs proxy tab available.
 * Multiple concurrent callers await the exact same Promise,
 * completely preventing multiple duplicate tabs from being opened!
 */
async function getOrCreateProxyTab() {
  // 1. If user already has any Discogs tab open, use it directly (0 new tabs opened!)
  try {
    const existingTabs = await new Promise((resolve) => {
      chrome.tabs.query({ url: "*://*.discogs.com/*" }, (result) => resolve(result || []));
    });
    if (existingTabs.length > 0) {
      console.log(`[ProxyFetch] Usando pestaña Discogs abierta del usuario (ID: ${existingTabs[0].id})`);
      return existingTabs[0];
    }
  } catch (e) {}

  // 2. If we previously created a proxy tab and it's still alive, reuse it
  if (state.proxyTabId !== null) {
    try {
      const existingProxy = await new Promise((resolve, reject) => {
        chrome.tabs.get(state.proxyTabId, (tabInfo) => {
          if (chrome.runtime.lastError || !tabInfo) reject();
          else resolve(tabInfo);
        });
      });
      if (existingProxy) {
        console.log(`[ProxyFetch] Reusando pestaña proxy creada previamente (ID: ${existingProxy.id})`);
        return existingProxy;
      }
    } catch (e) {
      state.proxyTabId = null;
    }
  }

  // 3. If a tab creation is already in progress, await the existing promise!
  if (activeProxyTabPromise) {
    console.log('[ProxyFetch] Esperando pestaña proxy ya en creación (evitando pestañas duplicadas)...');
    return await activeProxyTabPromise;
  }

  // 4. Create single background tab with mutex lock
  activeProxyTabPromise = new Promise((resolve, reject) => {
    console.log('[ProxyFetch] Creando una única pestaña de Discogs en segundo plano...');
    chrome.tabs.create({ url: "https://www.discogs.com/", active: false }, (tab) => {
      if (chrome.runtime.lastError || !tab) {
        activeProxyTabPromise = null;
        return reject(chrome.runtime.lastError || new Error("Failed to create tab"));
      }

      state.proxyTabId = tab.id;
      managedProxyTabIds.add(tab.id);

      const listener = (tabId, changeInfo) => {
        if (tabId === tab.id && changeInfo.status === 'complete') {
          chrome.tabs.onUpdated.removeListener(listener);
          console.log(`[ProxyFetch] Pestaña proxy única lista (ID: ${tab.id})`);
          setTimeout(() => {
            activeProxyTabPromise = null;
            resolve(tab);
          }, 350);
        }
      };
      chrome.tabs.onUpdated.addListener(listener);

      // Safety timeout in case onUpdated doesn't fire
      setTimeout(() => {
        chrome.tabs.onUpdated.removeListener(listener);
        activeProxyTabPromise = null;
        resolve(tab);
      }, 7000);
    });
  });

  return await activeProxyTabPromise;
}

/**
 * Closes all proxy tabs created by the extension to leave zero orphan tabs.
 */
function closeAllProxyTabs() {
  if (managedProxyTabIds.size > 0) {
    managedProxyTabIds.forEach((tabId) => {
      try {
        chrome.tabs.remove(tabId, () => {
          if (chrome.runtime.lastError) {}
        });
      } catch (e) {}
    });
    managedProxyTabIds.clear();
  }
  if (state.proxyTabId !== null) {
    try {
      chrome.tabs.remove(state.proxyTabId, () => {});
    } catch (e) {}
    state.proxyTabId = null;
  }
  activeProxyTabPromise = null;
}
window.closeAllProxyTabs = closeAllProxyTabs;

// Clean up tabs on dashboard unload so no orphan tabs are left behind
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    closeAllProxyTabs();
  });
}

// Fetch helper using the content script proxy to bypass Cloudflare
async function fetchThroughTab(url, options = {}) {
  // If requesting api.discogs.com in an extension context with a valid token, direct fetch works immediately and natively!
  if (url.includes('api.discogs.com')) {
    const authHeader = (options.headers && options.headers['Authorization']) || 
      (typeof getDiscogsAuthHeader === 'function' ? getDiscogsAuthHeader() : null);
    if (authHeader || DiscogsOAuth.isConnected()) {
      try {
        const res = await fetchDirect(url, options);
        if (res && res.length > 0) return res;
      } catch (directErr) {
        console.warn(`[ProxyFetch] Direct fetch for API failed, attempting proxy tab...`, directErr.message);
      }
    }
  }

  // In web mode (no extension context) fall straight through to a direct fetch.
  // api.discogs.com supports CORS so this works fine for API endpoints.
  if (!IS_EXTENSION) {
    console.log(`[ProxyFetch] No extension context — using fetchDirect for: ${redactUrl(url)}`);
    return fetchDirect(url, options);
  }

  return retryOnRateLimit(async () => {
    console.log(`[ProxyFetch] Solicitando URL a través de pestaña proxy: ${redactUrl(url)}`);
    
    let activeProxyTab;
    try {
      activeProxyTab = await getOrCreateProxyTab();
    } catch (e) {
      console.warn('[ProxyFetch] No se pudo obtener pestaña proxy, usando fallback directo:', e.message);
      return fetchDirect(url, options);
    }

    if (!activeProxyTab || !activeProxyTab.id) {
      return fetchDirect(url, options);
    }

    // Send request message to the proxy tab with a timeout
    return new Promise((resolve, reject) => {
      let timeoutId = setTimeout(() => {
        timeoutId = null;
        console.warn(`[ProxyFetch] TIMEOUT (10s) en pestaña proxy para ${redactUrl(url)}. Intentando conexión directa...`);
        doDirectFallback();
      }, 10000);

      const doDirectFallback = () => {
        if (timeoutId) clearTimeout(timeoutId);
        fetchDirect(url)
          .then(resolve)
          .catch(err => {
            console.error(`[ProxyFetch] Falló fallback directo tras error de canal:`, err.message);
            reject(err);
          });
      };

      const sendMessageToTab = (tabId, isRetry = false) => {
        console.log(`[ProxyFetch] Enviando mensaje fetchUrl a pestaña ${tabId} para URL: ${redactUrl(url)}`);
        chrome.tabs.sendMessage(tabId, { action: "fetchUrl", url, headers: options.headers }, (response) => {
          if (chrome.runtime.lastError) {
            console.warn(`[ProxyFetch] Error de comunicación con pestaña ${tabId}:`, chrome.runtime.lastError.message);
            // If content script was not injected yet in an existing tab, attempt dynamic injection once
            if (!isRetry && typeof chrome !== 'undefined' && chrome.scripting && chrome.scripting.executeScript) {
              console.log(`[ProxyFetch] Inyectando content.js dinámicamente en pestaña ${tabId}...`);
              chrome.scripting.executeScript({
                target: { tabId: tabId },
                files: ['content.js']
              }, () => {
                if (chrome.runtime.lastError) {
                  console.warn(`[ProxyFetch] Falló inyección dinámica (${chrome.runtime.lastError.message}). Fallback directo...`);
                  doDirectFallback();
                } else {
                  console.log(`[ProxyFetch] Inyección exitosa. Reintentando mensaje en 250ms...`);
                  setTimeout(() => sendMessageToTab(tabId, true), 250);
                }
              });
            } else {
              doDirectFallback();
            }
          } else if (response && response.success) {
            if (timeoutId) clearTimeout(timeoutId);
            console.log(`[ProxyFetch] Respuesta exitosa recibida de pestaña proxy para URL: ${redactUrl(url)} (${response.html ? response.html.length : 0} bytes)`);
            resolve(response.html);
          } else {
            if (timeoutId) clearTimeout(timeoutId);
            const errMsg = response ? response.error : "Unknown same-origin fetch error";
            console.error(`[ProxyFetch] La pestaña proxy retornó error para ${redactUrl(url)}:`, errMsg);
            const err = new Error(errMsg);
            if (response) {
              err.status = response.status;
              err.isRateLimited = Boolean(response.isRateLimited || response.status === 429);
              err.isSessionExpired = Boolean(response.isSessionExpired || response.status === 401 || response.status === 403);
            }
            reject(err);
          }
        });
      };

      sendMessageToTab(activeProxyTab.id);
    });
  });
}


async function copyTextToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      console.warn('Clipboard API failed, trying fallback:', e);
    }
  }
  
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand('copy');
    document.body.removeChild(textarea);
    return true;
  } catch (e) {
    if (textarea.parentNode) document.body.removeChild(textarea);
    return false;
  }
}

function downloadFile(content, fileName, mimeType = 'text/csv;charset=utf-8;') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    if (a.parentNode) document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 100);
}
