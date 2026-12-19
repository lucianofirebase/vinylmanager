/**
 * Vinyl Stock Manager • Cotizaciones automáticas (js/infrastructure/exchange-rates.js)
 * Trae las cotizaciones del día de open.er-api.com (gratis, sin clave, CORS abierto; unidades por 1 USD, se
 * actualiza una vez por día) y las guarda en localStorage. Se piden como mucho una vez cada MAX_AGE_MS; si el
 * pedido falla se sigue con las guardadas y, si nunca hubo, con los valores fijos de currency-service.js.
 * Una cotización puesta a mano en Ajustes (custom_rate_<código>) manda sobre la automática hasta que se borra.
 *
 * apply(service)        pone las automáticas en el CurrencyService (y en CURRENCY_MAP) salvo las manuales
 * refresh(opts)         → { status: 'fresh'|'updated'|'error' }; avisa con el evento 'vsm:rates-updated'
 * info(code)            → { unitsPerUSD, at } de la automática, o null
 * isManual(code)        hay cotización a mano para esa moneda
 * clearManual(code)     borra la manual y vuelve a la automática (o al valor fijo)
 * migrateManual()       una sola vez: Ajustes guardaba el valor del campo como "manual" aunque no se tocara; las
 *                       manuales iguales al valor fijo de fábrica eran eso y se borran.
 */
(function(global) {
  'use strict';

  const API_URL = 'https://open.er-api.com/v6/latest/USD';
  const STORAGE_KEY = 'vsm_fx_rates';
  const MIGRATED_KEY = 'vsm_fx_manual_migrated';
  const MAX_AGE_MS = 12 * 3600 * 1000;

  const storageOf = (storage) => storage || (typeof global.localStorage !== 'undefined' ? global.localStorage : null);
  const serviceOf = (service) => service || global.currencyService || null;
  const manualKeys = (code) => ['custom_rate_' + code, 'rate_' + code].concat(code === 'UYU' ? ['custom_uyu_rate'] : []);

  function load(storage) {
    const st = storageOf(storage);
    if (!st) return null;
    try {
      const data = JSON.parse(st.getItem(STORAGE_KEY) || 'null');
      return data && data.rates && Number(data.at) > 0 ? data : null;
    } catch (e) { return null; }
  }

  function isManual(code, storage) {
    const st = storageOf(storage);
    if (!st) return false;
    return manualKeys(code).some(k => parseFloat(st.getItem(k)) > 0);
  }

  function info(code, storage) {
    const data = load(storage);
    const units = data && Number(data.rates[code]);
    return units > 0 ? { unitsPerUSD: units, at: data.at } : null;
  }

  // Valor fijo de fábrica: el del país que usa esa moneda, o el de CURRENCY_MAP.
  function factoryUnits(code, service) {
    const cfg = Object.values(service.countryConfig || {}).find(c => c.currency === code);
    if (cfg && cfg.defaultUnitsPerUSD > 0) return cfg.defaultUnitsPerUSD;
    return service.factoryRates && service.factoryRates[code] > 0 ? 1 / service.factoryRates[code] : null;
  }

  function apply(service, storage) {
    const svc = serviceOf(service);
    if (!svc) return 0;
    const data = load(storage);
    svc.autoRates = {};
    if (!data) return 0;
    let applied = 0;
    Object.keys(svc.currencyMap || {}).forEach(code => {
      const units = Number(data.rates[code]);
      if (code === 'USD' || !(units > 0)) return;
      svc.autoRates[code] = units;
      if (!isManual(code, storage)) { svc.currencyMap[code].rate = 1 / units; applied++; }
    });
    return applied;
  }

  function clearManual(code, service, storage) {
    const st = storageOf(storage);
    const svc = serviceOf(service);
    if (st) manualKeys(code).forEach(k => st.removeItem(k));
    if (!svc || !svc.currencyMap[code]) return;
    const auto = info(code, storage);
    const units = auto ? auto.unitsPerUSD : factoryUnits(code, svc);
    if (units > 0) svc.currencyMap[code].rate = 1 / units;
  }

  function migrateManual(service, storage) {
    const st = storageOf(storage);
    const svc = serviceOf(service);
    if (!st || !svc || st.getItem(MIGRATED_KEY)) return;
    Object.keys(svc.currencyMap || {}).forEach(code => {
      if (code === 'USD' || !isManual(code, st)) return;
      const stored = manualKeys(code).map(k => parseFloat(st.getItem(k))).find(v => v > 0);
      const factory = factoryUnits(code, svc);
      if (factory && Math.abs(stored - factory) / factory < 1e-6) clearManual(code, svc, st);
    });
    try { st.setItem(MIGRATED_KEY, '1'); } catch (e) {}
  }

  async function refresh(opts = {}) {
    const st = storageOf(opts.storage);
    const now = opts.now || Date.now();
    const current = load(st);
    if (!opts.force && current && now - current.at < MAX_AGE_MS) return { status: 'fresh' };
    const fetchJson = opts.fetchJson || (async (url) => {
      const res = await global.fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
    try {
      const json = await fetchJson(API_URL);
      const rates = json && json.result === 'success' && json.rates;
      if (!rates || !(Number(rates.EUR) > 0)) return { status: 'error' };
      const clean = {};
      Object.entries(rates).forEach(([code, v]) => { if (/^[A-Z]{3}$/.test(code) && Number(v) > 0) clean[code] = Number(v); });
      if (st) try { st.setItem(STORAGE_KEY, JSON.stringify({ at: now, rates: clean })); } catch (e) {}
      apply(opts.service, st);
      if (typeof global.dispatchEvent === 'function' && typeof global.CustomEvent === 'function') {
        global.dispatchEvent(new global.CustomEvent('vsm:rates-updated'));
      }
      return { status: 'updated' };
    } catch (e) {
      return { status: 'error' };
    }
  }

  const ExchangeRates = { API_URL, STORAGE_KEY, MAX_AGE_MS, apply, refresh, info, isManual, clearManual, migrateManual };
  global.ExchangeRates = ExchangeRates;
  if (typeof module !== 'undefined' && module.exports) module.exports = ExchangeRates;
})(typeof window !== 'undefined' ? window : globalThis);
