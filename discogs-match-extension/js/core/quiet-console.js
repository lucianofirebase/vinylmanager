/**
 * Vinyl Stock Manager • Consola en silencio (js/core/quiet-console.js)
 * Se carga primero: los mensajes de diagnóstico (log/info/debug/warn/error) no se muestran en la consola del
 * navegador, para no exponer cómo trabaja la app. Para verlos al investigar un problema, en la consola:
 *   localStorage.setItem('vsm_debug', '1')   y recargar   (localStorage.removeItem('vsm_debug') los vuelve a ocultar)
 * Las excepciones no capturadas las sigue mostrando el navegador.
 */
(function (global) {
  let debug = false;
  try { debug = global.localStorage && global.localStorage.getItem('vsm_debug') === '1'; } catch (e) {}
  if (debug || !global.console) return;
  const noop = () => {};
  ['log', 'info', 'debug', 'warn', 'error'].forEach((k) => { global.console[k] = noop; });
})(typeof window !== 'undefined' ? window : globalThis);
