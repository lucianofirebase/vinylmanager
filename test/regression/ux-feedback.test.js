/**
 * Respuesta de la interfaz: las transiciones corren de verdad (una regla global las anulaba), la tienda crece en el
 * lugar y se abre desde todo el encabezado, "Aplicar" confirma antes de cerrar y lo repetido deja de animarse.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const seed = (page) => page.evaluate(() => {
  document.getElementById('buyer-country').value = 'Uruguay';
  state.scanCountry = 'Uruguay';
  state.wants = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, title: 'Disco ' + (i + 1), artist: 'Banda' }));
  state.allListings = state.wants.flatMap(w => ['uno', 'dos', 'tres'].map((sellerName, s) => ({ releaseId: w.id, listingId: `${s}${w.id}`, sellerName, sellerId: s, shipsFrom: 'Spain', currency: 'EUR', priceVal: 10 + w.id, shippingVal: 5, rating: 100, ratingCount: 50, mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', thresholds: {} })));
  groupListingsBySeller();
  navigateToView('results-sellers', false);
  renderResults();
  flushSellerCards();
  window.wait = (ms) => new Promise(r => setTimeout(r, ms));
  window.sizing = (el) => el.getAnimations().filter(a => a.constructor.name === 'Animation').length;
});

describe('respuesta de la interfaz', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); await seed(ctx.page); });
  after(async () => { if (ctx) await ctx.close(); });

  test('ninguna regla global anula las transiciones de avisos, ventanas y botones', async () => {
    const r = await ctx.page.evaluate(() => {
      showToast('Hola', 'success', 300);
      const props = (s) => getComputedStyle(document.querySelector(s)).transitionProperty;
      return [props('.toast-item'), props('.modal-overlay'), props('.modal-content')];
    });
    assert.deepStrictEqual(r, ['opacity, transform', 'opacity, display', 'transform, opacity']);
  });

  test('la tienda se abre desde el encabezado, no desde sus otros botones, y crece en el lugar', async () => {
    const r = await ctx.page.evaluate(async () => {
      const card = document.getElementById('seller-card-uno');
      const open = () => document.getElementById('details-uno').style.display !== 'none';
      const icon = () => card.querySelector('.btn-collapse .material-symbols-outlined').textContent;
      card.scrollIntoView();
      const out = [open()];
      card.querySelector('.shop-have').click();
      out.push(open(), icon(), sizing(card));
      await wait(400);
      out.push(card.style.height, document.querySelectorAll('.icon-ghost').length);
      card.querySelector('.btn-collapse').click();
      out.push(open(), icon());
      const link = card.querySelector('[id^="header-strip-"] a');
      link.addEventListener('click', e => e.preventDefault(), { once: true });
      link.click();
      out.push(open());
      return out;
    });
    assert.deepStrictEqual(r, [false, true, 'expand_less', 1, '', 0, false, 'expand_more', false]);
  });

  test('errarle por poco a la casilla de un disco la marca igual, no abre el detalle', async () => {
   for (const which of ['[data-include-record]', '[data-include-all]']) { // la de un disco y "Todos"
    const box = await ctx.page.evaluate(async (which) => {
      expandSellerCard('uno');
      const input = document.querySelector('#details-uno ' + which);
      if (!input.checked) input.click();
      input.scrollIntoView({ block: 'center', behavior: 'instant' });
      await wait(300);
      const b = input.getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.bottom + 8 };
    }, which);
    await ctx.page.mouse.click(box.x, box.y);
    const r = await ctx.page.evaluate((which) => [document.querySelector('#details-uno ' + which).checked, document.getElementById('quick-inspector-modal').style.display], which);
    assert.deepStrictEqual(r, [false, 'none'], which);
   }
  });

  test('ir a una tienda apaga las demás un momento; al tocar algo vuelve todo', async () => {
    const r = await ctx.page.evaluate(() => {
      const grid = document.getElementById('results-grid');
      const lit = () => [grid.classList.contains('has-spotlight'), [...grid.querySelectorAll('.is-spotlit')].map(c => c.id).join()];
      scrollToSellerCard('dos');
      const out = [lit()];
      window.dispatchEvent(new Event('pointerdown'));
      return [...out, lit()];
    });
    assert.deepStrictEqual(r, [[true, 'seller-card-dos'], [false, '']]);
  });

  test('Ajustes: "Aplicar" pasa a "Guardado" y después se cierra; al volver a abrir está como antes', async () => {
    const r = await ctx.page.evaluate(async () => {
      const btn = document.getElementById('btn-save-settings');
      const modal = document.getElementById('settings-modal');
      const text = () => btn.querySelector('[data-i18n]').textContent;
      openSettingsModal();
      const initial = text();
      btn.click();
      const out = [text(), modal.style.display];
      const until = async (ok) => { for (const end = Date.now() + 5000; !ok() && Date.now() < end;) await wait(20); };
      await until(() => getComputedStyle(modal).display === 'none');
      out.push(modal.style.display, getComputedStyle(modal).display);
      openSettingsModal();
      out.push(text() === initial, btn.classList.contains('is-saved'));
      // Cerrar con la cruz y volver a abrir: la ventana queda abierta (antes el cierre pendiente la cerraba sola).
      document.getElementById('btn-close-settings-modal').click();
      openSettingsModal();
      await wait(500);
      await until(() => getComputedStyle(modal).opacity === '1');
      out.push(getComputedStyle(modal).display, getComputedStyle(modal).opacity);
      closeSettingsModal();
      return out;
    });
    assert.deepStrictEqual(r, ['Guardado', 'flex', 'none', 'none', true, false, 'flex', '1']);
  });

  test('todos los botones de cerrar cierran su ventana, y vuelve a abrir bien', async () => {
    const r = await ctx.page.evaluate(async () => {
      const bad = [];
      for (const btn of document.querySelectorAll('.modal-overlay [id*="close"]')) {
        const modal = btn.closest('.modal-overlay');
        modal.style.display = 'flex';
        btn.click();
        if (modal.style.display !== 'none') bad.push(btn.id);
        modal.style.display = 'flex';
        await wait(260);
        if (getComputedStyle(modal).opacity !== '1') bad.push(btn.id + ' al reabrir');
        modal.style.display = 'none';
      }
      return bad;
    });
    assert.deepStrictEqual(r, []);
  });

  test('cuanto más se repite, menos se anima', async () => {
    const r = await ctx.page.evaluate(() => Array.from({ length: 12 }, () => MotionPolish.pace('prueba')));
    assert.deepStrictEqual(r, [1, 1, 1, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0, 0]);
  });

  test('con "reducir movimiento" todo cambia igual, sin animar', async () => {
    await ctx.page.emulateMedia({ reducedMotion: 'reduce' });
    const r = await ctx.page.evaluate(() => {
      const card = document.getElementById('seller-card-tres');
      card.querySelector('.btn-collapse').click();
      document.getElementById('btn-theme-toggle').click();
      return [document.getElementById('details-tres').style.display, sizing(card), document.querySelectorAll('.icon-ghost').length, document.documentElement.dataset.theme];
    });
    assert.deepStrictEqual(r, ['flex', 0, 0, 'noir']);
    assert.deepStrictEqual(ctx.errors, []);
  });
});
