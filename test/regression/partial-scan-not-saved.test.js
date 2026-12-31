/**
 * Un análisis a medias se guardaba como terminado: al cambiar de país o restablecer los ajustes mientras se analizaba, o
 * si se cortaba y después se cambiaba de país o se actualizaba una tienda. Pisaba el último completo, y al volver a abrir
 * la app se ofrecía como si estuviera entero.
 */
const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('un análisis a medias no se guarda como terminado', () => {
  let ctx, page;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    page = ctx.page;
    await page.evaluate(() => {
      DiscogsOAuth.isConnected = () => true;
      window.adoptDiscogsAccountCountry = async () => {};
      window.loadSellerShippingPolicies = async () => {};
      window.verifyDisplayedSellersAsp = () => {};
      window.alert = () => {};
      const L = (id, seller) => ({ releaseId: id, listingId: `${seller}${id}`, sellerName: seller, sellerId: 1, shipsFrom: 'France', currency: 'EUR', priceVal: 20, shippingVal: 8,
        mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', rating: 100, ratingCount: 10, thresholds: {} });
      window.saved = () => new Promise(done => chrome.storage.local.get(['discogs_completed_scan_last'], r => {
        const s = r.discogs_completed_scan_last;
        done(s ? { offers: s.allListings.length, shops: [...new Set(s.allListings.map(l => l.sellerName))], country: s.buyerCountry } : null);
      }));
      window.setCountry = (value) => {
        const el = document.getElementById('buyer-country');
        if ([...el.options].every(o => o.value !== value)) el.add(new Option(value, value));
        el.value = value;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      // Un análisis completo de 12 discos en "anterior", guardado, y otro que encuentra todo en "nueva". midway corre en el sexto.
      window.finished = () => {
        setCountry('Uruguay');
        state.username = 'tester';
        state.wants = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, title: 'Disco ' + (i + 1), artist: 'A' }));
        state.allListings = state.wants.map(w => L(w.id, 'anterior'));
        filterMinMatches.value = '1'; filterHasShipping.checked = false; filterRating.value = '0'; filterCountry.value = 'all'; filterMinCondition.value = 'any';
        window.scanSingleRelease = async (item) => ({ isFromCache: true, listings: [L(item.id, 'anterior')] });
        return startMarketplaceScan(0);
      };
      window.scan = async (midway) => {
        let calls = 0;
        window.scanSingleRelease = async (item) => {
          if (++calls === 6) await midway();
          return { isFromCache: true, listings: [L(item.id, 'nueva')] };
        };
        await startMarketplaceScan(0);
      };
    });
  });
  beforeEach(() => page.evaluate(() => finished()));
  after(async () => { if (ctx) await ctx.close(); });

  const BEFORE = { offers: 12, shops: ['anterior'], country: 'Uruguay' };
  const saved = () => page.evaluate(() => saved());

  test('cambiar de país o restablecer los ajustes mientras analiza no toca lo guardado; al terminar se guarda entero', async () => {
    assert.deepStrictEqual(await saved(), BEFORE);
    const mid = await page.evaluate(async () => {
      let mid = null;
      await scan(async () => { setCountry('Germany'); repaintAfterSettings(); mid = { now: state.allListings.length, saved: await saved() }; });
      return mid;
    });
    assert.ok(mid.now > 0 && mid.now < 12, `iba por la mitad: ${mid.now}`);
    assert.deepStrictEqual(mid.saved, BEFORE);
    assert.deepStrictEqual(await saved(), { offers: 12, shops: ['nueva'], country: 'Germany' });
  });

  test('si se corta, lo que se ve sigue sin guardarse como terminado aunque después se cambie algo', async () => {
    const shown = await page.evaluate(async () => {
      await scan(async () => { throw new Error('se cortó'); });
      const shown = state.allListings.length;
      setCountry('Germany');
      await rescanReleases([state.wants[0]]);
      return shown;
    });
    assert.ok(shown > 0 && shown < 12, `quedó por la mitad: ${shown}`);
    assert.deepStrictEqual(await saved(), BEFORE);
  });

  test('si se cancela después de cambiar de país, vuelve el análisis anterior y queda con el país nuevo', async () => {
    const r = await page.evaluate(async () => {
      await scan(async () => { setCountry('Germany'); cancelScan(); });
      return { offers: state.allListings.length, shops: state.groupedSellers.map(s => s.name), sameRegion: state.groupedSellers[0].isEUToEU };
    });
    assert.deepStrictEqual([r.offers, r.shops], [12, ['anterior']]);
    assert.strictEqual(r.sameRegion, true, 'la tienda de Francia ya cuenta como de la misma región que Alemania');
    assert.deepStrictEqual(await saved(), { ...BEFORE, country: 'Germany' });
    assert.deepStrictEqual(ctx.errors, []);
  });

  test('un análisis terminado se sigue guardando al cambiar de país', async () => {
    await page.evaluate(() => setCountry('Germany'));
    assert.deepStrictEqual(await saved(), { ...BEFORE, country: 'Germany' });
  });
});
