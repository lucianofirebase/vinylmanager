/**
 * El nombre nuevo en la barra de arriba: "Wishlist Matcher" manda y "for Discogs" acompaña, más suave (Discogs pide que su marca no
 * sea lo que más se ve). En una sola línea, entero y sin tocar lo que tiene al lado; en el celular queda solo "Wishlist Matcher".
 * El pie y la pestaña del navegador muestran el nombre completo.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard, ORIGIN } = require('../helpers/load-dashboard');
const { prepare } = require('../helpers/app-screens');

const NAME = 'Wishlist Matcher for Discogs', SHORT = 'Wishlist Matcher';

const READ = () => {
  const mark = document.querySelector('.hdr-wordmark'), bar = document.querySelector('.hdr-bar');
  const visible = [...document.querySelectorAll('.hdr-back, .hdr-stats, .hdr-actions')].filter(el => el.getClientRects().length);
  const a = mark.getBoundingClientRect();
  const range = document.createRange(); range.selectNodeContents(mark);
  const style = (el) => { const cs = getComputedStyle(el); return { color: cs.color, weight: Number(cs.fontWeight), size: parseFloat(cs.fontSize) }; };
  const soft = mark.querySelector('.hdr-wordmark__for');
  return {
    text: mark.innerText.replace(/\s+/g, ' ').trim(),
    oneLine: a.height < parseFloat(getComputedStyle(mark).fontSize) * 2,
    cut: mark.scrollWidth - mark.clientWidth > 1 || range.getBoundingClientRect().right > a.right + 1,
    inside: a.left >= 0 && a.right <= bar.getBoundingClientRect().right,
    // La tira de cifras puede medir menos que lo que dibuja: se mira cada cifra, no solo la caja.
    touching: visible.flatMap(el => [el, ...el.querySelectorAll('.hdr-stats > span')]).filter(el => el.getClientRects().length)
      .filter(el => { const b = el.getBoundingClientRect(); return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }).map(el => el.className || el.textContent),
    squeezed: [...document.querySelectorAll('.hdr-stats > span')].filter(el => el.getClientRects().length)
      .some(el => el.getBoundingClientRect().right > document.querySelector('.hdr-actions').getBoundingClientRect().left),
    main: style(mark), soft: soft && style(soft),
    title: document.title,
    footer: document.querySelector('.app-footer span').textContent.trim(),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
};

describe('nombre de la app en la barra, el pie y la pestaña', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  const open = async (lang, width) => {
    await ctx.page.setViewportSize({ width, height: 844 });
    await ctx.page.evaluate((l) => localStorage.setItem('ui_lang', l), lang);
    await ctx.page.goto(`${ORIGIN}/dashboard.html`);
  };
  const check = (r, width, where) => {
    assert.strictEqual(r.text, width > 400 ? NAME : SHORT, where);
    assert.deepStrictEqual([r.oneLine, r.cut, r.inside, r.touching, r.squeezed, r.overflow], [true, false, true, [], false, 0], `${where}: una línea, sin cortarse ni encimarse`);
    assert.deepStrictEqual([r.title, r.footer], [NAME, NAME], where);
  };

  for (const lang of ['es', 'en']) for (const width of [1280, 1024, 430, 390]) {
    test(`${lang} · ${width} px`, async () => {
      await open(lang, width);
      check(await ctx.page.evaluate(READ), width, 'inicio');
      await prepare(ctx.page);
      await ctx.page.evaluate(() => showShops());
      check(await ctx.page.evaluate(READ), width, 'resultados');
    });
  }

  test('"for Discogs" acompaña: mismo renglón, más fino y más suave que el nombre', async () => {
    await open('es', 1280);
    const { main, soft } = await ctx.page.evaluate(READ);
    assert.ok(soft, 'falta "for Discogs"');
    assert.ok(soft.weight < main.weight && soft.color !== main.color && soft.size >= 14, JSON.stringify({ main, soft }));
  });

  test('en la ventana chica entra en una línea y no toca la versión', async () => {
    await ctx.page.setViewportSize({ width: 330, height: 480 });
    await ctx.page.goto(`${ORIGIN}/popup.html`);
    const r = await ctx.page.evaluate(() => {
      const name = document.querySelector('.brand-text'), version = document.getElementById('popup-version');
      version.textContent = 'v1.12.10'; // la más larga que se puede esperar
      const a = name.getBoundingClientRect(), b = version.getBoundingClientRect();
      return { text: name.innerText.trim(), oneLine: a.height < 36 && b.height < 30, gap: b.left - a.right, inside: b.right <= 330, title: document.title };
    });
    assert.deepStrictEqual([r.text, r.title, r.oneLine, r.inside], [NAME, NAME, true, true]);
    assert.ok(r.gap >= 16, `quedan ${r.gap} px entre el nombre y la versión`);
  });
});
