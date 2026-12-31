/**
 * Cada tienda tiene un distintivo (color + iniciales) que es el mismo en el listado y en "Tu compra", no cambia al
 * reordenar, no lo repiten las tiendas vecinas y se lee bien en los dos temas.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('distintivo de cada tienda', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      const names = ['Disquería del Faro', 'ny_records', 'vinylhaus', 'Púa Fina', 'x', 'Lado B Discos'];
      state.wants = [1, 2].map(id => ({ id, title: 'Disco ' + id, artist: 'Banda' }));
      state.allListings = names.flatMap((sellerName, s) => [1, 2].map(releaseId => ({ releaseId, listingId: `${s}${releaseId}`, sellerName, shipsFrom: 'Germany',
        currency: 'USD', priceVal: 10 + s, shippingVal: 5, mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 90 + s, ratingCount: 50, thresholds: {} })));
      filterMinMatches.value = '1'; filterRating.value = '0'; filterMinCondition.value = 'all'; filterHasShipping.checked = false; filterCountry.value = 'all';
      groupListingsBySeller(); navigateToView('results-sellers', false); renderResults(); flushSellerCards();
      togglePurchaseShop('Púa Fina'); togglePurchaseShop('ny_records');
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  const marks = (row, name) => ctx.page.evaluate(([row, name]) => Object.fromEntries([...document.querySelectorAll(row)].map(r => {
    const m = r.querySelector('.shop-mark');
    return [r.querySelector(name).textContent.trim(), m.textContent + ' ' + [...m.classList].find(c => c.startsWith('shop-tone-'))];
  })), [row, name]);

  test('iniciales legibles y un color distinto para cada una', async () => {
    const m = await marks('.seller-card', '.shop-name');
    assert.deepStrictEqual(Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.split(' ')[0]])),
      { 'Disquería del Faro': 'DF', ny_records: 'NR', vinylhaus: 'VI', 'Púa Fina': 'PF', x: 'X', 'Lado B Discos': 'LD' });
    assert.strictEqual(new Set(Object.values(m).map(v => v.split(' ')[1])).size, 6);
  });

  test('es el mismo en "Tu compra" y no cambia al reordenar', async () => {
    const list = await marks('.seller-card', '.shop-name');
    const buy = await marks('.buy-line', '.buy-line__name');
    assert.deepStrictEqual(buy, { 'Púa Fina': list['Púa Fina'], ny_records: list.ny_records });
    await ctx.page.evaluate(() => { sortBy.value = 'rating-desc'; renderResults(); flushSellerCards(); });
    assert.deepStrictEqual(await marks('.seller-card', '.shop-name'), list);
  });

  test('se lee bien sobre los ocho colores, en claro y en oscuro (4,5 a 1 o más)', async () => {
    const low = await ctx.page.evaluate(() => {
      const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const lum = (color) => {
        cv.fillStyle = color; cv.fillRect(0, 0, 1, 1);
        const [r, g, b] = [...cv.getImageData(0, 0, 1, 1).data].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      const bad = [];
      for (const theme of ['light', 'noir']) {
        document.documentElement.dataset.theme = theme;
        for (let i = 0; i < SHOP_TONES; i++) {
          const box = document.createElement('div');
          box.className = 'seller-card';
          box.innerHTML = `<div class="shop-head"><span class="shop-mark shop-tone-${i}">AB</span><div class="shop-who"><h3 class="shop-name">A</h3><p class="shop-meta">b</p></div></div>`;
          document.body.append(box);
          const mark = getComputedStyle(box.querySelector('.shop-mark')), back = getComputedStyle(box).backgroundColor;
          const checks = { iniciales: ratio(mark.color, mark.backgroundColor), nombre: ratio(getComputedStyle(box.querySelector('.shop-name')).color, back),
            detalle: ratio(getComputedStyle(box.querySelector('.shop-meta')).color, back) };
          Object.entries(checks).forEach(([k, v]) => { if (!(v >= 4.5)) bad.push(`${theme} ${i} ${k} ${v.toFixed(2)}`); });
          box.remove();
        }
      }
      return bad;
    });
    assert.deepStrictEqual(low, []);
  });
});
