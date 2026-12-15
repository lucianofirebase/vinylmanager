const { test } = require('node:test');
const assert = require('node:assert');
const { parseMarketStats, fetchReleaseMarketStats } = require('../discogs-match-extension/js/infrastructure/discogs-market-stats.js');

test('parseMarketStats: copias, precio más bajo y bloqueo', () => {
  assert.deepStrictEqual(parseMarketStats('{"lowest_price":{"value":12.5,"currency":"USD"},"num_for_sale":7,"blocked_from_sale":false}'),
    { numForSale: 7, lowestPrice: { value: 12.5, currency: 'USD' }, blocked: false });
  // Sin copias o bloqueado, Discogs manda null en ambos campos.
  assert.deepStrictEqual(parseMarketStats({ lowest_price: null, num_for_sale: null, blocked_from_sale: true }),
    { numForSale: 0, lowestPrice: null, blocked: true });
});

test('fetchReleaseMarketStats: pide la moneda solo si la API la acepta', async () => {
  const urls = [];
  const fetchText = async (u) => { urls.push(u); return '{"num_for_sale":0}'; };
  await fetchReleaseMarketStats(249504, { currency: 'usd', fetchText });
  await fetchReleaseMarketStats(249504, { currency: 'UYU', fetchText });
  assert.deepStrictEqual(urls, [
    'https://api.discogs.com/marketplace/stats/249504?curr_abbr=USD',
    'https://api.discogs.com/marketplace/stats/249504'
  ]);
});
