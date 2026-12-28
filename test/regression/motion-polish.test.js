/**
 * Movimiento sutil (js/ui/motion-polish.js + motion.css): Estadísticas entra con barras que crecen y números
 * que cuentan; al ordenar la lista de deseos las tarjetas se deslizan; los avisos tienen estilo (antes eran
 * texto suelto al final de la página). Con "reducir movimiento" no se anima nada.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

async function seed(page) {
  await page.evaluate(() => {
    document.getElementById('buyer-country').value = 'Uruguay';
    state.scanCountry = 'Uruguay';
    state.wants = Array.from({ length: 24 }, (_, i) => ({ id: i + 1, title: 'Disco ' + (i + 1), artist: 'Banda ' + i, dateAdded: `2026-0${1 + (i % 9)}-1${i % 9}T00:00:00Z` }));
    state.allListings = state.wants.slice(0, 20).map((w, i) => ({ releaseId: w.id, listingId: 'L' + w.id, sellerName: 'tienda' + (i % 5), sellerId: i % 5, shipsFrom: ['Germany', 'Spain', 'Japan'][i % 3], currency: 'EUR', priceVal: 10 + i * 37, shippingVal: 5, rating: 100, ratingCount: 50, mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', thresholds: {} }));
    groupListingsBySeller();
  });
}

describe('movimiento sutil', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); await seed(ctx.page); });
  after(async () => { if (ctx) await ctx.close(); });

  test('Estadísticas: las barras crecen, los números cuentan y terminan en su valor', async () => {
    const r = await ctx.page.evaluate(async () => {
      navigateToView('results-sellers', false);
      switchTab('stats');
      const view = document.getElementById('stats-view');
      const kpi = view.querySelector('.st-hero__title .st-num');
      const finalText = kpi.textContent;
      await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
      const fill = view.querySelector('.st-bar__fill');
      const mid = { animating: view.classList.contains('st-animate'), barAnim: getComputedStyle(fill).animationName, kpiMid: kpi.textContent };
      await new Promise(res => setTimeout(res, 1600));
      return { ...mid, finalText, kpiEnd: kpi.textContent, after: view.classList.contains('st-animate') };
    });
    assert.strictEqual(r.animating, true);
    assert.strictEqual(r.barAnim, 'vsmBarGrow');
    assert.notStrictEqual(r.kpiMid, r.finalText, 'el número no contó');
    assert.strictEqual(r.kpiEnd, r.finalText);
    assert.strictEqual(r.after, false, 'la clase de animación queda puesta');
  });

  test('cambiar de pestaña hace entrar la vista con un fundido', async () => {
    const cls = await ctx.page.evaluate(() => { switchTab('sellers'); return document.getElementById('results-view-wrapper').className; });
    assert.match(cls, /vsm-view-enter/);
  });

  test('ordenar la lista de deseos desliza las tarjetas que siguen en pantalla', async () => {
    const r = await ctx.page.evaluate(async () => {
      navigateToView('wantlist', false);
      // Con la animación de entrada terminada: si no, su resto se confunde con un deslizamiento.
      const entering = () => [...document.querySelectorAll('#wants-list-grid .record-card')].some(c => c.getAnimations().some(a => a.playState === 'running'));
      for (const end = Date.now() + 5000; entering() && Date.now() < end;) await new Promise(res => setTimeout(res, 20));
      const sort = document.getElementById('wants-sort');
      sort.value = 'added-asc'; // 'added-desc' es el orden inicial: no movería nada
      sort.dispatchEvent(new Event('change', { bubbles: true }));
      const cards = [...document.querySelectorAll('#wants-list-grid .record-card')];
      return { sliding: cards.filter(c => c.getAnimations().some(a => a instanceof CSSAnimation === false)).length, replayedEntrance: cards.filter(c => c.classList.contains('record-card-animated')).length, total: cards.length };
    });
    assert.ok(r.sliding > 0, 'ninguna tarjeta se deslizó');
    assert.strictEqual(r.replayedEntrance, 0, 'las tarjetas que ya estaban repiten su entrada');
  });

  test('tres avisos se apilan, se despliegan al pasar el mouse y un error nunca queda tapado', async () => {
    const page = ctx.page;
    await page.evaluate(() => { document.querySelectorAll('.toast-item').forEach(e => e.remove()); ['Uno', 'Dos', 'Tres'].forEach(m => showToast(m, 'success', 1500)); });
    await page.waitForTimeout(400);
    const tops = () => page.evaluate(() => ({ piled: document.querySelector('.toast-container').classList.contains('is-piled'), tops: [...document.querySelectorAll('.toast-item')].map(e => Math.round(e.getBoundingClientRect().top)) }));
    const pile = await tops();
    assert.strictEqual(pile.piled, true);
    assert.ok(pile.tops[2] - pile.tops[0] <= 20, JSON.stringify(pile));
    await page.hover('.toast-item:last-child');
    await page.waitForTimeout(400);
    const open = await tops();
    assert.strictEqual(open.piled, false);
    assert.ok(open.tops[2] - open.tops[0] > 80, JSON.stringify(open));
    await page.waitForTimeout(1300);
    assert.strictEqual((await tops()).tops.length, 3, 'mientras se leen no se van');
    await page.mouse.move(5, 5);
    await page.waitForFunction(() => !document.querySelector('.toast-item'), null, { timeout: 3000 });
    const piledWithError = await page.evaluate(() => {
      showToast('Falló', 'error', 300); showToast('a', 'info', 300); showToast('b', 'info', 300);
      return document.querySelector('.toast-container').classList.contains('is-piled');
    });
    assert.strictEqual(piledWithError, false);
    await page.waitForFunction(() => !document.querySelector('.toast-item'), null, { timeout: 3000 });
  });

  test('los avisos son una tarjeta fija, no texto suelto', async () => {
    const r = await ctx.page.evaluate(async () => {
      showToast('Hola', 'info', 5000);
      await new Promise(res => setTimeout(res, 400));
      const box = document.querySelector('.toast-container');
      const item = box.querySelector('.toast-item');
      const cs = getComputedStyle(item);
      const mark = item.querySelector('.toast-icon');
      return { position: getComputedStyle(box).position, opacity: cs.opacity, border: cs.borderLeftWidth, bg: cs.backgroundColor, mark: mark && mark.textContent.trim() === '' && getComputedStyle(mark).width };
    });
    assert.deepStrictEqual({ position: r.position, opacity: r.opacity, border: r.border }, { position: 'fixed', opacity: '1', border: '1px' });
    assert.strictEqual(r.mark, '7px', 'la marca del tipo es un cuadrado, sin emoji');
    assert.notStrictEqual(r.bg, 'rgba(0, 0, 0, 0)');
  });
});

describe('movimiento sutil con "reducir movimiento"', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.emulateMedia({ reducedMotion: 'reduce' });
    await seed(ctx.page);
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('no anima Estadísticas ni desliza tarjetas', async () => {
    const r = await ctx.page.evaluate(async () => {
      navigateToView('results-sellers', false);
      switchTab('stats');
      const view = document.getElementById('stats-view');
      const kpi = view.querySelector('.st-hero__title .st-num').textContent;
      await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
      const stats = { animate: view.classList.contains('st-animate'), kpiSame: view.querySelector('.st-hero__title .st-num').textContent === kpi };
      navigateToView('wantlist', false);
      const sort = document.getElementById('wants-sort');
      sort.value = 'added-asc';
      sort.dispatchEvent(new Event('change', { bubbles: true }));
      const sliding = [...document.querySelectorAll('#wants-list-grid .record-card')].filter(c => c.getAnimations().some(a => !(a instanceof CSSAnimation))).length;
      return { ...stats, sliding };
    });
    assert.deepStrictEqual(r, { animate: false, kpiSame: true, sliding: 0 });
  });
});
