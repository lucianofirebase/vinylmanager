/**
 * Los dos avisos que piden los términos de uso de la API de Discogs, en el pie: que la app no es de Discogs y de dónde salen
 * los datos (con link a Discogs). Se leen en los dos idiomas y, al llegar al final de la página, ninguna barra fija los tapa.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard, ORIGIN } = require('../helpers/load-dashboard');
const { prepare } = require('../helpers/app-screens');
const I18n = require('../helpers/i18n.js');

const API = 'h.esta_aplicacion_usa_la_api', DATA = 'h.datos_provistos_por_discogs';
const EXPECTED = {
  es: ['Esta aplicación usa la API de Discogs, pero no está afiliada a Discogs ni cuenta con su patrocinio o aval. «Discogs» es una marca de Zink Media, LLC.', 'Datos provistos por Discogs'],
  en: ["This application uses Discogs' API but is not affiliated with, sponsored or endorsed by Discogs. 'Discogs' is a trademark of Zink Media, LLC.", 'Data provided by Discogs']
};

// Baja hasta el final y mira cada aviso (y los links del pie): texto, letra y qué hay encima en cada esquina de cada renglón.
const READ = ([api, data]) => {
  window.scrollTo(0, document.documentElement.scrollHeight);
  const look = (el) => {
    if (!el) return null;
    const range = document.createRange(); range.selectNodeContents(el);
    const points = [...range.getClientRects()].flatMap(r => [[r.left + 1, r.top + 1], [r.right - 1, r.bottom - 1]]);
    return {
      text: el.textContent.trim(), size: parseFloat(getComputedStyle(el).fontSize),
      onTop: points.length > 0 && points.every(([x, y]) => el.contains(document.elementFromPoint(x, y)))
    };
  };
  const footer = document.querySelector('.app-footer'), link = footer.querySelector(`a[data-i18n="${data}"]`);
  const bar = document.getElementById('purchase-bar').getBoundingClientRect();
  return {
    api: look(footer.querySelector(`[data-i18n="${api}"]`)), data: look(link),
    link: link && { href: link.href, target: link.target, rel: link.rel.split(' ').sort() },
    others: [...footer.querySelectorAll('nav a')].map(a => look(a).onTop),
    bar: bar.height > 0, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
};

describe('avisos de Discogs en el pie', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  const open = async (lang, width) => {
    await ctx.page.setViewportSize({ width, height: 844 });
    await ctx.page.evaluate((l) => localStorage.setItem('ui_lang', l), lang);
    await ctx.page.goto(`${ORIGIN}/dashboard.html`);
  };
  const check = (r, lang) => {
    assert.ok(r.api && r.data, 'faltan los avisos en el pie');
    assert.deepStrictEqual([r.api.text, r.data.text], EXPECTED[lang]);
    for (const notice of [r.api, r.data]) {
      assert.ok(notice.size >= 14, `letra de ${notice.size} px`);
      assert.ok(notice.onTop, `no se ve entero: ${notice.text}`);
    }
    assert.deepStrictEqual(r.others, [true, true, true], 'los otros links del pie también se ven');
    assert.strictEqual(r.overflow, 0, 'la página no se corre hacia el costado');
  };

  for (const lang of ['es', 'en']) for (const width of [1280, 390]) {
    test(`${lang} · ${width} px`, async () => {
      await open(lang, width);
      const r = await ctx.page.evaluate(READ, [API, DATA]);
      check(r, lang);
      assert.deepStrictEqual(r.link, { href: 'https://www.discogs.com/', target: '_blank', rel: ['noopener', 'noreferrer'] });
    });
  }

  for (const width of [390, 1100]) {
    test(`la barra con el total de la compra no los tapa · ${width} px`, async () => {
      await open('es', width);
      await prepare(ctx.page);
      await ctx.page.evaluate(() => { showShops(); togglePurchaseShop(state.groupedSellers[0].name); window.scrollTo(0, document.documentElement.scrollHeight); });
      await ctx.page.waitForFunction(() => document.getElementById('purchase-bar').getClientRects().length > 0, null, { timeout: 5000 });
      const r = await ctx.page.evaluate(READ, [API, DATA]);
      assert.ok(r.bar, 'la barra del total está a la vista');
      check(r, 'es');
    });
  }

  test('el link abre Discogs en otra pestaña', async () => {
    await open('es', 390);
    await ctx.page.evaluate(() => { window.opened = []; chrome.tabs.create = (o) => { window.opened.push(o.url); }; });
    await ctx.page.click(`.app-footer a[data-i18n="${DATA}"]`, { timeout: 5000 });
    assert.deepStrictEqual(await ctx.page.evaluate(() => window.opened), ['https://www.discogs.com/']);
    assert.strictEqual(new URL(ctx.page.url()).pathname, '/dashboard.html');
  });

  test('el pie en español dice lo mismo que el diccionario, y la frase vieja no queda', () => {
    for (const lang of ['es', 'en']) {
      assert.deepStrictEqual([I18n._dicts[lang][API], I18n._dicts[lang][DATA]], EXPECTED[lang]);
      assert.ok(!('h.no_es_un_producto_oficial' in I18n._dicts[lang]), 'clave vieja en ' + lang);
    }
  });
});
