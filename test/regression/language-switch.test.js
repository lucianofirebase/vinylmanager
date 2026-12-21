/**
 * Idioma de la interfaz (js/core/i18n.js): al pasar a inglés no queda texto en español en las vistas
 * principales (inicio, wantlist, resultados, estadísticas, ajustes, pre-escucha), el análisis se conserva,
 * y al volver a español los textos vuelven a los de siempre.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const SETUP = () => {
  const L = (releaseId, sellerName, sellerId, shipsFrom, currency, priceVal, extra = {}) => ({
    releaseId, sellerName, sellerId, shipsFrom, currency, priceVal, shippingVal: 0,
    mediaCondition: 'Near Mint (NM or M-)', sleeveCondition: 'Generic', rating: 99.5, ratingCount: 5000, thresholds: {},
    listingId: sellerName + releaseId, listingUrl: 'https://www.discogs.com/sell/item/' + sellerName + releaseId, ...extra
  });
  window.verifyDisplayedSellersAsp = () => {};
  window.loadSellerShippingPolicies = () => {};
  window.showToast = () => {};
  // Datos de Discogs en inglés: lo que viene de Discogs no se traduce.
  state.wants = [1, 2, 3, 4].map(id => ({ id, title: 'Record ' + id, artist: 'Band ' + id, year: 1999, isPriority: id === 1 }));
  state.wants[3].unshippableLocations = ['Japan']; state.wants[3].worldCount = 2;
  state.allListings = [
    L(1, 'mvd', 11, 'Uruguay', 'UYU', 1200), L(2, 'mvd', 11, 'Uruguay', 'UYU', 800),
    L(1, 'berlin', 22, 'Germany', 'EUR', 20, { shippingVal: 12 }), L(2, 'berlin', 22, 'Germany', 'EUR', 25, { shippingVal: 12 }),
    L(3, 'ny', 33, 'United States', 'USD', 18, { isShippingEstimated: true })
  ];
  localStorage.setItem('buyer_country', 'Uruguay');
  const country = document.getElementById('buyer-country');
  country.value = 'Uruguay'; country.dispatchEvent(new Event('change', { bubbles: true }));
  groupListingsBySeller();
};

// Palabras que solo aparecen si quedó texto en español (no son nombres propios ni datos de Discogs).
const SPANISH = /\b(de|del|los|las|para|con|sin|una?|tiendas?|discos?|vendedor(es)?|envíos?|ofertas?|país|precio|buscar|cuenta|ajustes|idioma|lista|deseos|cargar|escanear|análisis|estadísticas|más|página|hace|copias?|elegí|tocá|conectar|actualizar|cerrar|resultados|favoritos?|reproducir|siguiente|anterior)\b/i;

const VISIBLE_TEXT = (selector) => {
  const root = document.querySelector(selector);
  if (!root) return '';
  const parts = [];
  const walk = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || el.hidden) return;
    for (const n of el.childNodes) {
      if (n.nodeType === 3) parts.push(n.textContent);
      else if (n.nodeType === 1 && n.tagName === 'SELECT') parts.push(n.selectedOptions[0] ? n.selectedOptions[0].textContent : '');
      else if (n.nodeType === 1 && !['SCRIPT', 'STYLE', 'OPTION'].includes(n.tagName)) walk(n);
    }
    for (const a of ['title', 'placeholder', 'aria-label', 'data-tooltip']) if (el.getAttribute(a)) parts.push(el.getAttribute(a));
  };
  walk(root);
  return parts.join(' ').replace(/\s+/g, ' ');
};

describe('idioma de la interfaz', () => {
  let ctx;
  const spanishIn = async (selector) => {
    const text = await ctx.page.evaluate(`(${VISIBLE_TEXT})(${JSON.stringify(selector)})`);
    // El selector de idioma se llama "Idioma / Language" a propósito: se encuentra en cualquiera de los dos.
    const words = text.replace(/Idioma \/ Language/g, '').split(/(?<=[.!?:·•|])\s+/).filter(s => SPANISH.test(s));
    return { text, words };
  };

  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(`(${SETUP})()`);
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('el selector de Ajustes cambia a inglés y conserva el análisis', async () => {
    const r = await ctx.page.evaluate(`(() => {
      const before = state.groupedSellers.length;
      const select = document.getElementById('ui-language');
      select.value = 'en';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return { before, after: state.groupedSellers.length, lang: I18n.lang, html: document.documentElement.lang, saved: localStorage.getItem('ui_lang') };
    })()`);
    assert.ok(r.before >= 3);
    assert.deepStrictEqual([r.after, r.lang, r.html, r.saved], [r.before, 'en', 'en', 'en']);
  });

  for (const [name, open, selector] of [
    ['inicio', `navigateToView('wizard', false)`, '#onboard-pane-discogs'],
    ['header y ajustes', `document.getElementById('hdr-settings-menu').hidden = false`, 'header'],
    ['wantlist', `navigateToView('wantlist', false); renderWantsListInManager(false)`, '#wantlist-manager'],
    ['resultados', `navigateToView('results-sellers', false); switchTab('sellers'); renderResults()`, '#results-view-wrapper'],
    ['filtros de resultados', `navigateToView('results-sellers', false)`, '#filter-toolbar'],
    ['estadísticas', `navigateToView('results-sellers', false); switchTab('stats'); calculateAndRenderStats()`, '#stats-view'],
    ['pre-escucha', `PreviewPlayer.start({ releaseId: '1', title: 'Record 1', artist: 'Band 1', cover: '' })`, '#preview-player']
  ]) {
    test(`en inglés no queda texto en español: ${name}`, async () => {
      await ctx.page.evaluate(`(async () => { ${open}; await new Promise(r => setTimeout(r, 80)); })()`);
      const { text, words } = await spanishIn(selector);
      assert.ok(text.length > 20, `la vista ${selector} tiene texto`);
      assert.deepStrictEqual(words, [], `texto en español en ${selector}`);
    });
  }

  test('al volver a español, los textos estáticos vuelven a los de siempre', async () => {
    const r = await ctx.page.evaluate(`(() => {
      const select = document.getElementById('ui-language');
      select.value = 'es';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      const html = document.documentElement.lang;
      // Ningún elemento con clave quedó con el texto inglés (los que arma el código pueden tener otro texto).
      const en = I18n._dicts.en;
      const sample = [...document.querySelectorAll('[data-i18n]')]
        .filter(el => en[el.dataset.i18n] !== I18n.t(el.dataset.i18n) && el.textContent.trim() === en[el.dataset.i18n])
        .map(el => el.dataset.i18n);
      const header = document.getElementById('connection-status').textContent;
      return { html, sample, header };
    })()`);
    assert.strictEqual(r.html, 'es');
    assert.deepStrictEqual(r.sample, []);
    assert.strictEqual(r.header, 'DESCONECTADO');
  });

  test('sin errores de página', () => {
    assert.deepStrictEqual(ctx.errors, []);
  });
});
