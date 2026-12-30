/**
 * Historial de ventas de Discogs (/sell/history/{id}): se lee la página (solo se ve con la sesión iniciada),
 * se compara cada oferta con la mediana de lo que se pagó, y se muestra en el detalle del disco, en la fila
 * de la oferta y en Estadísticas. Fixture con la estructura real de la página (2026-12).
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { openDashboard } = require('../helpers/load-dashboard');

const FIX = path.join(__dirname, '..', 'fixtures', 'sales-history');
const WITH_SALES = fs.readFileSync(path.join(FIX, 'with-sales.html'), 'utf8');
const LOGIN = fs.readFileSync(path.join(FIX, 'login.html'), 'utf8');

describe('historial de ventas', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(({ withSales, login }) => {
      window.__pages = { withSales, login };
      window.__requests = [];
      // Pestaña de Discogs simulada: el disco 2 "pide iniciar sesión", el resto tiene historial.
      window.fetchThroughTab = async (url) => { window.__requests.push(url); return url.endsWith('/2') ? window.__pages.login : window.__pages.withSales; };
      localStorage.clear();
    }, { withSales: WITH_SALES, login: LOGIN });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('lee el resumen y las ventas de la página', async () => {
    const h = await ctx.page.evaluate(() => SalesHistory.parseSalesHistory(window.__pages.withSales));
    assert.strictEqual(h.currency, 'USD');
    assert.strictEqual(h.lastSold, '2026-12-09');
    assert.deepStrictEqual([h.average, h.median, h.high, h.low], [19.26, 19.81, 23.59, 16.13]);
    assert.deepStrictEqual(h.sales.map(s => [s.date, s.media, s.price]), [
      ['2026-12-09', 'Mint (M)', 21.49], ['2026-11-24', 'Near Mint (NM or M-)', 19.16], ['2026-11-11', 'Mint (M)', 1017.19]]);
    assert.strictEqual(await ctx.page.evaluate(() => SalesHistory.parseSalesHistory(window.__pages.login)), null, 'sin sesión no hay historial');
  });

  test('compara una oferta con la mediana', async () => {
    const r = await ctx.page.evaluate(() => {
      const s = { medianUSD: 20, count: 5 };
      return [16, 20, 24, 0].map(p => { const c = SalesHistory.compare(p, s); return c && c.verdict; })
        .concat([SalesHistory.amountOf('€1.234,50'), SalesHistory.amountOf('$1,017.19'), SalesHistory.currencyOf('£18.40')]);
    });
    assert.deepStrictEqual(r, ['deal', 'fair', 'high', null, 1234.5, 1017.19, 'GBP']);
  });

  test('el detalle del disco muestra las ventas y pinta la marca en las ofertas', async () => {
    const r = await ctx.page.evaluate(async () => {
      document.getElementById('buyer-country').value = 'Uruguay';
      filterRating.value = '0'; filterHasShipping.checked = false; filterMinMatches.value = '1';
      filterMinCondition.value = 'any'; filterCountry.value = 'all';
      state.wants = [{ id: 1, title: 'Samtengle Swing', artist: 'Jos Lok' }, { id: 2, title: 'Otro', artist: 'X' }];
      state.allListings = [1, 2].map(id => ({ releaseId: id, listingId: 'L' + id, sellerName: 'tienda', sellerId: 1, shipsFrom: 'Uruguay', currency: 'USD', priceVal: 15, shippingVal: 5, rating: 100, ratingCount: 10, thresholds: {} }));
      groupListingsBySeller();
      navigateToView('results-sellers', false); switchTab('sellers'); renderResults(); flushSellerCards();
      document.querySelectorAll('.btn-collapse').forEach(b => b.click());
      const slotBefore = document.querySelector('.sales-badge-slot[data-sales-release="1"]').textContent.trim();
      await openQuickInspector('tienda', 1, 'L1');
      await new Promise(res => setTimeout(res, 100));
      const box = document.getElementById('inspector-sales-history');
      const out = { slotBefore, hidden: box.hidden, text: box.innerText, slotAfter: document.querySelector('.sales-badge-slot[data-sales-release="1"]').textContent.trim() };
      await openQuickInspector('tienda', 2, 'L2');
      await new Promise(res => setTimeout(res, 100));
      out.loginText = box.innerText;
      out.cachedLogin = DiscogsSalesHistory.cached('2');
      return out;
    });
    assert.strictEqual(r.slotBefore, '', 'sin historial guardado no hay marca ni pedido');
    assert.strictEqual(r.hidden, false);
    assert.match(r.text, /Buen precio: 24% menos que la mediana/);
    assert.match(r.text, /Última venta: 2026-12-09/);
    assert.match(r.text, /3 ventas recientes/);
    assert.match(r.slotAfter, /−24% vs ventas/);
    assert.match(r.loginText, /iniciá sesión en discogs\.com/);
    assert.strictEqual(r.cachedLogin, null, 'el pedido de ingreso no se guarda');
  });

  test('un precio más alto que lo habitual no se pinta con el color de una oferta', async () => {
    const [deal, high, green] = await ctx.page.evaluate(() => {
      const color = (cls) => { const el = document.body.appendChild(document.createElement('span')); el.className = cls; const c = getComputedStyle(el).color; el.remove(); return c; };
      const probe = document.body.appendChild(document.createElement('span'));
      probe.style.color = 'var(--prada-red)'; // el verde de las acciones
      const c = getComputedStyle(probe).color; probe.remove();
      return [color('sales-badge sales-badge--deal'), color('sales-badge sales-badge--high'), c];
    });
    assert.notStrictEqual(high, deal);
    assert.notStrictEqual(high, green);
  });

  test('se guarda y no se vuelve a pedir', async () => {
    const r = await ctx.page.evaluate(async () => {
      const before = window.__requests.length;
      await DiscogsSalesHistory.get(1);
      const fresh = window.__requests.length - before;
      const old = await DiscogsSalesHistory.get(1, { now: Date.now() + 22 * 86400000 });
      return { fresh, old: old.status, after: window.__requests.length - before };
    });
    assert.strictEqual(r.fresh, 0, 'con caché no pide');
    assert.strictEqual(r.old, 'ok');
    assert.strictEqual(r.after, 1, 'pasadas 3 semanas vuelve a pedir');
  });

  test('el ↻ de un vendedor también consulta las ventas de sus discos y pinta las marcas', async () => {
    const r = await ctx.page.evaluate(async () => {
      state.wants.push({ id: 3, title: 'Tres', artist: 'Y' }, { id: 4, title: 'Cuatro', artist: 'Z' });
      state.allListings.push(...[3, 4].map(id => ({ releaseId: id, listingId: 'L' + id, sellerName: 'otra', sellerId: 2, shipsFrom: 'Uruguay', currency: 'USD', priceVal: 30, shippingVal: 5, rating: 100, ratingCount: 10, thresholds: {} })));
      groupListingsBySeller(); renderResults(); flushSellerCards();
      document.querySelectorAll('.seller-card .btn-collapse').forEach(b => b.click());
      rescanReleases = window.rescanReleases = async (items) => items.length; // el reescaneo de ofertas no es lo que se prueba
      const before = window.__requests.length;
      document.querySelector('.btn-rescan-seller[data-seller-name="otra"]').click();
      for (let i = 0; i < 40 && !(DiscogsSalesHistory.cached('3') && DiscogsSalesHistory.cached('4')); i++) await new Promise(res => setTimeout(res, 100));
      await new Promise(res => setTimeout(res, 50));
      return {
        requested: window.__requests.slice(before).map(u => u.split('/').pop()),
        badges: ['3', '4'].map(id => document.querySelector(`.sales-badge-slot[data-sales-release="${id}"]`).textContent.trim())
      };
    });
    assert.deepStrictEqual(r.requested, ['3', '4']);
    assert.deepStrictEqual(r.badges, ['+51% vs ventas', '+51% vs ventas']);
  });

  test('Estadísticas: resume los discos consultados y ofrece consultar el resto', async () => {
    const r = await ctx.page.evaluate(() => {
      switchTab('stats');
      const card = document.querySelector('[data-chart="sales"]');
      return card && { text: card.innerText, button: !!card.querySelector('[data-action="sales-history-check"]') };
    });
    assert.ok(r, 'aparece la tarjeta');
    assert.match(r.text, /1 de 3 discos consultados tienen hoy una copia por debajo/);
    assert.match(r.text, /Samtengle Swing/);
    assert.ok(r.button, 'ofrece consultar el disco que falta');
  });
});
