/**
 * Vinyl Stock Manager • State & Utility Module (js/state.js)
 * Global state, currency maps, country configs, formatting and text/goldmine utilities
 */

// Global App View State
var currentAppView = 'wizard-1';
window.currentAppView = currentAppView;

// State management
let state = {
  username: '',
  wants: [],
  collection: [],
  allListings: [],
  groupedSellers: [],
  visibleSellers: [], // tiendas que pasan los filtros actuales (las que muestra renderResults)
  isScanning: false,
  cancelRequested: false,
  proxyTabId: null,
  localSheetRows: [],
  localMatches: [],
  sellerSort: new Map()
};

// isScanning avisa cuando cambia (evento 'vsm:scanning-change' en document), así quien depende de
// que no haya un escaneo en curso (p. ej. la pre-escucha) no tiene que enterarse en cada lugar que escanea.
(function () {
  let scanning = false;
  Object.defineProperty(state, 'isScanning', {
    enumerable: true,
    configurable: true,
    get() { return scanning; },
    set(value) {
      const next = Boolean(value);
      if (next === scanning) return;
      scanning = next;
      if (typeof document !== 'undefined') {
        document.dispatchEvent(new CustomEvent('vsm:scanning-change', { detail: { scanning } }));
      }
    }
  });
})();

// Detect whether running inside a Chrome extension context or as a plain web page.
const IS_EXTENSION = (typeof chrome !== 'undefined' && !!chrome.tabs && !!chrome.runtime?.id);

// La cuenta de Discogs es la conectada con "Conectar con Discogs" (js/infrastructure/discogs-oauth.js):
// los pedidos a la API van firmados. Lo que guardaban versiones anteriores (token personal, token sacado
// de la página de Discogs, modo de pruebas, identificador de telemetría) ya no se usa y se borra.
try {
  ['discogs_token', 'discogs_client_token', 'discogs_session_disconnected', 'telemetry_device_id']
    .forEach(k => localStorage.removeItem(k));
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    chrome.storage.local.remove(['discogs_token', 'discogs_client_token']);
  }
} catch (e) {}

// Para registros: oculta valores de token/clave/firma en una URL.
function redactUrl(url) {
  return String(url).replace(/([?&#](?:token|key|secret|signature|code|session|oauth_[a-z_]+)=)[^&#\s]*/gi, '$1***');
}

// Reuse canonical currency & country maps from js/domain/currency-service.js
const CURRENCY_MAP = window.CURRENCY_MAP;
const COUNTRY_CONFIG = window.COUNTRY_CONFIG;

const getCurrencyForCountry = (countryName) => window.currencyService.getCurrencyForCountry(countryName);
const getCurrencyUnitsPerUSD = (code) => window.currencyService.getCurrencyUnitsPerUSD(code);
const setCustomCurrencyRate = (code, unitsPerUSD) => window.currencyService.setCustomCurrencyRate(code, unitsPerUSD);

// Load any stored custom rates on startup
Object.keys(CURRENCY_MAP).forEach(code => {
  if (code === 'USD') return;
  const saved = localStorage.getItem('custom_rate_' + code) || (code === 'UYU' ? localStorage.getItem('custom_uyu_rate') : null);
  if (saved) {
    const val = parseFloat(saved);
    if (!isNaN(val) && val > 0) CURRENCY_MAP[code].rate = 1 / val;
  }
});

function syncCacheState(enabled) {
  const useCacheCheckbox = document.getElementById('use-cache-checkbox');
  const managerUseCacheCheckbox = document.getElementById('manager-use-cache-checkbox');
  const bottomUseCacheCheckbox = document.getElementById('bottom-use-cache-checkbox');
  const settingsTurbo = document.getElementById('settings-cache-turbo');
  const settingsDirect = document.getElementById('settings-cache-live') || document.getElementById('settings-cache-direct');
  if (useCacheCheckbox) useCacheCheckbox.checked = enabled;
  if (managerUseCacheCheckbox) managerUseCacheCheckbox.checked = enabled;
  if (bottomUseCacheCheckbox) bottomUseCacheCheckbox.checked = enabled;
  if (settingsTurbo && settingsDirect) {
    settingsTurbo.checked = enabled;
    settingsDirect.checked = !enabled;
  }
  localStorage.setItem('use_scan_cache', String(enabled));
}
window.syncCacheState = syncCacheState;

function escapeHTML(str) {
  if (!str) return '';
  return String(str).replace(/[&<>'"]/g, 
    tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)
  );
}


function renderGoldmineTag(cond, isSleeve) {
  const c = (cond || '').toUpperCase().trim();
  let bg = 'border-prada-ochre/50 bg-prada-ochre-bg text-amber-950';
  if (c.includes('M') && !c.includes('NM') && !c.includes('VG')) {
    bg = 'border-prada-emerald bg-prada-emerald-bg text-emerald-900 font-bold';
  } else if (c.includes('NM')) {
    bg = 'border-prada-blue/40 bg-blue-50 text-prada-blue font-bold';
  } else if (c.includes('VG+') || c.includes('VG')) {
    bg = 'border-prada-ochre/50 bg-prada-ochre-bg text-amber-950 font-bold';
  }
  let displayCond = c;
  if (c.includes('GENERIC')) {
    bg = 'border-hairline-light bg-stone-100 text-muted-graphite';
    displayCond = 'GENÉRICA';
  }
  const typeLabel = isSleeve ? 'Funda / Portada' : 'Disco / Vinilo';
  const val = displayCond || (isSleeve ? 'GENÉRICA' : 'VG+');
  const tooltipText = `Estado Goldmine del ${typeLabel}: ${val}`;
  return `<span class="border ${bg} px-2 py-0.5 text-[9px] font-mono uppercase shadow-2xs cursor-help" data-tooltip="${escapeHTML(tooltipText)}" data-tooltip-pos="top">${escapeHTML(val)}</span>`;
}

function normalizeText(str) {
  if (!str) return '';
  return String(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)/g, '')
    .replace(/\[.*?\]/g, '')
    .replace(/[^a-z0-9\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// ==========================================
// User Purchased Collection Helpers
// ==========================================

function getCollectionStorageKey(username) {
  const userKey = (username || state.username || 'user').toLowerCase().trim();
  return `discogs_collection_cache_${userKey}`;
}

function loadUserCollection(username) {
  try {
    const key = getCollectionStorageKey(username);
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        state.collection = parsed;
        updateCollectionBadge();
        return parsed;
      }
    }
  } catch (err) {
    console.warn('[Collection] Error loading collection from localStorage:', err);
  }
  state.collection = [];
  updateCollectionBadge();
  return [];
}

function saveUserCollection(collectionToSave, username) {
  try {
    const items = collectionToSave || state.collection || [];
    const key = getCollectionStorageKey(username);
    localStorage.setItem(key, JSON.stringify(items));
    state.collection = items;
    updateCollectionBadge();
  } catch (err) {
    console.warn('[Collection] Error saving collection to localStorage:', err);
  }
}

function updateCollectionBadge() {
  try {
    const badge = document.getElementById('badge-collection-count');
    if (badge) {
      const count = (state.collection || []).length;
      badge.textContent = count;
      badge.style.display = count > 0 ? 'inline-block' : 'none';
    }
  } catch (e) {}
}

function isReleasePurchased(releaseId, title, artist) {
  if (!state.collection || state.collection.length === 0) return false;
  if (releaseId) {
    const numericId = String(releaseId).replace(/[^\d]/g, '');
    const foundById = state.collection.some(item => String(item.id || item.release_id || '').replace(/[^\d]/g, '') === numericId);
    if (foundById) return true;
  }
  if (title && artist) {
    const normT = normalizeText(title);
    const normA = normalizeText(artist);
    return state.collection.some(item => {
      return normalizeText(item.title) === normT && (
        normalizeText(item.artist).includes(normA) || normA.includes(normalizeText(item.artist))
      );
    });
  }
  return false;
}

function markAsPurchased(item) {
  if (!item) return false;
  if (!state.collection) state.collection = [];
  
  const existingIdx = state.collection.findIndex(p => {
    if (item.id && p.id && String(item.id) === String(p.id)) return true;
    if (item.release_id && p.id && String(item.release_id) === String(p.id)) return true;
    return normalizeText(item.title) === normalizeText(p.title) && normalizeText(item.artist) === normalizeText(p.artist);
  });

  if (existingIdx >= 0) {
    return false; // Already purchased
  }

  const purchasedRecord = {
    id: item.id || item.release_id || Date.now(),
    instance_id: item.instance_id || null,
    title: (item.title || 'Sin Título').trim(),
    artist: (item.artist || 'Artista Desconocido').trim(),
    year: item.year || '',
    image: item.image || item.cover_image || item.thumb || '',
    format: item.format || (item.formats && item.formats[0]?.name) || 'Vinyl',
    label: item.label || (item.labels && item.labels[0]?.name) || '',
    dateAdded: new Date().toISOString(),
    rating: item.rating || 0,
    pricePaid: item.pricePaid || null,
    notes: item.notes || ''
  };

  state.collection.unshift(purchasedRecord);
  saveUserCollection();
  return true;
}

function unmarkPurchased(idOrTitle) {
  if (!state.collection) return false;
  const initialLen = state.collection.length;
  state.collection = state.collection.filter(item => {
    if (String(item.id) === String(idOrTitle)) return false;
    if (normalizeText(item.title) === normalizeText(idOrTitle)) return false;
    return true;
  });
  if (state.collection.length !== initialLen) {
    saveUserCollection();
    return true;
  }
  return false;
}

// Expose on global window for clean cross-module access
window.state = state;
window.IS_EXTENSION = IS_EXTENSION;
window.CURRENCY_MAP = CURRENCY_MAP;
window.COUNTRY_CONFIG = COUNTRY_CONFIG;
window.getCurrencyForCountry = getCurrencyForCountry;
window.getCurrencyUnitsPerUSD = getCurrencyUnitsPerUSD;
window.setCustomCurrencyRate = setCustomCurrencyRate;
window.syncCacheState = syncCacheState;
window.escapeHTML = escapeHTML;
window.renderGoldmineTag = renderGoldmineTag;
window.normalizeText = normalizeText;
window.loadUserCollection = loadUserCollection;
window.saveUserCollection = saveUserCollection;
window.updateCollectionBadge = updateCollectionBadge;
window.isReleasePurchased = isReleasePurchased;
window.markAsPurchased = markAsPurchased;
window.unmarkPurchased = unmarkPurchased;
