/**
 * Vinyl Stock Manager • País de la cuenta de Discogs (js/infrastructure/discogs-account-country.js)
 * Discogs decide qué copias te puede enviar un vendedor con el país de envío de tu cuenta (marca "No disponible
 * en <país>" en cada oferta), sin importar el país elegido en la app. Por eso el análisis usa ese país.
 * Las páginas de venta de un disco lo traen en su configuración ("buyer_shipping_country"; las de ajustes o
 * la lista de deseos no, verificado en 2026-12); se lee de ahí
 * (DiscogsParser.accountShippingCountry) y se guarda en localStorage ('discogs_account_country').
 *
 * remembered()      → el país guardado, o ''.
 * remember(html)    → lee el país de una página de Discogs ya pedida y lo guarda; devuelve el país o ''.
 * detect({releaseId, fetchText}) → pide la página de venta de ese disco (25 copias) y lo lee.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'discogs_account_country';
  const probeUrl = (releaseId) => `https://www.discogs.com/sell/release/${encodeURIComponent(releaseId)}?limit=25`;

  function storage(opts) { return (opts && opts.storage) || global.localStorage; }

  function remembered(opts) {
    try { return storage(opts).getItem(STORAGE_KEY) || ''; } catch (e) { return ''; }
  }

  function remember(html, opts) {
    const parser = (opts && opts.parser) || global.DiscogsParser;
    const country = parser ? parser.accountShippingCountry(html) : null;
    if (!country) return '';
    try { storage(opts).setItem(STORAGE_KEY, country); } catch (e) { /* sin espacio: se vuelve a leer la próxima vez */ }
    return country;
  }

  async function detect(opts = {}) {
    const fetchText = opts.fetchText || global.fetchThroughTab;
    if (typeof fetchText !== 'function' || opts.releaseId == null) return remembered(opts);
    try {
      const html = await fetchText(probeUrl(opts.releaseId));
      return remember(html, opts) || remembered(opts);
    } catch (e) {
      return remembered(opts);
    }
  }

  const DiscogsAccountCountry = { STORAGE_KEY, probeUrl, remembered, remember, detect };
  global.DiscogsAccountCountry = DiscogsAccountCountry;
  if (typeof module !== 'undefined' && module.exports) module.exports = DiscogsAccountCountry;
})(typeof window !== 'undefined' ? window : globalThis);
