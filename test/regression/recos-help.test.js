/** "Para vos": el botón "?" explica cómo se eligen los discos, según la forma de buscar que está a la vista. */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('ayuda de "Para vos"', () => {
  let ctx, page;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    page = ctx.page;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => {
      window.saveCompletedScanResults = () => {};
      DiscogsOAuth.isConnected = () => true;
      DiscogsOAuth.getUsername = () => 'yo';
      state.wants = [{ id: 1, title: 'Uno', artist: 'A' }];
      window.press = (sel) => document.querySelector(sel).click();
      window.help = () => { const d = document.querySelector('dialog.recos-help[open]'); return d && { title: d.querySelector('h2').textContent, asks: [...d.querySelectorAll('h3')].map(h => h.textContent), text: d.textContent.replace(/\s+/g, ' ') }; };
      navigateToView('results-sellers', false);
      press('#tab-btn-recos');
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('está arriba a la derecha, a la altura del título', async () => {
    const r = await page.evaluate(() => {
      const box = (sel) => document.querySelector(sel).getBoundingClientRect();
      const btn = box('[data-recos-help]'), view = box('#recos-view'), title = box('.recos__title');
      return { right: Math.round(view.right - btn.right), level: btn.top < title.bottom && btn.bottom > title.top, size: Math.min(btn.width, btn.height) >= 40, name: document.querySelector('[data-recos-help]').getAttribute('aria-label') };
    });
    assert.deepStrictEqual(r, { right: 0, level: true, size: true, name: 'Cómo elegimos estos discos' });
  });

  test('explica el criterio de "Mi lista" y al cerrar vuelve al botón', async () => {
    const r = await page.evaluate(() => { press('[data-recos-help]'); const out = help(); press('[data-help-close]'); return out; });
    assert.strictEqual(r.title, 'Cómo elegimos estos discos');
    assert.strictEqual(r.asks.length, 6);
    assert.match(r.text, /Tus favoritos pesan el doble/);
    assert.match(r.text, /más de 3 discos del mismo artista ni más de 4 del mismo sello/);
    await page.waitForFunction(() => !document.querySelector('dialog.recos-help') && document.activeElement.matches('[data-recos-help]'));
  });

  test('en "Gente con mi gusto" explica ese criterio, con el límite elegido', async () => {
    const r = await page.evaluate(() => { press('[data-recos-from="people"]'); press('[data-recos-help]'); return help(); });
    assert.strictEqual(r.asks.length, 6);
    assert.match(r.text, /Quien comparte 3 discos o más con vos/);
    assert.match(r.text, /últimos 300 discos/);
    assert.match(r.text, /Con "Hasta 1.000"/);
    assert.match(r.text, /hasta 100 discos y paramos al juntar 40/);
  });

  test('Escape cierra solo la ayuda; tocar afuera también la cierra; adentro no', async () => {
    await page.evaluate(() => { window.escapes = 0; document.addEventListener('keydown', () => { escapes++; }); });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !help());
    assert.strictEqual(await page.evaluate(() => escapes), 0);
    await page.evaluate(() => press('[data-recos-help]'));
    await page.mouse.click(640, 400);
    assert.ok(await page.evaluate(() => help()));
    // Seleccionar texto y soltar afuera no la cierra.
    await page.mouse.move(640, 400); await page.mouse.down(); await page.mouse.move(20, 400); await page.mouse.up();
    assert.ok(await page.evaluate(() => help()));
    await page.mouse.click(20, 400);
    await page.waitForFunction(() => !help());
    // Volver atrás cierra la ayuda y no deja la pantalla bloqueada.
    assert.deepStrictEqual(await page.evaluate(() => { press('[data-recos-help]'); return [closeAllModals(), help()]; }), [true, null]);
  });

  test('todas las preguntas tienen su texto en los dos idiomas', async () => {
    const r = await page.evaluate(() => {
      const out = [];
      ['en', 'es'].forEach(lang => {
        I18n.setLanguage(lang);
        ['list', 'people'].forEach(from => { press(`[data-recos-from="${from}"]`); press('[data-recos-help]'); out.push(help().text); document.querySelector('dialog.recos-help').remove(); });
      });
      return out;
    });
    r.forEach(text => assert.doesNotMatch(text, /recos\.help|\{\w+\}|undefined/));
    assert.match(r[0], /Your favorites count double/);
    assert.deepStrictEqual(ctx.errors, []);
  });
});
