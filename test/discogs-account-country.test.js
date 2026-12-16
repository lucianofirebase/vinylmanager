const { test } = require('node:test');
const assert = require('node:assert');
const DiscogsParser = require('../discogs-match-extension/js/domain/discogs-parser.js');
global.DiscogsParser = DiscogsParser;
const AccountCountry = require('../discogs-match-extension/js/infrastructure/discogs-account-country.js');

// Fragmento sintético con la forma de la configuración que trae una página de venta de Discogs.
const PAGE = '<script>window.__cfg = {"countryName":"Brazil","username":"x","buyer_shipping_country":"Argentina","addToCartUrl":"/cart"};</script>';
const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('lee el país de envío de la cuenta, no el país de la conexión (countryName)', () => {
  assert.strictEqual(DiscogsParser.accountShippingCountry(PAGE), 'Argentina');
  assert.strictEqual(DiscogsParser.accountShippingCountry('{"buyer_shipping_country":"United States"}'), 'United States');
});

test('sin sesión o con texto raro no inventa país', () => {
  assert.strictEqual(DiscogsParser.accountShippingCountry('<html>login</html>'), null);
  assert.strictEqual(DiscogsParser.accountShippingCountry('{"buyer_shipping_country":""}'), null);
  assert.strictEqual(DiscogsParser.accountShippingCountry('{"buyer_shipping_country":"<img src=x>"}'), null);
  assert.strictEqual(DiscogsParser.accountShippingCountry(null), null);
});

test('detect pide la página de venta del disco y guarda el país', async () => {
  const storage = memory();
  const asked = [];
  const country = await AccountCountry.detect({ releaseId: 42, storage, fetchText: async u => { asked.push(u); return PAGE; } });
  assert.strictEqual(country, 'Argentina');
  assert.deepStrictEqual(asked, ['https://www.discogs.com/sell/release/42?limit=25']);
  assert.strictEqual(AccountCountry.remembered({ storage }), 'Argentina');
});

test('si el pedido falla o no hay disco, usa el país guardado', async () => {
  const storage = memory();
  storage.setItem(AccountCountry.STORAGE_KEY, 'Uruguay');
  assert.strictEqual(await AccountCountry.detect({ releaseId: 1, storage, fetchText: async () => { throw new Error('red'); } }), 'Uruguay');
  assert.strictEqual(await AccountCountry.detect({ storage, fetchText: async () => PAGE }), 'Uruguay');
  assert.strictEqual(await AccountCountry.detect({ releaseId: 1, storage, fetchText: async () => '<html>login</html>' }), 'Uruguay');
});
