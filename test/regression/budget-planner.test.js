/**
 * "¿Cuánto querés gastar?" en "Dónde te conviene comprar" (js/ui/budget-planner-ui.js): con un monto muestra las
 * compras que entran (envío incluido), con los selectores Priorizar y Tiendas; lo elegido se recuerda.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('presupuesto', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      localStorage.removeItem('vsm_budget');
      // Montos en dólares: el navegador de prueba es es-UY y mostraría pesos.
      state.displayCurrency = 'USD'; appStore.setState({ displayCurrency: 'USD' });
      filterRating.value = '0'; filterHasShipping.checked = false; filterMinMatches.value = '1'; filterMinCondition.value = 'any'; filterCountry.value = 'all';
      state.wants = [1, 2, 3, 4, 5, 6].map(id => ({ id, title: 'Disco ' + id, artist: 'Banda', isPriority: id === 3 }));
      const l = (releaseId, sellerName, priceVal) => ({ releaseId, listingId: sellerName + releaseId, sellerName, sellerId: sellerName.length, shipsFrom: 'Germany', currency: 'USD', priceVal, shippingVal: 5, rating: 100, ratingCount: 50, mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', thresholds: {} });
      state.allListings = [l(1, 'tiendaA', 5), l(2, 'tiendaA', 6), l(3, 'tiendaA', 40), l(4, 'tiendaB', 4), l(5, 'tiendaB', 4), l(6, 'tiendaB', 50)];
      groupListingsBySeller();
      navigateToView('results-sellers', false);
      renderResults();
    });
    await ctx.page.waitForTimeout(300);
  });
  after(async () => { if (ctx) await ctx.close(); });

  const plans = () => ctx.page.evaluate(() => [...document.querySelectorAll('#budget-planner .budget-plan')].map(p => ({
    count: p.querySelector('.budget-plan__headline strong').textContent.trim(),
    stores: [...p.querySelectorAll('.budget-store__name strong')].map(s => s.textContent),
    cart: [...p.querySelectorAll('[data-action="add-to-cart"]')].map(b => b.dataset.cartReleases)
  })));
  const type = async (value) => {
    await ctx.page.fill('#budget-amount', value);
    await ctx.page.press('#budget-amount', 'Enter');
    await ctx.page.waitForTimeout(100);
  };

  test('sin monto muestra el campo y una ayuda; con monto, las compras que entran', async () => {
    const empty = await ctx.page.evaluate(() => ({ visible: !document.getElementById('budget-planner').hidden, note: document.querySelector('#budget-planner .budget-note')?.textContent || '' }));
    assert.strictEqual(empty.visible, true);
    assert.match(empty.note, /Escribí cuánto querés gastar/);
    await type('40');
    const r = await plans();
    assert.ok(r.length >= 1);
    assert.strictEqual(r[0].count, '2 discos'); // 5 + 6 + envío 7 = 18; el de 40 ya no entra
    assert.deepStrictEqual(r.map(p => p.stores.length), r.map(() => 1), 'una tienda por opción');
    assert.ok(r.every(p => p.cart.length === p.stores.length), 'cada tienda tiene su Al carrito');
  });

  test('Combinar junta tiendas y Favoritos hace entrar al ★', async () => {
    await type('60');
    await ctx.page.click('[data-budget-stores="3"]');
    const combo = await plans();
    assert.strictEqual(combo[0].stores.length, 2);
    assert.strictEqual(combo[0].count, '4 discos');
    await ctx.page.click('[data-budget-priority="favorites"]');
    const fav = await plans();
    assert.ok(fav[0].cart.join(',').split(',').includes('3'), 'el favorito entra');
  });

  test('si no alcanza dice cuánto sale lo más barato; se recuerda y se borra', async () => {
    await type('3');
    const none = await ctx.page.evaluate(() => document.querySelector('#budget-planner .budget-note.is-empty')?.textContent || '');
    assert.match(none, /no entra ningún disco/);
    const saved = await ctx.page.evaluate(() => JSON.parse(localStorage.getItem('vsm_budget')));
    assert.deepStrictEqual({ amount: saved.amount, priority: saved.priority, stores: saved.stores }, { amount: 3, priority: 'favorites', stores: 3 });
    await ctx.page.click('[data-budget-clear]');
    const cleared = await ctx.page.evaluate(() => ({ value: document.getElementById('budget-amount').value, plans: document.querySelectorAll('.budget-plan').length, amount: JSON.parse(localStorage.getItem('vsm_budget')).amount }));
    assert.deepStrictEqual(cleared, { value: '', plans: 0, amount: null });
  });

  test('al volver a filtrar no se pierde lo escrito', async () => {
    await ctx.page.fill('#budget-amount', '45');
    await ctx.page.evaluate(() => renderResults());
    assert.strictEqual(await ctx.page.inputValue('#budget-amount'), '45');
  });

  test('cada opción va en su recuadro y dice cuál es; lo que sigue tiene título y no se llama "Opción"', async () => {
    await type('80'); // con "Combinar", que quedó elegido
    const look = () => ctx.page.evaluate(() => {
      const others = document.querySelector('.budget-others');
      if (others) others.open = true;
      const heading = document.querySelector('#smart-purchase-card .smart-heading');
      return {
        ranks: [...document.querySelectorAll('.budget-plan')].map(p => p.querySelector('.budget-plan__rank').innerText.trim()),
        boxed: [...document.querySelectorAll('.budget-plan')].every(p => ['Top', 'Right', 'Bottom', 'Left'].every(side => parseFloat(getComputedStyle(p)[`border${side}Width`]) > 0)
          && [...p.querySelectorAll('.budget-store')].every(s => s.getBoundingClientRect().left > p.getBoundingClientRect().left && s.getBoundingClientRect().bottom < p.getBoundingClientRect().bottom)),
        heading: heading.offsetHeight ? heading.textContent.trim() : null,
        labels: [...document.querySelectorAll('#smart-purchase-card .smart-label')].map(l => l.textContent.trim())
      };
    });
    const r = await look();
    assert.ok(r.ranks.length > 1, 'hay más de una opción');
    assert.deepStrictEqual(r.ranks, r.ranks.map((_, i) => `Opción ${i + 1} de ${r.ranks.length}`));
    assert.strictEqual(r.boxed, true);
    assert.strictEqual(r.heading, 'Lo que más conviene sin mirar el monto');
    assert.ok(r.labels.length && r.labels.every(l => !/^Opción/.test(l)), r.labels.join(' | '));
    await ctx.page.click('[data-budget-clear]');
    assert.strictEqual((await look()).heading, null, 'sin monto no hace falta el título');
  });

  test('"Ver la tienda" pone primero y resalta los discos de esa compra', async () => {
    await type('40');
    const r = await ctx.page.evaluate(async () => {
      const store = document.querySelector('.budget-plan .budget-store');
      store.querySelector('.budget-store__see').click();
      await new Promise(res => setTimeout(res, 300));
      const rows = [...document.querySelectorAll(`#seller-card-${store.dataset.seller} .seller-listing-row`)];
      const picked = rows.filter(x => x.classList.contains('is-budget-pick'));
      return {
        planned: store.dataset.releases.split(',').sort().join(','),
        picked: picked.map(x => x.querySelector('[data-release-id]').dataset.releaseId).sort().join(','),
        first: rows.slice(0, picked.length).every(x => x.classList.contains('is-budget-pick')),
        expanded: document.getElementById('seller-card-' + store.dataset.seller).classList.contains('is-expanded'),
        tag: picked[0] && getComputedStyle(picked[0], '::before').content
      };
    });
    assert.strictEqual(r.picked, r.planned);
    assert.strictEqual(r.first, true, 'van primero');
    assert.strictEqual(r.expanded, true);
    assert.strictEqual(r.tag, '"≈ En tu presupuesto"', 'la compra tiene envío estimado: no se afirma que entra');
  });
});
