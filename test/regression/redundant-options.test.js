/**
 * Opciones que no hacían lo que decían (revisión de 2026-12): "Mostrar todos los vendedores" no hacía nada, el filtro
 * de origen no contaba como activo, "Escanear de nuevo" cambiaba para siempre el modo de análisis, "Restablecer
 * ajustes" ponía una moneda que cambiaba al recargar y "Limpiar caché" borraba el último análisis sin preguntar.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('opciones que hacen lo que dicen', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      document.getElementById('buyer-country').value = state.buyerCountry = state.scanCountry = 'Uruguay';
      state.wants = [{ id: 1, title: 'Journey In Satchidananda', artist: 'Alice Coltrane' }, { id: 2, title: 'Homogenic', artist: 'Björk' }, { id: 3, title: 'Karma', artist: 'Pharoah Sanders' }];
      state.allListings = state.wants.flatMap(w => [['uno', 'Spain'], ['dos', 'Japan']].map(([sellerName, shipsFrom], s) => ({ releaseId: w.id, listingId: `${s}${w.id}`, sellerName, sellerId: s, shipsFrom, currency: 'EUR', priceVal: 10, shippingVal: 5, rating: 100, ratingCount: 50, mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', thresholds: {} })));
      groupListingsBySeller();
      navigateToView('results-sellers', false);
      renderResults();
      window.pick = (el, value) => { el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  test('elegir un país de origen cuenta como filtro activo y "Restablecer filtros" lo saca', async () => {
    const r = await ctx.page.evaluate(() => {
      const reset = document.getElementById('btn-reset-filters');
      const chip = filterCountry.closest('[data-filter-chip]');
      const look = () => [state.visibleSellers.length, chip.classList.contains('is-set'), reset.hidden];
      const out = [look()];
      pick(filterCountry, 'Japan');
      out.push(look());
      reset.click();
      return [...out, look(), filterMinMatches.value];
    });
    assert.deepStrictEqual(r, [[2, false, true], [1, true, false], [2, false, true], '2']);
  });

  test('sin resultados, "Mostrar todos los vendedores" los muestra', async () => {
    const r = await ctx.page.evaluate(() => {
      filterSearchRelease.value = 'zzzz';
      renderResults();
      const empty = document.getElementById('no-results-state').style.display;
      document.getElementById('btn-show-all-sellers').click();
      return [empty, document.getElementById('no-results-state').style.display, state.visibleSellers.length, filterSearchRelease.value,
        document.querySelectorAll('#btn-reset-filters').length, document.getElementById('btn-reset-filters').hidden];
    });
    assert.deepStrictEqual(r, ['block', 'none', 2, '', 1, false]);
    await ctx.page.evaluate(() => document.getElementById('btn-reset-filters').click());
  });

  test('la búsqueda acepta palabras sueltas, en otro orden y sin tildes, y las resalta', async () => {
    const r = await ctx.page.evaluate(() => {
      const hits = (q) => state.wants.filter(w => FilterEngine.listingMatchesSearch(null, w, q)).map(w => w.id);
      return [hits('journey coltrane'), hits('  BJORK   homo '), hits('coltrane karma'), hits(''),
        highlightQueryText('Björk — A & B', 'bjork b'), highlightQueryText('Simon & Garfunkel', 'amp')];
    });
    assert.deepStrictEqual(r, [[1], [2], [], [],
      '<mark class="highlight-matched-text">Björk</mark> — A &amp; <mark class="highlight-matched-text">B</mark>', 'Simon &amp; Garfunkel']);
  });

  test('elegir "en vivo" una vez no cambia el modo guardado; con "recordar", sí', async () => {
    const r = await ctx.page.evaluate(() => {
      const modes = [];
      const real = startMarketplaceScan;
      startMarketplaceScan = window.startMarketplaceScan = () => { modes.push(scanUsesCache()); state.scanUseCache = null; };
      const pref = () => localStorage.getItem('use_scan_cache');
      localStorage.removeItem('remember_scan_cache_choice');
      syncCacheState(true);
      document.getElementById('btn-cached-notice-rescan').click();
      const out = [pref()];
      document.getElementById('btn-scan-live-direct').click();
      out.push(pref());
      document.getElementById('scan-remember-cache-choice').checked = true;
      document.getElementById('btn-scan-live-direct').click();
      out.push(pref(), scanUsesCache());
      document.getElementById('btn-scan-with-cache').click();
      out.push(pref(), scanUsesCache());
      startMarketplaceScan = window.startMarketplaceScan = real;
      return [out, modes];
    });
    assert.deepStrictEqual(r, [['true', 'true', 'false', false, 'true', true], [false, false, false, true]]);
  });

  test('"Limpiar caché" pregunta antes, y cancelar no borra nada', async () => {
    const r = await ctx.page.evaluate(async () => {
      const wait = (ms) => new Promise(res => setTimeout(res, ms));
      const left = () => new Promise(res => chrome.storage.local.get(null, x => res(Object.keys(x).filter(k => /^release_/.test(k)).length)));
      await chrome.storage.local.set({ release_1_Uruguay: {} });
      const out = [];
      for (const act of ['cancel', 'ok']) {
        document.getElementById('clear-cache-btn').click();
        await wait(60);
        out.push(!!document.querySelector('.app-dialog'));
        document.querySelector(`.app-dialog [data-act="${act}"]`).click();
        await wait(260);
        out.push(await left());
      }
      return out;
    });
    assert.deepStrictEqual(r, [true, 1, true, 0]);
  });

  test('"Restablecer ajustes" deja la moneda del país y sigue igual al recargar', async () => {
    const read = () => ctx.page.evaluate(() => [document.getElementById('display-currency').value, document.getElementById('wants-list-grid').classList.contains('density-compact')]);
    await ctx.page.evaluate(() => { localStorage.setItem('buyer_country', 'Spain'); pick(document.getElementById('buyer-country'), 'Spain'); pick(document.getElementById('display-currency'), 'GBP'); resetDefaultSettingsAction(); });
    const now = await read();
    await ctx.page.reload();
    await ctx.page.waitForTimeout(500);
    assert.deepStrictEqual([now, await read()], [['EUR', true], ['EUR', true]]);
    assert.deepStrictEqual(ctx.errors, []);
  });
});

describe('opciones que estaban repetidas', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('Ajustes tiene solo lo que no está en otro lado', async () => {
    const ids = await ctx.page.evaluate(() => [...document.querySelectorAll('#settings-modal input, #settings-modal select, #settings-modal button[id]')].map(e => e.id).filter(Boolean));
    assert.deepStrictEqual(ids.sort(), ['btn-close-settings-modal', 'btn-close-settings-modal-bottom', 'btn-reset-default-settings', 'btn-save-settings',
      'settings-cache-live', 'settings-cache-turbo', 'settings-rate-uyu', 'settings-remember-cache']);
  });

  test('la cotización de Ajustes es la de la moneda del menú, y "Aplicar" no toca país, moneda ni filtros', async () => {
    const r = await ctx.page.evaluate(() => {
      const pick = (id, value) => { const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
      pick('buyer-country', 'Spain');
      pick('display-currency', 'GBP');
      pick('filter-min-condition', 'NM');
      const title = () => document.getElementById('settings-rate-title').textContent;
      openSettingsModal();
      const out = [/GBP/.test(title())];
      document.getElementById('settings-rate-uyu').value = '0.5';
      applySettingsFromModal();
      out.push(getCurrencyUnitsPerUSD('GBP'), buyerCountry.value, document.getElementById('display-currency').value, filterMinCondition.value);
      pick('display-currency', 'original');
      openSettingsModal();
      out.push(/EUR/.test(title()));
      closeSettingsModal();
      return out;
    });
    assert.deepStrictEqual(r, [true, 0.5, 'Spain', 'GBP', 'NM', true]);
  });

  test('exportar y comparar están siempre a mano: en el menú, o en la lista si la pantalla es angosta', async () => {
    const seen = async (width) => {
      await ctx.page.setViewportSize({ width, height: 800 });
      return ctx.page.evaluate(() => {
        document.getElementById('wantlist-manager').style.display = 'flex';
        const on = (sel) => { const el = document.querySelector(sel); return !!el && el.getClientRects().length > 0; };
        return [on('[data-menu-toggle="hdr-wants-menu"]'), on('#export-wants-manager-btn'), on('#import-local-sheet-manager-btn'), on('#manager-start-scan-top-btn')];
      });
    };
    assert.deepStrictEqual([await seen(1280), await seen(1024), await seen(1023), await seen(390)],
      [[true, false, false, true], [true, false, false, true], [false, true, true, true], [false, true, true, true]]);
    assert.deepStrictEqual(ctx.errors, []);
  });
});

describe('popup', () => {
  test('con la app abierta la trae al frente sin recargarla (recargar cortaba un análisis en curso)', async () => {
    const ctx = await openDashboard({ mode: 'extension' });
    try {
      await ctx.page.goto('http://vsm.test/popup.html');
      const run = (contexts) => ctx.page.evaluate(async (list) => {
        const calls = [];
        chrome.runtime.getContexts = async () => list;
        chrome.tabs.update = (...a) => { calls.push(['update', ...a]); };
        chrome.tabs.create = (a) => { calls.push(['create', a.url]); };
        chrome.windows = { update: (...a) => { calls.push(['window', ...a]); } };
        document.getElementById('open-dashboard-btn').click();
        await new Promise(r => setTimeout(r, 50));
        return calls;
      }, contexts);
      assert.deepStrictEqual(await run([{ documentUrl: 'http://x/otra.html', tabId: 1, windowId: 1 }, { documentUrl: '/dashboard.html#a', tabId: 7, windowId: 3 }]), [['update', 7, { active: true }], ['window', 3, { focused: true }]]);
      assert.deepStrictEqual(await run([]), [['create', '/dashboard.html']]);
    } finally { await ctx.close(); }
  });
});
