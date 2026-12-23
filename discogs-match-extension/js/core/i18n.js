/**
 * i18n.js — Traducción de la interfaz (español / inglés).
 *
 * Diccionarios: js/locales/{es,en}.js (textos que arman los scripts) y js/locales/{es,en}-static.js (textos de
 * dashboard.html y popup.html). Cada archivo hace I18n.add('es'|'en', { clave: texto }).
 * Se carga en <head>, antes que cualquier script que muestre texto.
 *
 * - t(clave, vars): texto en el idioma activo. Interpola {nombre}. Plural simple: si el valor es
 *   { one, other } (y opcional zero) se elige con vars.n. Si falta en el idioma activo usa el español,
 *   y si tampoco existe devuelve la clave (visible, para que se note en pruebas).
 * - HTML estático: data-i18n (texto), data-i18n-html (HTML de confianza del diccionario),
 *   data-i18n-nodes="k1|k2" (nodos de texto directos con letras, en orden; '' = no se toca),
 *   data-i18n-title / -placeholder / -tooltip / -aria-label / -alt (atributos).
 * - countryName(nombre): el país como lo escribe Discogs (en inglés) → en el idioma activo.
 * - Idioma: el guardado en localStorage ('ui_lang', como las demás preferencias: 'buyer_country', 'ui_theme'…);
 *   si no hay, el del navegador (es* → español; cualquier otro → inglés).
 * - setLanguage(lang) guarda, traduce el HTML estático y avisa con el evento 'vsm:language-change' en document
 *   para que cada vista vuelva a dibujarse.
 */
(function (global) {
  'use strict';
  const STORAGE_KEY = 'ui_lang';
  const SUPPORTED = ['es', 'en'];
  const LOCALES = { es: 'es-UY', en: 'en-US' };
  const dicts = { es: {}, en: {} };

  function detect() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (SUPPORTED.includes(saved)) return saved;
    } catch (e) {}
    const nav = (global.navigator && (global.navigator.language || '')) || '';
    return /^es\b/i.test(nav) ? 'es' : 'en';
  }

  let lang = detect();

  function add(code, entries) {
    Object.assign(dicts[code] || (dicts[code] = {}), entries);
  }

  function interpolate(str, vars) {
    if (!vars) return str;
    return str.replace(/\{(\w+)\}/g, (m, name) => (vars[name] === undefined || vars[name] === null ? m : String(vars[name])));
  }

  function lookup(code, key) {
    const d = dicts[code];
    return d && Object.prototype.hasOwnProperty.call(d, key) ? d[key] : undefined;
  }

  function resolve(code, key, vars) {
    let entry = lookup(code, key);
    if (entry === undefined && code !== 'es') entry = lookup('es', key);
    if (entry === undefined) return key;
    if (entry && typeof entry === 'object') {
      const n = vars && Number(vars.n);
      entry = (n === 0 && entry.zero !== undefined) ? entry.zero : (n === 1 ? entry.one : entry.other);
    }
    const v = vars && vars.n !== undefined && typeof vars.n === 'number' && vars.nFormatted === undefined
      ? Object.assign({}, vars, { n: formatNumber(vars.n) })
      : vars;
    return interpolate(String(entry), v);
  }

  function t(key, vars) { return resolve(lang, key, vars); }

  function locale() { return LOCALES[lang]; }

  function formatNumber(value, options) {
    const n = Number(value);
    return Number.isFinite(n) ? n.toLocaleString(LOCALES[lang], options) : String(value);
  }

  // ── HTML estático ─────────────────────────────────────────────
  const ATTRS = [['title', 'title'], ['placeholder', 'placeholder'], ['tooltip', 'data-tooltip'], ['aria-label', 'aria-label'], ['alt', 'alt']];

  // Al cambiar de idioma solo se reemplaza lo que sigue mostrando el texto del diccionario (en cualquier idioma):
  // si un script ya puso otro texto (un contador, un estado), se respeta y lo actualiza la vista al redibujar.
  function known(key, current) {
    const cur = String(current || '').replace(/\s+/g, ' ').trim();
    return SUPPORTED.some(code => {
      const v = lookup(code, key);
      return typeof v === 'string' && v.replace(/\s+/g, ' ').trim() === cur;
    });
  }

  function directTextNodes(el) {
    return Array.from(el.childNodes).filter(n => n.nodeType === 3 && /\p{L}/u.test(n.nodeValue));
  }

  function applyTo(el, force) {
    const k = el.getAttribute('data-i18n');
    if (k && (force || known(k, el.textContent))) el.textContent = t(k);
    const h = el.getAttribute('data-i18n-html');
    if (h) el.innerHTML = t(h);
    const nodesAttr = el.getAttribute('data-i18n-nodes');
    if (nodesAttr) {
      const keys = nodesAttr.split('|');
      directTextNodes(el).forEach((node, i) => {
        const key = keys[i];
        if (!key || !(force || known(key, node.nodeValue))) return;
        const m = node.nodeValue.match(/^(\s*)[\s\S]*?(\s*)$/);
        node.nodeValue = m[1] + t(key) + m[2];
      });
    }
    ATTRS.forEach(([suffix, attr]) => {
      const key = el.getAttribute('data-i18n-' + suffix);
      if (!key) return;
      const value = t(key);
      // tooltip-layer.js pasa title → data-tooltip (y quita el title) al pasar el mouse.
      if (attr === 'title' && el.hasAttribute('data-tooltip-from-title') && !el.hasAttribute('title')) {
        el.setAttribute('data-tooltip', value);
      } else if (el.hasAttribute(attr) || attr !== 'title') {
        el.setAttribute(attr, value);
      }
    });
  }

  const SELECTOR = '[data-i18n],[data-i18n-html],[data-i18n-nodes],[data-i18n-title],[data-i18n-placeholder],[data-i18n-tooltip],[data-i18n-aria-label],[data-i18n-alt]';

  function apply(root, force) {
    const scope = root || document;
    if (scope.nodeType === 1 && scope.matches(SELECTOR)) applyTo(scope, force);
    scope.querySelectorAll(SELECTOR).forEach(el => applyTo(el, force));
  }

  function setLanguage(next) {
    if (!SUPPORTED.includes(next) || next === lang) return;
    lang = next;
    try { localStorage.setItem(STORAGE_KEY, next); } catch (e) {}
    try {
      if (global.chrome && global.chrome.storage && global.chrome.storage.local) global.chrome.storage.local.set({ [STORAGE_KEY]: next });
    } catch (e) {}
    if (typeof document === 'undefined') return; // Node (tests unitarios): solo cambia el idioma de t()
    document.documentElement.lang = next;
    apply(document, false);
    document.dispatchEvent(new CustomEvent('vsm:language-change', { detail: { lang: next } }));
  }

  function bindSelectors() {
    document.querySelectorAll('select[data-language-select]').forEach(sel => {
      sel.value = lang;
      if (sel.dataset.i18nBound) return;
      sel.dataset.i18nBound = '1';
      sel.addEventListener('change', () => setLanguage(sel.value));
    });
  }

  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
    document.addEventListener('DOMContentLoaded', () => {
      // En español el HTML ya trae el texto: solo hace falta traducir si el idioma es otro.
      if (lang !== 'es') apply(document, true);
      bindSelectors();
    });
    document.addEventListener('vsm:language-change', bindSelectors);
  }

  // Discogs escribe los países en inglés: se muestran en el idioma de la app (lo que no es un país queda igual).
  const COUNTRY_ALIASES = { usa: 'US', uk: 'GB', 'czech republic': 'CZ', 'russian federation': 'RU', turkey: 'TR', macedonia: 'MK' };
  let countryCodes = null;

  function countryName(name) {
    const clean = String(name || '').trim();
    if (!clean) return '';
    if (!countryCodes) {
      countryCodes = new Map(Object.entries(COUNTRY_ALIASES));
      const english = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
      const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
      letters.forEach(a => letters.forEach(b => {
        const label = english.of(a + b);
        if (label && !countryCodes.has(label.toLowerCase())) countryCodes.set(label.toLowerCase(), a + b);
      }));
    }
    const code = countryCodes.get(clean.toLowerCase());
    return code ? new Intl.DisplayNames([LOCALES[lang]], { type: 'region' }).of(code) : clean;
  }

  const I18n = {
    add, t, countryName, apply, setLanguage, locale, formatNumber,
    get lang() { return lang; },
    get supported() { return SUPPORTED.slice(); },
    _dicts: dicts
  };
  global.I18n = I18n;
  global.t = t;
  if (typeof module !== 'undefined' && module.exports) module.exports = I18n;
})(typeof window !== 'undefined' ? window : globalThis);
