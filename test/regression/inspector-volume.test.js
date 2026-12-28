/**
 * El detalle de un disco tiene su propia barra de volumen debajo del video: la de YouTube aparece solo al pasar el mouse
 * y en ese recuadro es muy chica. Es el mismo volumen que el de la barra de pre-escucha. YouTube se simula: sin red.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('volumen en el detalle de un disco', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.setViewportSize({ width: 1280, height: 900 });
    await ctx.page.evaluate(() => {
      window.getReleaseDetails = async (id) => ({ videos: id === '2' ? [] : [{ uri: 'https://youtu.be/AAAAAAAAAA1', title: 'Uno' }], tracklist: [] });
      window.showInspectorSalesHistory = () => {};
      window.buildYouTubeEmbedUrl = (id) => 'about:blank#' + id;
      window.sent = [];
      state.wants = [1, 2].map(id => ({ id, title: 'Disco ' + id, artist: 'Artista' }));
      PreviewPlayer.volume.set(80);
      window.detail = () => {
        const box = document.getElementById('inspector-volume');
        const slider = box && box.querySelector('[role="slider"]');
        return { shown: Boolean(slider && slider.offsetParent), now: slider && slider.getAttribute('aria-valuenow'), icon: box && box.querySelector('.material-symbols-outlined')?.textContent };
      };
    });
    await open('1');
  });
  after(async () => { if (ctx) await ctx.close(); });

  const open = async (id) => {
    await ctx.page.evaluate((id) => { closeQuickInspector(); openQuickInspector(null, id); }, id);
    await ctx.page.waitForTimeout(80);
    await ctx.page.evaluate(() => {
      document.getElementById('inspector-youtube-iframe').contentWindow.postMessage = (raw) => { const m = JSON.parse(raw); if (m.func) sent.push([m.func, ...m.args].join(':')); };
    });
  };
  const say = (info) => ctx.page.evaluate((info) => window.dispatchEvent(new MessageEvent('message',
    { source: document.getElementById('inspector-youtube-iframe').contentWindow, data: JSON.stringify({ event: 'infoDelivery', info }) })), info);
  const SLIDER = '#inspector-volume [role="slider"]';

  test('se ve sin pasar el mouse por el video, y se arrastra con lugar de sobra', async () => {
    const video = await ctx.page.locator('#inspector-youtube-iframe').boundingBox();
    const box = await ctx.page.locator(SLIDER).boundingBox();
    assert.ok(box.y >= video.y + video.height, 'debajo del video');
    assert.ok(box.width >= video.width * 0.7, 'ancha: ' + box.width);
    const y = box.y + box.height / 2;
    await ctx.page.evaluate(() => sent.splice(0));
    // Se agarra 15 px más abajo de la línea: igual responde.
    await ctx.page.mouse.move(box.x + box.width * 0.8, y + 15);
    await ctx.page.mouse.down();
    await ctx.page.mouse.move(box.x + box.width * 0.2, y - 60, { steps: 6 }); // pasa por encima del video
    await ctx.page.mouse.up();
    const r = await ctx.page.evaluate(() => ({ sent: sent.slice(-2), level: PreviewPlayer.volume.state.level, now: detail().now }));
    assert.deepStrictEqual(r, { sent: ['setVolume:20', 'unMute'], level: 20, now: '20' });
  });

  test('silencio y teclado', async () => {
    await ctx.page.click('#inspector-volume button');
    assert.deepStrictEqual(await ctx.page.evaluate(() => [sent.at(-1), detail().icon, detail().now]), ['mute', 'volume_off', '0']);
    await ctx.page.click('#inspector-volume button');
    await ctx.page.focus(SLIDER);
    await ctx.page.keyboard.press('ArrowLeft');
    assert.deepStrictEqual(await ctx.page.evaluate(() => [...sent.slice(-2), detail().now]), ['setVolume:15', 'unMute', '15']);
  });

  test('lo que cambies en el video o en la barra también se ve acá', async () => {
    await say({ playerState: 1, volume: 15, muted: false }); // YouTube confirma el nuestro
    await say({ volume: 60, muted: false });
    assert.strictEqual(await ctx.page.evaluate(() => detail().now), '60');
    await ctx.page.evaluate(() => PreviewPlayer.volume.set(35));
    assert.strictEqual(await ctx.page.evaluate(() => detail().now), '35');
  });

  test('en una pantalla chica también está', async () => {
    await ctx.page.setViewportSize({ width: 375, height: 800 });
    assert.strictEqual(await ctx.page.evaluate(() => detail().shown), true);
    await ctx.page.setViewportSize({ width: 1280, height: 900 });
  });

  test('si el disco no tiene nada para escuchar, no aparece', async () => {
    await open('2');
    assert.strictEqual(await ctx.page.evaluate(() => detail().shown), false);
    await open('1');
    assert.strictEqual(await ctx.page.evaluate(() => detail().shown), true);
  });
});
