/**
 * Arnés compartido: abre discogs-match-extension/dashboard.html en Chrome headless
 * (el Chrome/Edge instalado, vía playwright-core: no descarga navegadores).
 *
 * - Sirve los archivos desde disco bajo un origen falso (http://vsm.test/).
 * - Bloquea TODA petición externa (Discogs, Google Fonts...): sin red real.
 * - Simula el objeto `chrome` de una extensión MV3 (storage.local en memoria, tabs, runtime).
 * - Junta errores de página (excepciones no capturadas) y console.error.
 */
const path = require('node:path');
const fs = require('node:fs');

const EXT_DIR = path.resolve(__dirname, '../../discogs-match-extension');
const ORIGIN = 'http://vsm.test';

const MIME = {
  '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2'
};

function loadPlaywright() {
  try {
    return require('playwright-core');
  } catch {
    throw new Error('Falta playwright-core. Ejecutá `npm install` en la raíz del repo.');
  }
}

async function launchBrowser() {
  const { chromium } = loadPlaywright();
  const channels = process.env.SMOKE_CHANNEL ? [process.env.SMOKE_CHANNEL] : ['chrome', 'msedge'];
  let lastErr;
  for (const channel of channels) {
    try {
      return await chromium.launch({ channel, headless: true });
    } catch (e) { lastErr = e; }
  }
  throw new Error(`No se pudo abrir Chrome ni Edge instalados: ${lastErr && lastErr.message}`);
}

/** Simulación mínima de las APIs de extensión que usa el dashboard. */
function fakeChromeInitScript() {
  const mem = {};
  const pick = (keys) => {
    if (keys == null) return { ...mem };
    if (typeof keys === 'string') return keys in mem ? { [keys]: mem[keys] } : {};
    if (Array.isArray(keys)) return Object.fromEntries(keys.filter(k => k in mem).map(k => [k, mem[k]]));
    return Object.fromEntries(Object.entries(keys).map(([k, d]) => [k, k in mem ? mem[k] : d]));
  };
  const cbOrPromise = (value, cb) => { if (typeof cb === 'function') { setTimeout(() => cb(value), 0); return undefined; } return Promise.resolve(value); };
  const noopEvent = { addListener() {}, removeListener() {}, hasListener() { return false; } };
  window.chrome = {
    runtime: { id: 'smoke-test', lastError: undefined, getURL: (p) => '/' + p, sendMessage: (_m, cb) => cbOrPromise(undefined, cb), onMessage: noopEvent },
    storage: {
      local: {
        get: (keys, cb) => cbOrPromise(pick(keys), cb),
        set: (obj, cb) => { Object.assign(mem, obj); return cbOrPromise(undefined, cb); },
        remove: (keys, cb) => { [].concat(keys).forEach(k => delete mem[k]); return cbOrPromise(undefined, cb); },
        clear: (cb) => { Object.keys(mem).forEach(k => delete mem[k]); return cbOrPromise(undefined, cb); }
      },
      onChanged: noopEvent
    },
    tabs: {
      query: (_q, cb) => cbOrPromise([], cb), create: (_o, cb) => cbOrPromise({ id: 1 }, cb),
      get: (_id, cb) => cbOrPromise({ id: 1, status: 'complete' }, cb), remove: (_id, cb) => cbOrPromise(undefined, cb),
      sendMessage: (_id, _m, cb) => cbOrPromise(undefined, cb), onUpdated: noopEvent
    },
    cookies: { getAll: (_q, cb) => cbOrPromise([], cb) },
    scripting: { executeScript: (_o, cb) => cbOrPromise([], cb) }
  };
}

/**
 * Abre el dashboard y espera a que cargue.
 * @param {object} [opts]
 * @param {'extension'|'web'} [opts.mode='extension'] web = sin objeto chrome (GitHub Pages / iPhone).
 * @param {boolean} [opts.firstUse] como quien entra por primera vez: con la guía (js/ui/first-tour.js) sin ver.
 * @param {Function} [opts.initScript] script extra que corre antes que los de la página.
 * @returns {Promise<{browser, page, errors: string[], consoleErrors: string[], close: Function}>}
 */
// Unidades por dólar de los valores de fábrica de CURRENCY_MAP (rate = USD por unidad).
const FACTORY_FX_UNITS = (() => {
  const src = fs.readFileSync(path.resolve(__dirname, '../../discogs-match-extension/js/domain/currency-service.js'), 'utf8');
  const out = {};
  for (const m of src.matchAll(/'([A-Z]{3})':\s*\{[^}]*?rate:\s*([\d.]+)/g)) out[m[1]] = 1 / Number(m[2]);
  return out;
})();

async function openDashboard(opts = {}) {
  const mode = opts.mode || 'extension';
  const browser = await launchBrowser();
  // La app elige el idioma según el navegador: en CI (Linux, en-US) arrancaba en inglés y los tests esperan español.
  const context = await browser.newContext({ locale: 'es-UY' });
  const page = await context.newPage();
  const errors = [];
  const consoleErrors = [];
  const missingFiles = [];

  page.on('pageerror', (err) => errors.push(`${err.name}: ${err.message}`));
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });

  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN) return route.abort(); // sin red externa
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'dashboard.html';
    const file = path.join(EXT_DIR, rel);
    if (!file.startsWith(EXT_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      missingFiles.push(rel);
      return route.fulfill({ status: 404, body: '' });
    }
    return route.fulfill({
      status: 200,
      contentType: MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      body: fs.readFileSync(file)
    });
  });

  // La consola de la app está en silencio salvo con vsm_debug (js/core/quiet-console.js); los tests la leen.
  if (opts.debugConsole !== false) await page.addInitScript(() => { try { localStorage.setItem('vsm_debug', '1'); } catch (e) {} });
  // Sin red no hay cotización del día y la app mostraría cada precio en la moneda de la tienda. Los tests cargan
  // como "del día" los valores de fábrica (mismas cuentas que antes); opts.fxRates === false prueba el caso sin cotización.
  if (opts.fxRates !== false) await page.addInitScript((rates) => {
    try { if (!localStorage.getItem('vsm_fx_rates')) localStorage.setItem('vsm_fx_rates', JSON.stringify({ at: Date.now(), rates })); } catch (e) {}
  }, FACTORY_FX_UNITS);
  if (!opts.firstUse) await page.addInitScript(() => { try { if (localStorage.getItem('first_tour') == null) localStorage.setItem('first_tour', 'start,results,recos,stats,local'); } catch (e) {} });
  if (mode === 'extension') await page.addInitScript(fakeChromeInitScript);
  if (opts.initScript) await page.addInitScript(opts.initScript);

  await page.goto(`${ORIGIN}/dashboard.html`, { waitUntil: 'load', timeout: 30000 });
  // Dejar correr inicializaciones asíncronas (DOMContentLoaded, timers cortos, promesas de storage).
  await page.waitForTimeout(opts.settleMs ?? 1000);

  return {
    browser, page, errors, consoleErrors, missingFiles,
    close: () => browser.close()
  };
}

module.exports = { openDashboard, EXT_DIR, ORIGIN };
