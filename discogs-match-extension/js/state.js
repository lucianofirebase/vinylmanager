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
  allListings: [],
  groupedSellers: [],
  visibleSellers: [], // tiendas que pasan los filtros actuales (las que muestra renderResults)
  isScanning: false,
  previousSnapshot: null, // foto del escaneo anterior: contra qué se compara "Qué cambió" (js/ui/scan-changes-ui.js)
  readingReport: null, // qué datos no se pudieron leer en el último análisis completo (js/domain/reading-report.js).
                       // Al releer discos o cambiar la lista se borra. No se guarda.
  wantsReadAt: null, // cuándo se leyó en Discogs la lista de deseos que se ve (null: no se sabe)
  wantsLoading: null, // usuario cuya lista de deseos se está descargando: hasta que termine vale la de antes
  resultsOnHold: false, // con el panel de escaneo a la vista no se dibujan resultados: serían parciales (renderResults)
  scanFinishedAt: null, // cuándo terminó el análisis que se ve
  scanReadAt: null, // cuándo se leyó su dato más viejo: desde ahí se cuentan las 6 horas (CacheRepository.SCAN_MAX_AGE_MS)
  scanUnfinished: false, // las ofertas en memoria son de un análisis en marcha o cortado: no se guardan como terminado
  cancelRequested: false,
  scanDiscarded: false, // se desconectó la cuenta en el medio: lo leído no se usa
  proxyTabId: null,
  localSheetRows: [],
  localMatches: [],
  localLastRun: null, // { rows, wants } del último cruce con planilla (para decir "ninguna coincidencia")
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
// de la página de Discogs, modo de pruebas, identificador de telemetría, lista de discos comprados) ya no se
// usa y se borra.
try {
  ['discogs_token', 'discogs_client_token', 'discogs_session_disconnected', 'telemetry_device_id']
    .forEach(k => localStorage.removeItem(k));
  Object.keys(localStorage).filter(k => k.startsWith('discogs_collection_cache_')).forEach(k => localStorage.removeItem(k));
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
  const settingsTurbo = document.getElementById('settings-cache-turbo');
  const settingsDirect = document.getElementById('settings-cache-live');
  if (useCacheCheckbox) useCacheCheckbox.checked = enabled;
  if (settingsTurbo && settingsDirect) {
    settingsTurbo.checked = enabled;
    settingsDirect.checked = !enabled;
  }
  localStorage.setItem('use_scan_cache', String(enabled));
}
window.syncCacheState = syncCacheState;

// Modo del próximo escaneo. Solo se guarda como preferencia si se pidió recordarlo: antes, elegir "en vivo" una vez
// dejaba en vivo todos los siguientes. Al terminar el escaneo vuelve el guardado.
function chooseScanMode(useCache, remember) {
  if (remember) {
    localStorage.setItem('remember_scan_cache_choice', 'true');
    syncCacheState(useCache);
  }
  state.scanUseCache = useCache;
}
function scanUsesCache() {
  return typeof state.scanUseCache === 'boolean' ? state.scanUseCache : localStorage.getItem('use_scan_cache') !== 'false';
}
document.addEventListener('vsm:scanning-change', e => { if (!e.detail.scanning) state.scanUseCache = null; });
Object.assign(window, { chooseScanMode, scanUsesCache });

function escapeHTML(str) {
  if (!str) return '';
  return String(str).replace(/[&<>'"]/g, 
    tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)
  );
}

// Enlace a una oferta en Discogs. La URL guardada se usa solo si es https de discogs.com; si no, se arma con el
// ID de la oferta o del disco (codificados). Va siempre escapado al meterlo en un href.
function discogsOfferUrl(listing) {
  const l = listing || {};
  if (typeof l.listingUrl === 'string' && /^https:\/\/([a-z0-9-]+\.)?discogs\.com\//i.test(l.listingUrl)) return l.listingUrl;
  if (l.listingId) return 'https://www.discogs.com/sell/item/' + encodeURIComponent(String(l.listingId));
  return 'https://www.discogs.com/release/' + encodeURIComponent(String(l.releaseId || ''));
}


// La sigla de un estado de Discogs ("Near Mint (NM or M-)" → "NM"); sin sigla, qué es ("Genérica", "Sin dato").
function goldminePlain(c) {
  return !c ? 'common.noData' : c.includes('GENERIC') ? 'grade.genericShort'
    : c.includes('NO COVER') ? 'grade.noCoverShort' : c.includes('NOT GRADED') ? 'grade.notGradedShort' : null;
}
function goldmineShort(cond) {
  const c = (cond || '').toUpperCase().trim(), plain = goldminePlain(c);
  return plain ? t(plain) : (/\(([^)\s]+)/.exec(c) || [])[1] || c;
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
  const plain = goldminePlain(c);
  if (plain) {
    bg = 'border-hairline-light bg-stone-100 text-muted-graphite';
    displayCond = t(plain);
  }
  // En la fila va la sigla; el nombre completo queda en la ayuda.
  const tooltipText = !c ? t(isSleeve ? 'grade.noDataSleeve' : 'grade.noDataMedia')
    : t(isSleeve ? 'grade.tipSleeve' : 'grade.tipMedia', { val: displayCond });
  return `<span class="border ${bg} px-2 py-0.5 text-[9px] font-mono uppercase shadow-2xs cursor-help" data-tooltip="${escapeHTML(tooltipText)}" data-tooltip-pos="top">${escapeHTML(goldmineShort(c))}</span>`;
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
