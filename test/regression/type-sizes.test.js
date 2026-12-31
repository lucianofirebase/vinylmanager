/**
 * Pantalla por pantalla, con datos inventados: todo lo que se lee va en uno de los seis tamaños de tokens.css, y nada en menos
 * de 14 px. Mira el tamaño dibujado, así ve también lo que se hereda o se escribe desde el código.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');
const { prepare, visit, SCREENS } = require('../helpers/app-screens');

test('ninguna pantalla usa otro tamaño de letra', async () => {
  const ctx = await openDashboard({ mode: 'extension' });
  try {
    await ctx.page.setViewportSize({ width: 1280, height: 900 });
    await prepare(ctx.page);
    const loose = {}, seen = [];
    await visit(ctx.page, async (name) => {
      const found = await ctx.page.evaluate(() => {
        const out = new Set(), sizes = new Set(), walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) {
          const el = walk.currentNode.parentElement;
          if (!walk.currentNode.textContent.trim() || el.closest('.material-symbols-outlined, script, style') || !el.checkVisibility({ visibilityProperty: true })) continue;
          const size = parseFloat(getComputedStyle(el).fontSize);
          sizes.add(size);
          if (![14, 16, 18, 20, 24, 32].includes(size)) out.add(`${size}px ${String(el.className).split(' ')[0] || el.tagName}: ${walk.currentNode.textContent.trim().slice(0, 30)}`);
        }
        return { loose: [...out], sizes: sizes.size };
      });
      seen.push(found.sizes);
      if (found.loose.length) loose[name] = found.loose;
    });
    assert.deepStrictEqual(loose, {});
    assert.strictEqual(seen.length, Object.keys(SCREENS).length);
    assert.ok(seen.every(n => n >= 2), 'cada pantalla tenía textos para mirar');
    assert.deepStrictEqual(ctx.errors, []);
  } finally { await ctx.close(); }
});
