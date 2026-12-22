/**
 * El país lo decide la cuenta de Discogs: Discogs marca "No disponible en <país de la cuenta>" en cada oferta
 * sin importar el país elegido en la app, así que cambiar el país en la app no cambiaba los números.
 * Ahora el análisis toma el país de la cuenta, Estadísticas muestra el país del análisis (nunca el filtro
 * "Origen") y elegir otro país avisa que hay que cambiarlo en Discogs.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('país de la cuenta de Discogs', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('el análisis toma el país de la cuenta y lo agrega a los selectores si falta', async () => {
    const r = await ctx.page.evaluate(async () => {
      localStorage.removeItem('discogs_account_country');
      state.wants = [{ id: 7, title: 'A', artist: 'B' }];
      buyerCountry.value = 'Uruguay';
      const asked = [];
      window.fetchThroughTab = async (u) => { asked.push(u); return '<script>{"buyer_shipping_country":"Portugal"}</script>'; };
      const country = await adoptDiscogsAccountCountry();
      return { country, asked, value: buyerCountry.value, settings: document.getElementById('wizard-buyer-country').value, stored: localStorage.getItem('discogs_account_country'), state: state.buyerCountry };
    });
    assert.deepStrictEqual(r, { country: 'Portugal', asked: ['https://www.discogs.com/sell/release/7?limit=25'], value: 'Portugal', settings: 'Portugal', stored: 'Portugal', state: 'Portugal' });
  });

  test('Estadísticas dice el país del análisis aunque se filtre por origen', async () => {
    const text = await ctx.page.evaluate(async () => {
      state.wants = [{ id: 1, title: 'Uno', artist: 'X' }];
      state.allListings = [{ releaseId: 1, listingId: 'L1', sellerName: 's', sellerId: 1, shipsFrom: 'Germany', currency: 'EUR', priceVal: 10, shippingVal: 5, rating: 100, ratingCount: 9, mediaCondition: 'Mint (M)', sleeveCondition: 'Mint (M)', thresholds: {} }];
      state.scanCountry = 'Portugal';
      filterCountry.innerHTML += '<option value="Germany">Germany</option>';
      filterCountry.value = 'Germany';
      groupListingsBySeller();
      navigateToView('results-sellers', false);
      switchTab('stats');
      await new Promise(res => setTimeout(res, 200));
      return document.getElementById('stats-view').textContent.replace(/\s+/g, ' ');
    });
    assert.match(text, /envío a Portugal/);
    assert.doesNotMatch(text, /envío a (Alemania|Germany)/);
  });

  test('elegir otro país avisa que lo decide la cuenta de Discogs', async () => {
    const toast = await ctx.page.evaluate(async () => {
      buyerCountry.value = 'Japan';
      buyerCountry.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise(res => setTimeout(res, 100));
      return document.body.textContent.replace(/\s+/g, ' ');
    });
    assert.match(toast, /país de tu cuenta \(Portugal\)/);
  });
});
