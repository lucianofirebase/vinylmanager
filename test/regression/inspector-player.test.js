/**
 * La barra de pre-escucha y el detalle del disco suenan como un solo reproductor: el detalle sigue el tema que
 * venía sonando desde el mismo segundo, nunca suenan los dos, comparten el volumen y al cerrar sigue la barra.
 * YouTube se simula: cada iframe carga una página local que anota los comandos que le llegan.
 */
const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('barra y detalle: un solo reproductor', () => {
  let ctx;
  const BAR = '#preview-player iframe';
  const DETAIL = '#inspector-youtube-iframe';
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      const VIDEOS = {
        1: [{ uri: 'https://youtu.be/AAAAAAAAAA1', title: 'Uno' }, { uri: 'https://youtu.be/AAAAAAAAAA2', title: 'Dos' }, { uri: 'https://youtu.be/AAAAAAAAAA3', title: 'Tres' }],
        2: [{ uri: 'https://youtu.be/BBBBBBBBBB1', title: 'Otro' }],
        3: []
      };
      window.__wait = 0;
      window.getReleaseDetails = async (id) => { await new Promise(r => setTimeout(r, window.__wait)); return { videos: VIDEOS[id], tracklist: [] }; };
      window.showInspectorSalesHistory = () => {};
      window.buildYouTubeEmbedUrl = (id) => 'about:blank#' + id;
      window.__sent = { bar: [], detail: [] };
      state.wants = [1, 2, 3].map(id => ({ id, title: 'Disco ' + id, artist: 'Artista' }));
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  // Anota los comandos que recibe el iframe (about:blank es del mismo origen, así que se puede escuchar).
  const tap = (sel, key) => ctx.page.evaluate(([sel, key]) => {
    const f = document.querySelector(sel);
    f.contentWindow.postMessage = (raw) => { const m = JSON.parse(raw); if (m.func) window.__sent[key].push([m.func, ...m.args].join(':')); };
  }, [sel, key]);
  const say = (sel, info) => ctx.page.evaluate(([sel, info]) => {
    window.dispatchEvent(new MessageEvent('message', { source: document.querySelector(sel).contentWindow, data: JSON.stringify({ event: 'infoDelivery', info }) }));
  }, [sel, info]);
  const sent = (key) => ctx.page.evaluate((key) => window.__sent[key].splice(0), key);
  const src = (sel) => ctx.page.evaluate((sel) => (document.querySelector(sel).getAttribute('src') || '').split('#')[1] || '', sel);
  const barPlaying = () => ctx.page.evaluate(() => PreviewPlayer.now.playing);
  const openDetail = async (id) => {
    await ctx.page.evaluate((id) => { openQuickInspector(null, String(id)); }, id);
    await ctx.page.waitForTimeout(60);
    await tap(DETAIL, 'detail');
  };
  const closeDetail = () => ctx.page.evaluate(() => closeQuickInspector());

  // La barra queda sonando el tema 2 del disco 1, por el segundo 83, con volumen 35.
  beforeEach(async () => {
    await ctx.page.evaluate(async () => {
      closeQuickInspector();
      PreviewPlayer.stop();
      window.__wait = 0;
      PreviewPlayer.volume.set(35);
      PreviewPlayer.start({ releaseId: '1', title: 'Disco 1', artist: 'Artista', cover: '' });
      await new Promise(r => setTimeout(r, 40));
      PreviewPlayer.next();
      await new Promise(r => setTimeout(r, 40));
    });
    await tap(BAR, 'bar');
    await say(BAR, { playerState: 1, currentTime: 83.4, duration: 300 });
    await sent('bar'); await sent('detail');
  });

  test('el detalle sigue el mismo tema en el mismo segundo y volumen, y la barra se calla', async () => {
    await openDetail(1);
    assert.strictEqual(await src(DETAIL), 'AAAAAAAAAA2', 'el tema que sonaba, no el primero');
    assert.deepStrictEqual(await sent('bar'), ['pauseVideo']);
    assert.strictEqual(await barPlaying(), false);
    await say(DETAIL, { playerState: 3 });
    assert.deepStrictEqual(await sent('detail'), ['setVolume:35', 'unMute', 'seekTo:83:true']);
    const marked = await ctx.page.evaluate(() => [...document.querySelectorAll('#inspector-videos-list .border-prada-red')].map(b => b.dataset.videoId));
    assert.deepStrictEqual(marked, ['AAAAAAAAAA2']);
  });

  test('al cerrar sigue la barra por donde iba el detalle', async () => {
    await openDetail(1);
    await say(DETAIL, { playerState: 1, currentTime: 120.7 });
    await sent('bar');
    await closeDetail();
    assert.deepStrictEqual(await sent('bar'), ['seekTo:120:true', 'playVideo']);
    assert.strictEqual(await src(DETAIL), '');
    assert.strictEqual(await barPlaying(), true);
  });

  test('si en el detalle se eligió otro tema del disco, la barra sigue con ese', async () => {
    await openDetail(1);
    await ctx.page.evaluate(() => document.querySelector('#inspector-videos-list [data-video-id="AAAAAAAAAA3"]').click());
    await tap(DETAIL, 'detail');
    await say(DETAIL, { playerState: 1, currentTime: 42 });
    await closeDetail();
    assert.strictEqual(await src(BAR), 'AAAAAAAAAA3');
    await tap(BAR, 'bar'); await sent('bar');
    await say(BAR, { playerState: 1 });
    assert.deepStrictEqual(await sent('bar'), ['setVolume:35', 'unMute', 'seekTo:42:true']);
  });

  test('si se pausó en el detalle, al cerrar no se reanuda nada', async () => {
    await openDetail(1);
    await say(DETAIL, { playerState: 1, currentTime: 90 });
    await say(DETAIL, { playerState: 2 });
    await sent('bar');
    await closeDetail();
    assert.deepStrictEqual(await sent('bar'), []);
    assert.strictEqual(await barPlaying(), false);
  });

  test('otro disco: suena el del detalle y al cerrar vuelve el anterior donde estaba', async () => {
    await openDetail(2);
    assert.strictEqual(await src(DETAIL), 'BBBBBBBBBB1');
    assert.deepStrictEqual(await sent('bar'), ['pauseVideo']);
    await say(DETAIL, { playerState: 1, currentTime: 10 });
    assert.deepStrictEqual(await sent('detail'), ['setVolume:35', 'unMute'], 'arranca desde el principio');
    await closeDetail();
    assert.deepStrictEqual(await sent('bar'), ['playVideo']);
  });

  test('un disco sin videos no corta lo que venía sonando', async () => {
    await openDetail(3);
    await closeDetail();
    assert.deepStrictEqual(await sent('bar'), []);
    assert.strictEqual(await barPlaying(), true);
  });

  test('cerrar antes de que lleguen los datos no deja un video sonando escondido', async () => {
    await ctx.page.evaluate(async () => {
      window.__wait = 80;
      openQuickInspector(null, '2');
      closeQuickInspector();
      await new Promise(r => setTimeout(r, 160));
    });
    assert.strictEqual(await src(DETAIL), '');
    assert.strictEqual(await barPlaying(), true);
  });

  test('el volumen que se cambia en el video queda para la barra; el inicial de YouTube no pisa el tuyo', async () => {
    const level = () => ctx.page.evaluate(() => PreviewPlayer.volume.state);
    await openDetail(1);
    await say(DETAIL, { playerState: 1, volume: 100, muted: false });   // YouTube arranca con el suyo
    assert.deepStrictEqual(await level(), { level: 35, muted: false });
    await say(DETAIL, { volume: 35, muted: false });                    // confirmó el nuestro
    await sent('bar');
    await say(DETAIL, { volume: 60, muted: false });                    // lo cambió el usuario
    assert.deepStrictEqual(await level(), { level: 60, muted: false });
    assert.deepStrictEqual(await sent('bar'), ['setVolume:60', 'unMute']);
    await say(DETAIL, { muted: true });
    assert.deepStrictEqual(await level(), { level: 60, muted: true });
    assert.deepStrictEqual(await ctx.page.evaluate(() => JSON.parse(localStorage.getItem('previewPlayerVolume'))), { level: 60, muted: true });
  });

  test('un adelanto de Apple Music sigue en el detalle, con tu volumen, y vuelve a la barra', async () => {
    const r = await ctx.page.evaluate(async () => {
      const made = [];
      const RealAudio = window.Audio;
      window.Audio = function () {
        const h = {};
        const a = { volume: 1, muted: false, currentTime: 0, duration: 30, src: '', playing: false,
          addEventListener: (k, f) => { h[k] = f; }, getAttribute: () => a.src, removeAttribute: () => { a.src = ''; }, load() {},
          play() { a.playing = true; queueMicrotask(() => h.playing && h.playing()); return Promise.resolve(); }, pause() { a.playing = false; queueMicrotask(() => h.pause && h.pause()); } };
        a.tick = (s) => { a.currentTime = s; h.timeupdate(); };
        made.push(a);
        return a;
      };
      InspectorPlayer.open('9');
      PreviewPlayer.stop();
      const track = { audio: 'https://audio.test/a.m4a', title: 'A1 Tema' };
      const realTracks = ReleaseTracks.tracksFromRelease;
      ReleaseTracks.tracksFromRelease = () => [track];
      PreviewPlayer.start({ releaseId: '9', title: 'Disco 9', artist: 'Artista', cover: '' });
      await new Promise(r => setTimeout(r, 40));
      ReleaseTracks.tracksFromRelease = realTracks;
      made[0].tick(12);
      InspectorPlayer.autoplay([], '');
      await new Promise(r => setTimeout(r, 10));
      const opened = { bar: made[0].playing, detail: made[1].playing, at: made[1].currentTime, volume: made[1].volume, src: made[1].src };
      made[1].tick(20);
      InspectorPlayer.close();
      await new Promise(r => setTimeout(r, 10));
      const closed = { bar: made[0].playing, at: made[0].currentTime, detail: made[1].playing };
      PreviewPlayer.stop();
      window.Audio = RealAudio;
      return { opened, closed };
    });
    assert.deepStrictEqual(r.opened, { bar: false, detail: true, at: 12, volume: 0.35, src: 'https://audio.test/a.m4a' });
    assert.deepStrictEqual(r.closed, { bar: true, at: 20, detail: false });
  });
});
