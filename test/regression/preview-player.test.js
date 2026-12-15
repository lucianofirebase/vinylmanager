/**
 * Pre-escucha, disco por disco: el ▶ de un disco arma la barra con sus videos de Discogs (sin abrir el
 * inspector de la fila); el botón de lista despliega los temas de ese disco; al terminar el último tema
 * se detiene (no pasa a otro disco); las tiendas no tienen "escuchar todo"; Mi colección tiene ▶.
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
        1: [{ uri: 'https://www.youtube.com/watch?v=AAAAAAAAAA1', title: 'A1 Exprés' }, { uri: 'https://youtu.be/AAAAAAAAAA2', title: 'A2 Dónde Estay' },
          { uri: 'https://youtu.be/AAAAAAAAAA3', title: 'B1 <Zephyr>' }],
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
      disc: PreviewPlayer.disc && PreviewPlayer.disc.releaseId,
      count: bar.querySelector('.preview-player__count').textContent,
      list: [...bar.querySelectorAll('.preview-player__queue-list li')].map(li =>
        (li.classList.contains('is-current') ? '▶ ' : '') + (li.classList.contains('is-failed') ? '✗ ' : '') +
          (li.querySelector('.preview-player__queue-title') || li).textContent.trim()),
      open: !bar.querySelector('.preview-player__queue').hidden,
      expanded: bar.querySelector('.preview-player__queue-btn').getAttribute('aria-expanded')
    } : null;
  });
  const youtube = (data) => ctx.page.evaluate((data) => {
    const frame = document.querySelector('#preview-player iframe');
    window.dispatchEvent(new MessageEvent('message', { source: frame.contentWindow, data: JSON.stringify(data) }));
  }, data);
  const srcMatches = (re, timeout = 4000) => ctx.page.waitForFunction((re) => new RegExp(re).test(document.querySelector('#preview-player iframe')?.src || ''), re, { timeout });

  test('las tiendas no tienen "escuchar todo": se escucha disco por disco', async () => {
    const r = await ctx.page.evaluate(() => ({
      lot: document.querySelectorAll('[data-preview-seller], .preview-lot-btn').length,
      rows: document.querySelectorAll('.seller-listing-row [data-preview-release]').length
    }));
    assert.strictEqual(r.lot, 0);
    assert.ok(r.rows >= 3);
  });

  test('▶ de un disco: barra con su primer tema, sin abrir el inspector', async () => {
    await ctx.page.click('.seller-listing-row [data-preview-release="1"]');
    await srcMatches('AAAAAAAAAA1');
    const s = await snapshot();
    assert.strictEqual(s.title, 'A1 Exprés');
    assert.strictEqual(s.meta, 'Artista 1 — Disco 1 · tema 1 de 3');
    assert.match(s.src, /^https:\/\/www\.youtube-nocookie\.com\/embed\/AAAAAAAAAA1\?autoplay=1&enablejsapi=1/);
    assert.strictEqual(s.disc, '1');
    assert.strictEqual(await ctx.page.evaluate(() => window.__inspected), 0, 'el click no abre además el inspector');
    assert.strictEqual(await ctx.page.evaluate(() => document.body.classList.contains('has-preview-player')), true);
  });

  test('la lista es de temas del disco (no de discos) y se despliega y pliega', async () => {
    let s = await snapshot();
    assert.strictEqual(s.open, false, 'arranca plegada');
    assert.strictEqual(s.count, '3');
    assert.deepStrictEqual(s.list, ['▶ A1 Exprés', 'A2 Dónde Estay', 'B1 <Zephyr>'], 'temas, con el título escapado');
    await ctx.page.click('#preview-player .preview-player__queue-btn');
    s = await snapshot();
    assert.deepStrictEqual([s.open, s.expanded], [true, 'true']);
    await ctx.page.click('#preview-player .preview-player__queue-head [data-pp="queue"]');
    s = await snapshot();
    assert.deepStrictEqual([s.open, s.expanded], [false, 'false']);
  });

  test('fin del tema pasa al siguiente del mismo disco; elegir un tema de la lista lo reproduce', async () => {
    await youtube({ event: 'infoDelivery', info: { playerState: 0 } });
    await srcMatches('AAAAAAAAAA2');
    assert.strictEqual((await snapshot()).meta, 'Artista 1 — Disco 1 · tema 2 de 3');
    await ctx.page.click('#preview-player .preview-player__queue-btn');
    await ctx.page.click('#preview-player [data-pp-jump="2"]');
    await srcMatches('AAAAAAAAAA3');
    const s = await snapshot();
    assert.deepStrictEqual(s.list, ['A1 Exprés', 'A2 Dónde Estay', '▶ B1 <Zephyr>']);
  });

  test('al terminar el último tema se detiene en el disco (no pasa a otro)', async () => {
    await youtube({ event: 'infoDelivery', info: { playerState: 0 } });
    await ctx.page.waitForTimeout(150);
    const s = await snapshot();
    assert.strictEqual(s.disc, '1');
    assert.match(s.src, /AAAAAAAAAA3/);
    assert.strictEqual(s.meta, 'Fin del disco');
    assert.strictEqual(await ctx.page.getAttribute('#preview-player [data-pp="toggle"]', 'aria-label'), 'Reproducir');
    await ctx.page.click('#preview-player [data-pp="next"]');   // "siguiente" en el último tema tampoco cambia de disco
    assert.strictEqual((await snapshot()).disc, '1');
  });

  test('un disco sin videos lo avisa y no salta a otro', async () => {
    await ctx.page.click('.seller-listing-row [data-preview-release="2"]');
    await ctx.page.waitForFunction(() => /no tiene audio/.test(document.querySelector('.preview-player__meta').textContent));
    const s = await snapshot();
    assert.strictEqual(s.disc, '2');
    assert.deepStrictEqual(s.list, ['Sin temas con audio']);
    await ctx.page.waitForTimeout(1500);
    assert.strictEqual((await snapshot()).disc, '2');
  });

  test('los temas de un disco se piden una sola vez; cerrar quita la barra', async () => {
    await ctx.page.click('.seller-listing-row [data-preview-release="1"]');
    await srcMatches('AAAAAAAAAA1');
    assert.strictEqual(await ctx.page.evaluate(() => window.__detailCalls.filter(id => id === '1').length), 1);
    await ctx.page.click('#preview-player [data-pp="close"]');
    assert.strictEqual(await snapshot(), null);
    assert.strictEqual(await ctx.page.evaluate(() => document.body.classList.contains('has-preview-player')), false);
  });

  test('durante un escaneo: se cierra al empezar, ▶ avisa sin abrirla y vuelve al terminar', async () => {
    await ctx.page.click('.seller-listing-row [data-preview-release="1"]');
    await srcMatches('AAAAAAAAAA1');
    const r = await ctx.page.evaluate(async () => {
      const toasts = [];
      const origToast = window.showToast;
      window.showToast = (msg) => toasts.push(msg);
      state.isScanning = true;                       // como lo hacen startMarketplaceScan / rescanReleases
      const closed = !document.getElementById('preview-player');
      const locked = document.body.classList.contains('preview-locked');
      document.querySelector('.seller-listing-row [data-preview-release="3"]').click();
      await new Promise(r => setTimeout(r, 50));
      const openedWhileScanning = Boolean(document.getElementById('preview-player'));
      const inspectedWhileScanning = window.__inspected;
      state.isScanning = false;
      const unlocked = !document.body.classList.contains('preview-locked');
      document.querySelector('.seller-listing-row [data-preview-release="3"]').click();
      await new Promise(r => setTimeout(r, 50));
      const openedAfter = Boolean(document.getElementById('preview-player'));
      window.showToast = origToast;
      PreviewPlayer.stop();
      return { closed, locked, openedWhileScanning, inspectedWhileScanning, toasts, unlocked, openedAfter };
    });
    assert.strictEqual(r.closed, true, 'al empezar el escaneo se cierra');
    assert.strictEqual(r.locked, true);
    assert.strictEqual(r.openedWhileScanning, false);
    assert.strictEqual(r.inspectedWhileScanning, 0, 'el ▶ bloqueado tampoco abre el inspector de la fila');
    assert.deepStrictEqual(r.toasts, ['La pre-escucha no está disponible mientras se escanea. Esperá a que termine.']);
    assert.strictEqual(r.unlocked, true);
    assert.strictEqual(r.openedAfter, true, 'al terminar el escaneo vuelve a funcionar');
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

  test('errores de YouTube: avisa, pasa al tema siguiente, marca el fallado y a los 3 seguidos frena', async () => {
    await ctx.page.click('.seller-listing-row [data-preview-release="1"]');
    await srcMatches('AAAAAAAAAA1');
    await youtube({ event: 'onError', info: 153 });
    assert.match((await snapshot()).meta, /^Tema no disponible: YouTube no acepta reproducirlo desde acá \(código 153\) · siguiente…$/);
    await srcMatches('AAAAAAAAAA2');
    assert.deepStrictEqual((await snapshot()).list, ['✗ A1 Exprés', '▶ A2 Dónde Estay', 'B1 <Zephyr>']);
    await youtube({ event: 'onError', info: 153 });
    await srcMatches('AAAAAAAAAA3', 6000);
    await youtube({ event: 'onError', info: 153 });
    await ctx.page.waitForTimeout(1800);
    const s = await snapshot();
    assert.match(s.meta, /Frenado tras 3 errores seguidos/);
    assert.match(s.src, /AAAAAAAAAA3/, 'se queda en el tercero en vez de seguir salteando');
    await ctx.page.click('#preview-player [data-pp="close"]');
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
      PreviewPlayer.start({ releaseId: '999', title: 'Enough EP', artist: 'Montei', cover: '' });
      await new Promise(r => setTimeout(r, 100));
      const item = PreviewPlayer.disc;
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
