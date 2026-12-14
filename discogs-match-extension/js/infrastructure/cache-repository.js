/**
 * Discogs Matcher • Cache & Storage Repository
 * Encapsulates localStorage and sessionStorage access with TTL and versioning
 */

class CacheRepository {
  constructor() {
    this.ASP_CACHE_PREFIX = 'discogs_asp_banner_v12_';
    this.ASP_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
    this.LISTINGS_CACHE_PREFIX = 'discogs_cache_listings_';
    this.WANTS_CACHE_PREFIX = 'discogs_wants_cache_';
    this.PRIORITY_IDS_PREFIX = 'discogs_priority_ids_';
    this.SESSION_KEY = 'vinyl_scan_session';
    this.DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
  }

  // --- ASP Shipping Policies Cache (formato v12: clave en minúsculas, 24 h) ---
  _aspKey(sellerName, buyerCountry) {
    return `${this.ASP_CACHE_PREFIX}${String(sellerName).trim().toLowerCase()}_${String(buyerCountry || 'Uruguay').toLowerCase()}`;
  }

  /** Umbral guardado; null = verificado que no hay banner; undefined = sin dato o vencido. */
  getCachedAspBanner(sellerName, buyerCountry) {
    if (!sellerName) return undefined;
    try {
      const raw = localStorage.getItem(this._aspKey(sellerName, buyerCountry));
      if (!raw) return undefined;
      const data = JSON.parse(raw);
      if (data && (Date.now() - data.timestamp < this.ASP_CACHE_TTL_MS)) {
        if (data.threshold) return data.threshold;
        if (data.hasBanner === false) return null;
      }
    } catch (e) {}
    return undefined;
  }

  setCachedAspBanner(sellerName, buyerCountry, threshold) {
    if (!sellerName) return;
    try {
      localStorage.setItem(this._aspKey(sellerName, buyerCountry), JSON.stringify({
        timestamp: Date.now(),
        hasBanner: Boolean(threshold),
        threshold: threshold || null
      }));
    } catch (e) {}
  }

  getListings(releaseId, maxAgeHours = 12) {
    try {
      const key = `${this.LISTINGS_CACHE_PREFIX}${releaseId}`;
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const cached = JSON.parse(raw);
      if (!cached || !cached.timestamp || !cached.listings) return null;
      const ageHours = (Date.now() - cached.timestamp) / (1000 * 60 * 60);
      if (ageHours > maxAgeHours) {
        localStorage.removeItem(key);
        return null;
      }
      return { listings: cached.listings, ageHours };
    } catch (e) {
      return null;
    }
  }

  setListings(releaseId, listings) {
    try {
      const key = `${this.LISTINGS_CACHE_PREFIX}${releaseId}`;
      localStorage.setItem(key, JSON.stringify({
        timestamp: Date.now(),
        listings
      }));
    } catch (e) {}
  }

  getReleaseListings(releaseId, buyerCountry = 'Uruguay', maxAgeHours = 12) {
    try {
      const countryKey = encodeURIComponent(String(buyerCountry || '').trim().toLowerCase());
      const keyWithCountry = `${this.LISTINGS_CACHE_PREFIX}${releaseId}_${countryKey}`;
      const raw = localStorage.getItem(keyWithCountry) || localStorage.getItem(`${this.LISTINGS_CACHE_PREFIX}${releaseId}`);
      if (!raw) return null;
      const cached = JSON.parse(raw);
      if (!cached || !cached.timestamp || !cached.data) return null;
      const ageHours = (Date.now() - cached.timestamp) / (1000 * 60 * 60);
      if (ageHours > maxAgeHours) {
        localStorage.removeItem(keyWithCountry);
        return null;
      }
      return { ...cached.data, ageHours };
    } catch (e) {
      return null;
    }
  }

  setReleaseListings(releaseId, buyerCountry = 'Uruguay', data = {}) {
    try {
      const countryKey = encodeURIComponent(String(buyerCountry || '').trim().toLowerCase());
      const keyWithCountry = `${this.LISTINGS_CACHE_PREFIX}${releaseId}_${countryKey}`;
      localStorage.setItem(keyWithCountry, JSON.stringify({
        timestamp: Date.now(),
        data
      }));
      // Backward-compatible mirror for legacy getListings callers
      if (Array.isArray(data.listings)) {
        this.setListings(releaseId, data.listings);
      }
    } catch (e) {}
  }

  // --- Wantlist Cache ---
  cacheWants(username, wants) {
    return this.setWantlist(username, wants);
  }

  getWantlist(username) {
    try {
      const key = `${this.WANTS_CACHE_PREFIX}${encodeURIComponent(username)}`;
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const cached = JSON.parse(raw);
      if (!cached || !Array.isArray(cached.wants)) return null;
      return cached.wants;
    } catch (e) {
      return null;
    }
  }

  setWantlist(username, wants) {
    try {
      const key = `${this.WANTS_CACHE_PREFIX}${encodeURIComponent(username)}`;
      localStorage.setItem(key, JSON.stringify({
        timestamp: Date.now(),
        wants
      }));
    } catch (e) {}
  }

  // --- Favoritos (★) ---
  // Discogs no conoce los favoritos: se guardan aparte para sobrevivir a cada recarga de la wantlist.
  _priorityKey(username) {
    return `${this.PRIORITY_IDS_PREFIX}${String(username || 'user').trim().toLowerCase()}`;
  }

  /** IDs (string) de favoritos guardados, o null si nunca se guardaron para este usuario. */
  getPriorityIds(username) {
    try {
      const raw = localStorage.getItem(this._priorityKey(username));
      if (raw === null) return null;
      const ids = JSON.parse(raw);
      return Array.isArray(ids) ? ids.map(String) : null;
    } catch (e) {
      return null;
    }
  }

  savePriorityIds(username, ids) {
    try {
      const unique = [...new Set((ids || []).map(String))];
      localStorage.setItem(this._priorityKey(username), JSON.stringify(unique));
    } catch (e) {
      console.warn('[CacheRepository] No se pudieron guardar los favoritos:', e);
    }
  }

  /** Guarda los favoritos actuales de una lista de wants. */
  savePriorityFromWants(username, wants) {
    this.savePriorityIds(username, (wants || []).filter(w => w && w.isPriority).map(w => w.id));
  }

  /**
   * Reaplica los favoritos guardados sobre `wants` (muta isPriority).
   * Si todavía no hay nada guardado (datos previos a esta función), toma como punto de partida
   * los favoritos que ya traiga la lista, sin tocarla.
   */
  restorePriorityFlags(username, wants) {
    if (!Array.isArray(wants)) return wants;
    const ids = this.getPriorityIds(username);
    if (ids === null) {
      if (wants.some(w => w && w.isPriority)) this.savePriorityFromWants(username, wants);
      return wants;
    }
    const set = new Set(ids);
    wants.forEach(w => { if (w) w.isPriority = set.has(String(w.id)); });
    return wants;
  }

  // --- Scan Session Persistence ---
  getScanSession() {
    try {
      const raw = localStorage.getItem(this.SESSION_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }

  saveScanSession(sessionData) {
    try {
      localStorage.setItem(this.SESSION_KEY, JSON.stringify(sessionData));
    } catch (e) {}
  }

  clearScanSession() {
    try {
      localStorage.removeItem(this.SESSION_KEY);
    } catch (e) {}
  }

  // --- Completed Scan Results Persistence ---
  getCompletedScan(username) {
    return new Promise((resolve) => {
      const uKey = (username || 'default').toLowerCase();
      const storageKey = `discogs_completed_scan_${encodeURIComponent(uKey)}`;
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get([storageKey, 'discogs_completed_scan_last'], (res) => {
          const data = res ? (res[storageKey] || res['discogs_completed_scan_last']) : null;
          resolve(data || null);
        });
      } else {
        try {
          const raw = localStorage.getItem(storageKey) || localStorage.getItem('discogs_completed_scan_last');
          resolve(raw ? JSON.parse(raw) : null);
        } catch (e) {
          resolve(null);
        }
      }
    });
  }

  saveCompletedScan(username, scanPayload) {
    return new Promise((resolve) => {
      const uKey = (username || 'default').toLowerCase();
      const storageKey = `discogs_completed_scan_${encodeURIComponent(uKey)}`;
      const payload = {
        timestamp: Date.now(),
        username: uKey,
        ...scanPayload
      };
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({
          [storageKey]: payload,
          'discogs_completed_scan_last': payload
        }, () => resolve(true));
      } else {
        try {
          localStorage.setItem(storageKey, JSON.stringify(payload));
          localStorage.setItem('discogs_completed_scan_last', JSON.stringify(payload));
        } catch (e) {}
        resolve(true);
      }
    });
  }

  clearCompletedScan(username) {
    return new Promise((resolve) => {
      const uKey = (username || 'default').toLowerCase();
      const storageKey = `discogs_completed_scan_${encodeURIComponent(uKey)}`;
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.remove([storageKey, 'discogs_completed_scan_last'], () => resolve(true));
      } else {
        try {
          localStorage.removeItem(storageKey);
          localStorage.removeItem('discogs_completed_scan_last');
        } catch (e) {}
        resolve(true);
      }
    });
  }

  // --- Global Cache Flush ---
  clearAllCaches() {
    try {
      const keysToRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith(this.ASP_CACHE_PREFIX) || k.startsWith(this.LISTINGS_CACHE_PREFIX) || k.startsWith(this.WANTS_CACHE_PREFIX) || k === this.SESSION_KEY)) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach(k => localStorage.removeItem(k));
      return keysToRemove.length;
    } catch (e) {
      return 0;
    }
  }
}

const cacheRepository = new CacheRepository();

if (typeof window !== 'undefined') {
  window.CacheRepository = CacheRepository;
  window.cacheRepository = cacheRepository;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CacheRepository, cacheRepository };
}
