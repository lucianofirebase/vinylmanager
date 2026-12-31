/** Propina voluntaria: un link común a Mercado Pago en el pie y en el popup, con el mismo destino, visible y traducido. */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard, ORIGIN } = require('../helpers/load-dashboard');

const TIP_URL = 'https://link.mercadopago.com.uy/euforiacds';

describe('link de propina', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  const read = () => ctx.page.evaluate(() => {
    const a = document.getElementById('tip-link');
    const nums = (c) => c.match(/[\d.]+/g).map((n, i) => +n * (c.startsWith('color(') && i < 3 ? 255 : 1));
    const lum = ([r, g, b]) => {
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    let el = a, bg;
    do { bg = nums(getComputedStyle(el).backgroundColor); el = el.parentElement; } while (el && bg[3] === 0);
    const [x, y] = [lum(nums(getComputedStyle(a).color)), lum(bg)].sort((p, q) => q - p);
    return { href: a.href, target: a.target, rel: a.rel, text: a.textContent.trim(), title: a.title, visible: a.getClientRects().length > 0,
      contrast: (x + 0.05) / (y + 0.05) };
  });

  for (const page of ['dashboard.html', 'popup.html']) {
    for (const [theme, lang, text] of [['light', 'es', 'Invitame un vinilo'], ['noir', 'en', 'Buy me a record']]) {
      test(`${page} · ${theme} · ${lang}`, async () => {
        await ctx.page.evaluate(([th, l]) => { localStorage.setItem('ui_theme', th); localStorage.setItem('ui_lang', l); }, [theme, lang]);
        await ctx.page.goto(`${ORIGIN}/${page}`);
        const r = await read();
        assert.strictEqual(r.href, TIP_URL);
        assert.strictEqual(r.target, '_blank');
        assert.match(r.rel, /noopener/);
        assert.match(r.rel, /noreferrer/);
        assert.strictEqual(r.text, text);
        assert.match(r.title, /Mercado Pago/);
        assert.ok(r.visible);
        assert.ok(r.contrast >= 4.5, 'contraste ' + r.contrast);
        if (process.env.SHOTS) await ctx.page.locator(page === 'popup.html' ? '.popup-container' : '.app-footer').screenshot({ path: `${process.env.SHOTS}/tip-${page.slice(0, 5)}-${theme}.png` });
      });
    }
  }
});
