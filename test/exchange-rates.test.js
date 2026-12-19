'use strict';
const test = require('node:test');
const assert = require('node:assert');
const ExchangeRates = require('../discogs-match-extension/js/infrastructure/exchange-rates.js');

function memoryStorage(init = {}) {
  const data = Object.assign({}, init);
  return { getItem: k => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: k => { delete data[k]; }, data };
}
function fakeService() {
  return {
    currencyMap: { USD: { rate: 1 }, UYU: { rate: 0.025 }, EUR: { rate: 1.087 }, ARS: { rate: 0.0008 } },
    countryConfig: { Uruguay: { currency: 'UYU', defaultUnitsPerUSD: 40 } },
    factoryRates: { USD: 1, UYU: 0.025, EUR: 1.087, ARS: 0.0008 },
    autoRates: {}
  };
}
const API = { result: 'success', rates: { USD: 1, UYU: 41.7, EUR: 0.935, ARS: 1623 } };

test('trae las cotizaciones, las guarda y las aplica salvo la puesta a mano', async () => {
  const st = memoryStorage({ custom_rate_ARS: '1400' });
  const svc = fakeService();
  const r = await ExchangeRates.refresh({ storage: st, service: svc, now: 1000, fetchJson: async () => API });
  assert.strictEqual(r.status, 'updated');
  assert.ok(Math.abs(svc.currencyMap.UYU.rate - 1 / 41.7) < 1e-12);
  assert.ok(Math.abs(svc.currencyMap.EUR.rate - 1 / 0.935) < 1e-12);
  assert.strictEqual(svc.currencyMap.ARS.rate, 0.0008, 'la manual manda');
  assert.deepStrictEqual(ExchangeRates.info('UYU', st), { unitsPerUSD: 41.7, at: 1000 });
});

test('no vuelve a pedir antes de tiempo; si falla, quedan las guardadas', async () => {
  const st = memoryStorage();
  let calls = 0;
  const fetchJson = async () => { calls++; return API; };
  await ExchangeRates.refresh({ storage: st, service: fakeService(), now: 1000, fetchJson });
  assert.strictEqual((await ExchangeRates.refresh({ storage: st, service: fakeService(), now: 2000, fetchJson })).status, 'fresh');
  assert.strictEqual(calls, 1);
  const later = 1000 + ExchangeRates.MAX_AGE_MS + 1;
  const r = await ExchangeRates.refresh({ storage: st, service: fakeService(), now: later, fetchJson: async () => { throw new Error('sin red'); } });
  assert.strictEqual(r.status, 'error');
  assert.strictEqual(ExchangeRates.info('UYU', st).unitsPerUSD, 41.7);
  const bad = await ExchangeRates.refresh({ storage: st, service: fakeService(), now: later, fetchJson: async () => ({ result: 'error' }) });
  assert.strictEqual(bad.status, 'error');
});

test('borrar la manual vuelve a la del día, o al valor de fábrica si no hay', async () => {
  const st = memoryStorage({ custom_rate_UYU: '45', rate_UYU: '45', custom_uyu_rate: '45' });
  const svc = fakeService();
  ExchangeRates.clearManual('UYU', svc, st);
  assert.strictEqual(ExchangeRates.isManual('UYU', st), false);
  assert.strictEqual(svc.currencyMap.UYU.rate, 1 / 40);
  await ExchangeRates.refresh({ storage: st, service: svc, now: 1, fetchJson: async () => API });
  st.setItem('custom_rate_UYU', '45');
  ExchangeRates.clearManual('UYU', svc, st);
  assert.ok(Math.abs(svc.currencyMap.UYU.rate - 1 / 41.7) < 1e-12);
});

test('migración: la "manual" igual al valor de fábrica se borra; una distinta queda', () => {
  const st = memoryStorage({ custom_rate_UYU: '40', rate_UYU: '40', custom_rate_ARS: '1400' });
  ExchangeRates.migrateManual(fakeService(), st);
  assert.strictEqual(ExchangeRates.isManual('UYU', st), false);
  assert.strictEqual(ExchangeRates.isManual('ARS', st), true);
  st.setItem('custom_rate_UYU', '40');
  ExchangeRates.migrateManual(fakeService(), st);
  assert.strictEqual(ExchangeRates.isManual('UYU', st), true, 'solo una vez');
});
