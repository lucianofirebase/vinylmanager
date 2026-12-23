/** Cambios en la lista de deseos (sendApi): con un servidor viejo, que solo firma lecturas, no se manda nada ni se desconecta la cuenta. */
const { test } = require('node:test');
const assert = require('node:assert');
const { createDiscogsOAuth } = require('../discogs-match-extension/js/infrastructure/discogs-oauth.js');

const URL_WANT = 'https://api.discogs.com/users/yo/wants/5';
function setup(signed) {
  const box = { 'discogs_oauth': JSON.stringify({ session: 's', username: 'yo' }) };
  const calls = [];
  const oauth = createDiscogsOAuth({
    backendUrl: 'https://b.test', emit() {},
    storage: { getItem: k => box[k] ?? null, setItem(k, v) { box[k] = v; }, removeItem(k) { delete box[k]; } },
    fetchImpl: async (url, opts) => { calls.push([opts.method, String(url)]); return String(url).startsWith('https://b.test') ? new Response(JSON.stringify(signed)) : new Response('{}', { status: 201 }); }
  });
  return { oauth, calls, box };
}

test('servidor viejo: error "unsupported", sin pedido a Discogs y con la cuenta conectada', async () => {
  const { oauth, calls, box } = setup({ url: URL_WANT, authorization: 'x' });
  await assert.rejects(oauth.sendApi('PUT', URL_WANT), { code: 'unsupported' });
  assert.deepStrictEqual(calls, [['POST', 'https://b.test/oauth/sign']]);
  assert.ok(box['discogs_oauth']);
});

test('servidor nuevo: manda el pedido con ese método', async () => {
  const { oauth, calls } = setup({ url: URL_WANT, authorization: 'x', method: 'PUT' });
  assert.strictEqual((await oauth.sendApi('PUT', URL_WANT)).status, 201);
  assert.deepStrictEqual(calls[1], ['PUT', URL_WANT]);
});
