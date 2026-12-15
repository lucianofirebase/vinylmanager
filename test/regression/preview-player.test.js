/**
 * Pre-escucha: el ▶ de cada disco de una tienda arma la barra con los videos de Discogs del disco,
 * sin abrir el inspector de la fila; "Escuchar" de la tienda encola todo el lote; un disco sin
 * videos se saltea; el fin de un tema (mensaje de YouTube) pasa al siguiente; Mi colección tiene ▶.
 * Discogs (getReleaseDetails) y YouTube (mensajes) se simulan: sin red.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

describe('pre-escucha', () => {
  let ctx;
  before(async () => {
    ctx = await openDashboard({ mode: 'extension' });
    await ctx.page.evaluate(() => {
      const VIDEOS = {
        1: [{ uri: 'https://www.youtube.com/watch?v=AAAAAAAAAA1', title: 'A1 Exprés' }, { uri: 'https://youtu.be/AAAAAAAAAA2', title: 'A2 Dónde Estay' }],
        2: [],
        3: [{ uri: 'https://www.youtube.com/watch?v=CCCCCCCCCC1', title: 'B1 Zephyr' }]
      };
      window.__detailCalls = [];
      window.getReleaseDetails = async (id) => { window.__detailCalls.push(String(id)); return { videos: VIDEOS[id] || [] }; };
      window.__inspected = 0;
      window.openQuickInspector = () => { window.__inspected++; };
      const L = (releaseId) => ({ releaseId, sellerName: 'jeff', shipsFrom: 'France', currency: 'EUR', priceVal: 20, shippingVal: 8,
        mediaCondition: 'M', sleeveCondition: 'M', rating: 100, ratingCount: 10, thresholds: {}, listingId: 'l' + releaseId });
      state.wants = [1, 2, 3].map(id => ({ id, title: 'Disco ' + id, artist: 'Artista ' + id }));
      state.allListings = [L(1), L(2), L(3)];
      groupListingsBySeller();
      navigateToView('results-sellers', false);
      switchTab('sellers');
      renderResults();
      expandSellerCard('jeff');
    });
  });
  after(async () => { if (ctx) await ctx.close(); });

  const snapshot = () => ctx.page.evaluate(() => {
    const bar = document.getElementById('preview-player');
    return bar ? {
      title: bar.querySelector('.preview-player__title').textContent,
      meta: bar.querySelector('.preview-player__meta').textContent,
      src: bar.querySelector('iframe').getAttribute('src') || '',
      queue: PreviewPlayer.queue.map(q => q.releaseId),
      index: PreviewPlayer.index
    } : null;
  });

  test('▶ de un disco: barra con su primer tema, sin abrir el inspector', async () => {
    await ctx.page.click('.seller-listing-row [data-preview-release="1"]');
    await ctx.page.waitForFunction(() => /AAAAAAAAAA1/.test(document.querySelector('#preview-player iframe')?.src || ''));
    const s = await snapshot();
    assert.strictEqual(s.title, 'A1 Exprés');
    assert.strictEqual(s.meta, 'Artista 1 — Disco 1 · tema 1 de 2');
    assert.match(s.src, /^https:\/\/www\.youtube-nocookie\.com\/embed\/AAAAAAAAAA1\?autoplay=1&enablejsapi=1/);
    assert.deepStrictEqual(s.queue, ['1']);
    assert.strictEqual(await ctx.page.evaluate(() => window.__inspected), 0, 'el click no abre además el inspector');
    assert.strictEqual(await ctx.page.evaluate(() => document.body.classList.contains('has-preview-player')), true);
  });

  test('fin del tema (mensaje de YouTube) pasa al siguiente', async () => {
    await ctx.page.evaluate(() => {
      const frame = document.querySelector('#preview-player iframe');
      window.dispatchEvent(new MessageEvent('message', { source: frame.contentWindow, data: JSON.stringify({ event: 'infoDelivery', info: { playerState: 0 } }) }));
    });
    await ctx.page.waitForFunction(() => /AAAAAAAAAA2/.test(document.querySelector('#preview-player iframe').src));
    assert.strictEqual((await snapshot()).meta, 'Artista 1 — Disco 1 · tema 2 de 2');
  });

  test('"Escuchar" de la tienda encola el lote y saltea el disco sin audio', async () => {
    await ctx.page.click('[data-preview-seller="jeff"]');
    await ctx.page.waitForFunction(() => /AAAAAAAAAA1/.test(document.querySelector('#preview-player iframe').src));
    assert.deepStrictEqual((await snapshot()).queue, ['1', '2', '3']);
    await ctx.page.click('#preview-player [data-pp="next"]');   // tema 2 del disco 1
    await ctx.page.click('#preview-player [data-pp="next"]');   // disco 2: sin videos → se saltea al 3
    await ctx.page.waitForFunction(() => /CCCCCCCCCC1/.test(document.querySelector('#preview-player iframe').src), null, { timeout: 4000 });
    const s = await snapshot();
    assert.strictEqual(s.index, 2);
    assert.strictEqual(await ctx.page.evaluate(() => document.querySelector('#preview-player .is-failed .preview-player__queue-title').textContent), 'Artista 2 — Disco 2');
    assert.strictEqual(await ctx.page.evaluate(() => window.__detailCalls.filter(id => id === '1').length), 1, 'los videos de un disco se piden una sola vez');
  });

  test('cerrar quita la barra', async () => {
    await ctx.page.click('#preview-player [data-pp="close"]');
    assert.strictEqual(await snapshot(), null);
    assert.strictEqual(await ctx.page.evaluate(() => document.body.classList.contains('has-preview-player')), false);
  });

  test('Mi colección tiene ▶ en cada disco con id de Discogs', async () => {
    const n = await ctx.page.evaluate(() => {
      const card = createCollectionVinylCard({ id: 77, title: 'Comprado', artist: 'X', image: '' }, 0);
      return card.querySelectorAll('[data-preview-release="77"]').length;
    });
    assert.strictEqual(n, 1);
  });

  test('en la extensión el video pasa por el puente de GitHub Pages (YouTube rechaza chrome-extension:// con error 153)', async () => {
    const urls = await ctx.page.evaluate(() => ({
      ext: buildYouTubeEmbedUrl('AAAAAAAAAA1', 'chrome-extension:'),
      web: buildYouTubeEmbedUrl('AAAAAAAAAA1', 'https:')
    }));
    assert.strictEqual(urls.ext, 'https://lucianofirebase.github.io/vinylmanager/discogs-match-extension/yt-relay.html?v=AAAAAAAAAA1');
    assert.match(urls.web, /^https:\/\/www\.youtube-nocookie\.com\/embed\/AAAAAAAAAA1\?autoplay=1&enablejsapi=1/);
  });

  test('errores de YouTube: avisa, pasa al siguiente y a los 3 seguidos frena (no saltea todo en silencio)', async () => {
    await ctx.page.click('[data-preview-seller="jeff"]');
    await ctx.page.waitForFunction(() => /AAAAAAAAAA1/.test(document.querySelector('#preview-player iframe').src));
    const fail = (code) => ctx.page.evaluate((code) => {
      const frame = document.querySelector('#preview-player iframe');
      window.dispatchEvent(new MessageEvent('message', { source: frame.contentWindow, data: JSON.stringify({ event: 'onError', info: code }) }));
    }, code);
    await fail(153);
    assert.match((await snapshot()).meta, /^Tema no disponible: YouTube no acepta reproducirlo desde acá \(código 153\) · siguiente…$/);
    await ctx.page.waitForFunction(() => /AAAAAAAAAA2/.test(document.querySelector('#preview-player iframe').src), null, { timeout: 4000 });
    await fail(153);
    await ctx.page.waitForFunction(() => /CCCCCCCCCC1/.test(document.querySelector('#preview-player iframe').src), null, { timeout: 6000 });
    await fail(153);
    await ctx.page.waitForTimeout(1800);
    const s = await snapshot();
    assert.match(s.meta, /Frenado tras 3 errores seguidos/);
    assert.match(s.src, /CCCCCCCCCC1/, 'se queda en el tercero en vez de seguir salteando');
  });

  test('saltea los videos que Discogs marca como no embebibles y nombra el tema con su posición', async () => {
    const r = await ctx.page.evaluate(async () => {
      window.getReleaseDetails = async () => ({
        tracklist: [{ position: 'A1', title: 'Exprés' }, { position: 'B2', title: 'Enough' }, { position: 'B1', title: 'No' }],
        videos: [
          { uri: 'https://youtu.be/XXXXXXXXXX1', title: 'Montei - Bloqueado', embed: false },
          { uri: 'https://youtu.be/XXXXXXXXXX2', title: 'Montei - Expres (Original Mix)', embed: true },
          { uri: 'https://youtu.be/XXXXXXXXXX3', title: 'Montei – Enough [PRYM007]' },
          { uri: 'https://youtu.be/XXXXXXXXXX4', title: 'Video sin tema reconocible' }
        ]
      });
      PreviewPlayer.start([{ releaseId: '999', title: 'Enough EP', artist: 'Montei', cover: '' }]);
      await new Promise(r => setTimeout(r, 100));
      const item = PreviewPlayer.queue[0];
      const out = { tracks: item.tracks, title: document.querySelector('.preview-player__title').textContent };
      PreviewPlayer.stop();
      return out;
    });
    assert.deepStrictEqual(r.tracks, [
      { id: 'XXXXXXXXXX2', title: 'A1 Exprés' },
      { id: 'XXXXXXXXXX3', title: 'B2 Enough' },
      { id: 'XXXXXXXXXX4', title: 'Video sin tema reconocible' }
    ]);
    assert.strictEqual(r.title, 'A1 Exprés');
  });

  test('volumen: barra, silencio y teclado mandan el comando a YouTube y se recuerdan', async () => {
    const r = await ctx.page.evaluate(async () => {
      // El iframe es de otro origen: se prueba el control con un reproductor simulado.
      localStorage.removeItem('previewPlayerVolume');
      const sent = [];
      const vol = createPreviewVolume((func, args = []) => sent.push(func + (args.length ? ':' + args.join(',') : '')));
      const host = document.createElement('div');
      host.innerHTML = vol.markup;
      host.style.cssText = 'position:fixed;top:0;left:0;width:300px';
      document.body.appendChild(host);
      vol.mount(host);
      const initial = host.querySelector('[data-pp-vol="slider"]').getAttribute('aria-valuetext');
      const slider = host.querySelector('[data-pp-vol="slider"]');
      const rect = slider.getBoundingClientRect();
      slider.dispatchEvent(new PointerEvent('pointerdown', { clientX: rect.left + rect.width * 0.4, pointerId: 1, bubbles: true }));
      slider.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, bubbles: true }));
      const afterClick = sent.splice(0);
      slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      const afterKey = sent.splice(0);
      host.querySelector('[data-pp-vol="mute"]').click();
      const afterMute = sent.splice(0);
      const icon = host.querySelector('[data-pp-vol="mute"]').textContent.trim();
      const stored = JSON.parse(localStorage.getItem('previewPlayerVolume'));
      vol.toggleMute();
      const unmuted = sent.splice(0);
      host.remove();
      localStorage.removeItem('previewPlayerVolume');
      return { initial, unmuted, playerHasVolume: typeof PreviewPlayer.volume.apply === 'function', afterClick, afterKey, afterMute, icon, stored, value: slider.getAttribute('aria-valuetext') };
    });
    assert.deepStrictEqual(r.afterClick, ['setVolume:40', 'unMute']);
    assert.deepStrictEqual(r.afterKey, ['setVolume:45', 'unMute']);
    assert.deepStrictEqual(r.afterMute, ['setVolume:45', 'mute']);
    assert.strictEqual(r.icon, 'volume_off');
    assert.deepStrictEqual(r.stored, { level: 45, muted: true });
    assert.strictEqual(r.initial, '80%');            // de fábrica
    assert.deepStrictEqual(r.unmuted, ['setVolume:45', 'unMute']);
    assert.ok(r.playerHasVolume);
  });
});
