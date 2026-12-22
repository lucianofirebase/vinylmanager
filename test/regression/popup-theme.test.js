/** Popup de la extensión: usa el tema elegido en el dashboard y muestra la versión real del manifest. */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard, ORIGIN } = require('../helpers/load-dashboard');

describe('popup', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension', initScript: () => { chrome.runtime.getManifest = () => ({ version: '9.8.7' }); } });
  });
  after(async () => { if (ctx) await ctx.close(); });

  const open = async (theme) => {
    await ctx.page.evaluate(v => localStorage.setItem('ui_theme', v), theme);
    await ctx.page.goto(ORIGIN + '/popup.html');
    return ctx.page.evaluate(() => {
      const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map(n => +n * (c.startsWith('color(') ? 255 : 1)); return (r * 299 + g * 587 + b * 114) / 1000; };
      return {
        surfaces: ['body', '.popup-container', '.session-strip', '.feature-item', '.actions-group', '.popup-footer']
          .map(s => lum(getComputedStyle(document.querySelector(s)).backgroundColor)),
        text: lum(getComputedStyle(document.querySelector('.feature-copy strong')).color),
        version: document.getElementById('popup-version').textContent,
        body: document.body.innerText
      };
    });
  };

  test('claro: fondos claros; oscuro: fondos oscuros y texto claro', async () => {
    const light = await open('light');
    assert.ok(light.surfaces.every(l => l > 200), JSON.stringify(light.surfaces));
    const noir = await open('noir');
    assert.ok(noir.surfaces.every(l => l < 60), JSON.stringify(noir.surfaces));
    assert.ok(noir.text > 180);
  });

  test('muestra la versión real y nada técnico', async () => {
    const r = await open('light');
    assert.strictEqual(r.version, 'v9.8.7');
    assert.doesNotMatch(r.body, /API|testing/i);
  });
});
