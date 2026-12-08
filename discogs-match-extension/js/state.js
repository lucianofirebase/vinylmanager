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
  isScanning: false,
  cancelRequested: false,
  proxyTabId: null,
  localSheetRows: [],
  localMatches: [],
  sellerSort: new Map()
};

// Detect whether running inside a Chrome extension context or as a plain web page.
const IS_EXTENSION = (typeof chrome !== 'undefined' && !!chrome.tabs && !!chrome.runtime?.id);

let dynamicDiscogsClientToken = null;

if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
  try {
    chrome.storage.local.get(['discogs_client_token', 'discogs_token'], (res) => {
      if (res && res.discogs_client_token) {
        dynamicDiscogsClientToken = res.discogs_client_token;
      } else if (res && res.discogs_token) {
        dynamicDiscogsClientToken = res.discogs_token;
      }
    });
  } catch (e) {}
}

const DEFAULT_DISCOGS_TOKEN = '';

function getDiscogsAuthHeader() {
  try {
    const custom = localStorage.getItem('discogs_token') ||
                  localStorage.getItem('discogs_client_token') ||
                  dynamicDiscogsClientToken ||
                  DEFAULT_DISCOGS_TOKEN;
    if (custom && custom.trim()) {
      const val = custom.trim();
      return (val.startsWith('Client token=') || val.startsWith('Discogs token=') || val.startsWith('Bearer '))
        ? val
        : (val.startsWith('Wz') ? `Client token=${val}` : `Discogs token=${val}`);
    }
  } catch (e) {}
  return (DEFAULT_DISCOGS_TOKEN && DEFAULT_DISCOGS_TOKEN.trim())
    ? `Discogs token=${DEFAULT_DISCOGS_TOKEN.trim()}`
    : null;
}
window.getDiscogsAuthHeader = getDiscogsAuthHeader;

async function ensureDiscogsClientToken() {
  const existing = getDiscogsAuthHeader();
  if (existing) return existing;

  if (IS_EXTENSION && typeof chrome !== 'undefined' && chrome.tabs) {
    try {
      const tabs = await new Promise(resolve => {
        chrome.tabs.query({ url: "*://*.discogs.com/*" }, resolve);
      });

      if (tabs && tabs.length > 0) {
        const discogsTab = tabs[0];
        // 1. Try sending message to content script
        const response = await new Promise(resolve => {
          chrome.tabs.sendMessage(discogsTab.id, { action: "getClientToken" }, res => {
            if (chrome.runtime.lastError || !res) resolve(null);
            else resolve(res);
          });
        });

        if (response && response.token) {
          dynamicDiscogsClientToken = response.token;
          try {
            chrome.storage.local.set({ discogs_client_token: response.token });
            localStorage.setItem('discogs_client_token', response.token);
          } catch (e) {}
          return getDiscogsAuthHeader();
        }

        // 2. If content script is not yet injected or tab wasn't refreshed, extract directly via scripting API
        if (chrome.scripting && chrome.scripting.executeScript) {
          const injectionResults = await new Promise(resolve => {
            chrome.scripting.executeScript({
              target: { tabId: discogsTab.id },
              func: () => {
                try {
                  const scripts = document.scripts;
                  for (let i = 0; i < scripts.length; i++) {
                    const text = scripts[i].textContent || '';
                    if (text.includes('client_token') || text.includes('apiToken')) {
                      const match = text.match(/["'](?:client_token|apiToken)["']\s*[:=]\s*["']([^"']+)["']/i);
                      if (match && match[1]) return match[1];
                    }
                  }
                  const htmlMatch = document.documentElement.innerHTML.match(/["'](?:client_token|apiToken)["']\s*[:=]\s*["']([^"']+)["']/i);
                  if (htmlMatch && htmlMatch[1]) return htmlMatch[1];
                } catch (e) {}
                return null;
              }
            }, res => {
              if (chrome.runtime.lastError || !res) resolve(null);
              else resolve(res);
            });
          });

          if (injectionResults && injectionResults[0] && injectionResults[0].result) {
            const token = injectionResults[0].result;
            dynamicDiscogsClientToken = token;
            try {
              chrome.storage.local.set({ discogs_client_token: token });
              localStorage.setItem('discogs_client_token', token);
            } catch (e) {}
            return getDiscogsAuthHeader();
          }
        }
      }
    } catch (err) {
      console.warn('[DiscogsAuth] Error extracting client token from open tab:', err?.message || err);
    }
  }

  return getDiscogsAuthHeader();
}
window.ensureDiscogsClientToken = ensureDiscogsClientToken;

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

function isDomesticSeller(shipsFrom, buyerCountryName) {
  if (!shipsFrom || !buyerCountryName) return false;
  if (buyerCountryName === 'Other') return false;
  
  const fromClean = shipsFrom.toLowerCase().trim();
  const buyerClean = buyerCountryName.toLowerCase().trim();
  
  // Exact match or mutual substring
  if (fromClean === buyerClean || fromClean.includes(buyerClean) || buyerClean.includes(fromClean)) {
    return true;
  }
  
  const config = COUNTRY_CONFIG[buyerCountryName];
  if (config && Array.isArray(config.aliases)) {
    for (const alias of config.aliases) {
      if (alias.length === 2) {
        // ISO 2-letter codes: ensure word boundary to avoid false positives (e.g. 'ar' inside 'denmark')
        const regex = new RegExp(`(^|[^a-z])${alias}([^a-z]|$)`, 'i');
        if (regex.test(fromClean)) return true;
      } else {
        if (fromClean.includes(alias)) return true;
      }
    }
  }
  return false;
}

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

function formatPrice(val, currencyCode, overrideDisplayCurrency = null) {
  const numVal = typeof val === 'number' ? (isNaN(val) ? 0 : val) : (parseFloat(val) || 0);
  const displayCurrencySelect = document.getElementById('display-currency');
  const displayCurr = overrideDisplayCurrency || (displayCurrencySelect ? displayCurrencySelect.value : 'UYU');
  
  if (displayCurr === 'original' || !displayCurr) {
    const info = CURRENCY_MAP[currencyCode] || { symbol: '$', code: currencyCode || 'USD' };
    if (info.code === info.symbol) {
      return `${info.code} ${numVal.toFixed(2)}`;
    }
    return `${info.code} ${info.symbol}${numVal.toFixed(2)}`;
  }
  
  // Convert val from currencyCode to USD first
  const sourceRate = CURRENCY_MAP[currencyCode]?.rate || 1.0;
  const valInUSD = numVal * sourceRate;
  
  // Convert USD to displayCurr
  const targetInfo = CURRENCY_MAP[displayCurr] || { symbol: '$', code: displayCurr, rate: 1.0 };
  const valInTarget = valInUSD / (targetInfo.rate || 1.0);
  
  // Format target output
  const isNoCentsCurrency = ['UYU', 'ARS', 'CLP', 'COP', 'JPY'].includes(targetInfo.code);
  const formattedNum = isNoCentsCurrency
    ? Math.round(valInTarget).toLocaleString('es-UY')
    : valInTarget.toFixed(2);
    
  if (targetInfo.code === targetInfo.symbol) {
    return `${targetInfo.code} ${formattedNum}`;
  }
  return `${targetInfo.code} ${targetInfo.symbol}${formattedNum}`;
}

function escapeHTML(str) {
  if (!str) return '';
  return String(str).replace(/[&<>'"]/g, 
    tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)
  );
}

const getCountryFlag = (country) => window.currencyService.getCountryFlag(country);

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

function getConditionRank(cond) {
  const c = (cond || '').toUpperCase().trim();
  if (c === 'M' || (c.includes('MINT') && !c.includes('NEAR'))) return 6;
  if (c === 'NM' || c.includes('NEAR MINT') || c === 'M-' || c === 'NM-') return 5;
  if (c === 'VG+' || c === 'VGPLUS' || c.includes('VERY GOOD PLUS')) return 4;
  if (c === 'VG' || c.includes('VERY GOOD')) return 3;
  if (c === 'G+' || c === 'GPLUS' || c.includes('GOOD PLUS')) return 2;
  return 1;
}

function upgradeDiscogsImageUrl(url) {
  if (!url || typeof url !== 'string') return '';
  if (url.includes('i.discogs.com')) {
    return url;
  }
  let upgraded = url;
  upgraded = upgraded.replace(/height=\d+([,&])width=\d+/i, 'height=600$1width=600');
  upgraded = upgraded.replace(/[?&]w=\d+/gi, '?w=600');
  upgraded = upgraded.replace(/[?&]h=\d+/gi, '&h=600');
  upgraded = upgraded.replace(/\/150x150\//i, '/600x600/');
  upgraded = upgraded.replace(/\/40x40\//i, '/600x600/');
  upgraded = upgraded.replace(/\/90x90\//i, '/600x600/');
  upgraded = upgraded.replace(/\/R-(?:90|150)-\d+/i, (m) => m.replace(/-(?:90|150)-/, '-'));
  return upgraded;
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
window.isDomesticSeller = isDomesticSeller;
window.syncCacheState = syncCacheState;
window.formatPrice = formatPrice;
window.escapeHTML = escapeHTML;
window.getCountryFlag = getCountryFlag;
window.renderGoldmineTag = renderGoldmineTag;
window.getConditionRank = getConditionRank;
window.upgradeDiscogsImageUrl = upgradeDiscogsImageUrl;
window.normalizeText = normalizeText;
window.loadUserCollection = loadUserCollection;
window.saveUserCollection = saveUserCollection;
window.updateCollectionBadge = updateCollectionBadge;
window.isReleasePurchased = isReleasePurchased;
window.markAsPurchased = markAsPurchased;
window.unmarkPurchased = unmarkPurchased;
