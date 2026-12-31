/**
 * Discogs Matcher • Cache & Storage Repository
 * Encapsulates localStorage and sessionStorage access with TTL and versioning
 */

class CacheRepository {
  constructor() {
    this.ASP_CACHE_PREFIX = 'discogs_asp_banner_v12_';
    this.ASP_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
    this.PRIORITY_IDS_PREFIX = 'discogs_priority_ids_';
    this.DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
    // Versión de lo leído en Discogs (análisis, copias de cada disco, fotos). Subirla descarta lo que guardó la anterior.
    // 7: lo que Discogs no dice queda "sin dato"; antes se guardaba un valor inventado (VG+, 100 %, envío 0).
    // 8: cada copia trae la mediana de ventas de su disco (filtro "Gangas"); con lo anterior, no aparecería ninguna.
    this.SCAN_DATA_VERSION = 8;
    // Los términos de la API de Discogs piden no mostrar datos con más de 6 horas de atraso.
    this.SCAN_MAX_AGE_MS = 6 * 60 * 60 * 1000;
  }

  // --- Lo que guardó una versión anterior de la app ---
  isCurrentScanData(data) {
    return Boolean(data) && data.version === this.SCAN_DATA_VERSION;
  }

  /** Cuándo se leyó el dato más viejo de un análisis guardado (los de antes de contarlo traen solo cuándo se guardaron). */
  scanReadAt(data) {
    return data.readAt || data.timestamp || 0;
  }

  /** ¿Lo leído en esa fecha todavía vale? Sin fecha, no. */
  isFreshReading(readAt) {
    return Date.now() - (readAt || 0) < this.SCAN_MAX_AGE_MS;
  }

  /** Un análisis guardado, terminado o cortado, que todavía se puede volver a mostrar. */
  isFreshScanData(data) {
    return this.isCurrentScanData(data) && this.isFreshReading(this.scanReadAt(data));
  }

  // --- Cuándo se leyó en Discogs la lista de deseos guardada (null: no se sabe) ---
  _wantsReadAtKey(username) {
    return `discogs_wants_read_at_${String(username || 'user').toLowerCase()}`;
  }

  getWantsReadAt(username) {
    return Number(localStorage.getItem(this._wantsReadAtKey(username))) || null;
  }

  saveWantsReadAt(username, readAt) {
    localStorage.setItem(this._wantsReadAtKey(username), String(readAt || 0));
  }

  /**
   * La primera vez que se abre una versión nueva: borra lo leído por la anterior, de todas las cuentas. Favoritos, ajustes,
   * listas y conexión quedan. Las lecturas ya ignoran lo viejo, así que no hace falta esperarla.
   * @returns {Promise<boolean>} true si había un análisis (terminado o a medias) que ya no sirve.
   */
  async discardOldScanData() {
    const doneKey = 'scan_data_version';
    const isScan = (k) => k === 'scan_session' || k.startsWith('discogs_completed_scan_');
    const isOld = (k, read) => (isScan(k) || /^release_\d+_/.test(k) || k.startsWith('discogs_scan_snapshots_')) && !this.isCurrentScanData(read());
    try {
      if (localStorage.getItem(doneKey) === String(this.SCAN_DATA_VERSION)) return false;
      const parse = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
      const keys = Object.keys(localStorage);
      let old = keys.filter(k => isOld(k, () => parse(k)));
      old.concat(keys.filter(k => k.startsWith('shippingPolicy:') || k.startsWith('discogs_asp_banner_'))).forEach(k => localStorage.removeItem(k));
      keys.filter(k => k.startsWith('discogs_wants_cache_')).forEach(k => {
        const wants = parse(k);
        if (Array.isArray(wants)) localStorage.setItem(k, JSON.stringify(wants.map(ScanPlan.withoutScanResult)));
      });
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        const saved = await new Promise(resolve => chrome.storage.local.get(null, r => resolve(r || {})));
        const stale = Object.keys(saved).filter(k => isOld(k, () => saved[k]));
        if (stale.length) await new Promise(resolve => chrome.storage.local.remove(stale, resolve));
        old = old.concat(stale);
      }
      localStorage.setItem(doneKey, String(this.SCAN_DATA_VERSION));
      return old.some(isScan);
    } catch (e) {
      console.warn('[CacheRepository] No se pudo borrar lo guardado por la versión anterior:', e);
      return false;
    }
  }

  // --- ASP Shipping Policies Cache (formato v12: clave en minúsculas, 24 h) ---
  _aspKey(sellerName, buyerCountry) {
    return `${this.ASP_CACHE_PREFIX}${String(sellerName).trim().toLowerCase()}_${String(buyerCountry || '').toLowerCase()}`;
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

  // --- Completed Scan Results Persistence ---
  /** El de la cuenta (o el último, si la cuenta no tiene). null si no hay o si lo guardó una versión anterior. */
  getCompletedScan(username) {
    const current = (data) => (this.isCurrentScanData(data) ? data : null);
    return new Promise((resolve) => {
      const uKey = (username || 'default').toLowerCase();
      const storageKey = `discogs_completed_scan_${encodeURIComponent(uKey)}`;
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get([storageKey, 'discogs_completed_scan_last'], (res) => {
          const data = res ? (res[storageKey] || res['discogs_completed_scan_last']) : null;
          resolve(current(data));
        });
      } else {
        try {
          const raw = localStorage.getItem(storageKey) || localStorage.getItem('discogs_completed_scan_last');
          resolve(raw ? current(JSON.parse(raw)) : null);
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
        ...scanPayload,
        version: this.SCAN_DATA_VERSION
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

  // --- Fotos compactas de los dos últimos escaneos completos (js/domain/scan-changes.js): { prev, last } ---
  _snapshotsKey(username) {
    return `discogs_scan_snapshots_${encodeURIComponent((username || 'default').toLowerCase())}`;
  }

  getScanSnapshots(username) {
    const key = this._snapshotsKey(username);
    const current = (data) => (this.isCurrentScanData(data) ? data : null); // con una lectura vieja compararía la corrección, no el mercado
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      return new Promise(resolve => chrome.storage.local.get([key], res => resolve(current(res && res[key]))));
    }
    try { return Promise.resolve(current(JSON.parse(localStorage.getItem(key)))); } catch (e) { return Promise.resolve(null); }
  }

  saveScanSnapshots(username, photos) {
    const key = this._snapshotsKey(username);
    const snapshots = { ...photos, version: this.SCAN_DATA_VERSION };
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      return new Promise(resolve => chrome.storage.local.set({ [key]: snapshots }, () => resolve(true)));
    }
    try { localStorage.setItem(key, JSON.stringify(snapshots)); } catch (e) {}
    return Promise.resolve(true);
  }

  clearCompletedScan(username) {
    return new Promise((resolve) => {
      const uKey = (username || 'default').toLowerCase();
      const storageKey = `discogs_completed_scan_${encodeURIComponent(uKey)}`;
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.remove([storageKey, 'discogs_completed_scan_last', this._snapshotsKey(username)], () => resolve(true));
      } else {
        try {
          localStorage.removeItem(storageKey);
          localStorage.removeItem('discogs_completed_scan_last');
          localStorage.removeItem(this._snapshotsKey(username));
        } catch (e) {}
        resolve(true);
      }
    });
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
