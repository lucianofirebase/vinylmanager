/** Aviso de propina: sale tras 20 minutos de uso real, en un momento tranquilo, y se puede posponer o apagar para siempre. */
const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const NOW = 1.8e12;
const PAUSE = 3000; // quieto hace 3 s: usando la app, pero sin estar por hacer clic

describe('aviso de propina', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  const step = (now = NOW, idle = PAUSE) => ctx.page.evaluate(([n, i]) => { TipReminder.step(n, i); return document.querySelectorAll('.tip-dialog').length; }, [now, idle]);
  const setUse = (data) => ctx.page.evaluate(d => localStorage.setItem(TipReminder.KEY, JSON.stringify(d)), data);
  const saved = () => ctx.page.evaluate(() => JSON.parse(localStorage.getItem(TipReminder.KEY)));
  const almost = 20 * 60 * 1000 - 5000;

  beforeEach(async () => {
    await ctx.page.evaluate(() => {
      document.querySelectorAll('.tip-dialog').forEach(d => { d.querySelector('[data-tip="later"]').click(); d.parentElement.remove(); });
      document.querySelectorAll('.modal-overlay').forEach(m => { m.style.display = 'none'; });
      if (document.activeElement) document.activeElement.blur();
      state.isScanning = false;
      state.groupedSellers = [{ name: 'tienda', listings: [] }];
    });
    await setUse({ usedMs: almost });
  });

  test('cuenta solo el uso real y aparece a los 20 minutos', async () => {
    await setUse({ usedMs: 0 });
    assert.strictEqual(await step(), 0);
    assert.strictEqual((await saved()).usedMs, 5000);
    await step(NOW, 61000);
    assert.strictEqual((await saved()).usedMs, 5000, 'sin tocar nada no suma');
    await setUse({ usedMs: almost });
    assert.strictEqual(await step(), 1);
  });

  test('espera: escaneo, sin resultados, otra ventana, escribiendo o en movimiento', async () => {
    const blocked = async (setup, undo) => {
      await ctx.page.evaluate(setup);
      assert.strictEqual(await step(), 0, String(setup));
      await ctx.page.evaluate(undo);
    };
    await blocked(() => { state.isScanning = true; }, () => { state.isScanning = false; });
    await blocked(() => { window.__g = state.groupedSellers; state.groupedSellers = []; }, () => { state.groupedSellers = window.__g; });
    await blocked(() => { document.getElementById('settings-modal').style.display = 'flex'; }, () => { document.getElementById('settings-modal').style.display = 'none'; });
    await blocked(() => { document.body.classList.add('has-cart-panel'); }, () => { document.body.classList.remove('has-cart-panel'); });
    await blocked(() => { const i = document.createElement('input'); i.id = 'tmp-in'; document.body.appendChild(i); i.focus(); }, () => document.getElementById('tmp-in').remove());
    assert.strictEqual(await step(NOW, 100), 0, 'moviendo el mouse');
    assert.strictEqual(await step(), 1, 'cuando se desocupa, aparece');
  });

  for (const [name, dismiss] of [
    ['"Ahora no"', () => ctx.page.click('[data-tip="later"]')],
    ['Escape', () => ctx.page.keyboard.press('Escape')],
    ['clic afuera', () => ctx.page.mouse.click(5, 5)]
  ]) {
    test(`${name}: se cierra y vuelve recién a los 30 días, tras otro rato de uso`, async () => {
      await step();
      await dismiss();
      await ctx.page.waitForSelector('.tip-dialog', { state: 'detached' });
      const s = await saved();
      assert.strictEqual(s.off, false);
      assert.strictEqual(s.usedMs, 0);
      await setUse({ ...s, usedMs: almost });
      assert.strictEqual(await step(NOW + 29 * 864e5), 0);
      assert.strictEqual(await step(NOW + 31 * 864e5), 1);
    });
  }

  test('"No volver a mostrar" lo apaga para siempre', async () => {
    await step();
    await ctx.page.click('[data-tip="never"]');
    await ctx.page.waitForSelector('.tip-dialog', { state: 'detached' });
    const s = await saved();
    assert.strictEqual(s.off, true);
    await setUse({ ...s, usedMs: almost });
    assert.strictEqual(await step(NOW + 4000 * 864e5), 0);
  });

  test('el botón abre el mismo link del pie y no vuelve a aparecer', async () => {
    await step();
    const r = await ctx.page.evaluate(() => {
      const a = document.querySelector('[data-tip="give"]');
      const focused = document.activeElement.dataset.tip;
      a.addEventListener('click', e => e.preventDefault());
      a.click();
      return { same: a.href === document.getElementById('tip-link').href, target: a.target, focused };
    });
    assert.deepStrictEqual(r, { same: true, target: '_blank', focused: 'later' });
    assert.strictEqual((await saved()).off, true);
  });

  test('entra en pantalla en claro, oscuro y celular', async () => {
    for (const [theme, width] of [['light', 1280], ['noir', 1280], ['light', 375]]) {
      await ctx.page.setViewportSize({ width, height: 700 });
      await ctx.page.evaluate(th => { document.querySelectorAll('.tip-dialog').forEach(d => { d.querySelector('[data-tip="later"]').click(); d.parentElement.remove(); }); if (th === 'noir') document.documentElement.dataset.theme = 'noir'; else delete document.documentElement.dataset.theme; }, theme);
      await setUse({ usedMs: almost });
      await step();
      await ctx.page.waitForTimeout(250);
      const box = await ctx.page.locator('.tip-dialog').boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= 700, JSON.stringify(box));
      if (process.env.SHOTS) await ctx.page.screenshot({ path: `${process.env.SHOTS}/tipmodal-${theme}-${width}.png`, clip: { x: Math.max(0, box.x - 20), y: box.y - 20, width: Math.min(width, box.width + 40), height: box.height + 40 } });
    }
  });
});
