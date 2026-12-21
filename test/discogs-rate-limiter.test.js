const { test, describe } = require('node:test');
const assert = require('node:assert');
const { createDiscogsRateLimiter } = require('../discogs-match-extension/js/infrastructure/discogs-rate-limiter.js');

// Reloj y espera simulados: sleep avanza el reloj y registra cuánto se esperó.
function fakeClock() {
  let t = 1000000;
  const waits = [];
  return { now: () => t, sleep: async (ms) => { waits.push(ms); t += ms; }, advance: (ms) => { t += ms; }, waits };
}
const headers = (limit, remaining) => ({ get: (k) => ({ 'X-Discogs-Ratelimit': String(limit), 'X-Discogs-Ratelimit-Remaining': String(remaining) })[k] ?? null });

describe('limitador de pedidos a la API de Discogs', () => {
  test('sin encabezados conocidos no frena', async () => {
    const c = fakeClock();
    const rl = createDiscogsRateLimiter(c);
    for (let i = 0; i < 10; i++) assert.strictEqual(await rl.waitTurn(), 0);
    rl.noteResponse({ get: () => null }); // p. ej. la web, donde CORS no expone los encabezados
    assert.strictEqual(await rl.waitTurn(), 0);
    assert.deepStrictEqual(c.waits, []);
  });

  test('con lugar de sobra no espera; con pocos restantes espera ~1 s por lugar que falta', async () => {
    const c = fakeClock();
    const rl = createDiscogsRateLimiter(c);
    rl.noteResponse(headers(60, 30));
    assert.strictEqual(await rl.waitTurn(), 0);
    rl.noteResponse(headers(60, 2));      // reserva 3: faltan 2 lugares → 2 s
    assert.strictEqual(await rl.waitTurn(), 2000);
    rl.noteResponse(headers(60, 0));      // faltan 4 → 4 s
    assert.strictEqual(await rl.waitTurn(), 4000);
    assert.deepStrictEqual(c.waits, [2000, 4000]);
  });

  test('pedidos en paralelo no gastan el mismo lugar', async () => {
    const c = fakeClock();
    const rl = createDiscogsRateLimiter(c);
    rl.noteResponse(headers(60, 5));
    const waits = await Promise.all([rl.waitTurn(), rl.waitTurn(), rl.waitTurn(), rl.waitTurn()]);
    // El primero sale enseguida; los siguientes, de a uno por segundo (el ritmo al que Discogs libera la
    // ventana), aunque todavía queden lugares: no se acumulan sin esperar.
    assert.deepStrictEqual(waits, [0, 1000, 1000, 1000]);
  });

  test('con lugar de sobra igual espacia los pedidos: 70 seguidos no pasan de 60 por minuto', async () => {
    const c = fakeClock();
    const rl = createDiscogsRateLimiter(c);
    rl.noteResponse(headers(60, 59));
    const start = c.now();
    const sent = [];
    for (let i = 0; i < 70; i++) { await rl.waitTurn(); sent.push(c.now()); }
    const inFirstMinute = sent.filter(t => t - start < 60000).length;
    assert.ok(inFirstMinute <= 60, `${inFirstMinute} pedidos en el primer minuto`);
  });

  test('después de 60 s sin pedidos la ventana se vacía y no espera', async () => {
    const c = fakeClock();
    const rl = createDiscogsRateLimiter(c);
    rl.noteResponse(headers(60, 0));
    c.advance(61000);
    assert.strictEqual(await rl.waitTurn(), 0);
  });

  test('usa el límite que informa Discogs (no asume 60)', async () => {
    const c = fakeClock();
    const rl = createDiscogsRateLimiter(c);
    rl.noteResponse(headers(25, 3));      // sin token: 25 por minuto → 2,4 s por lugar
    assert.strictEqual(await rl.waitTurn(), 2400);
  });
});
