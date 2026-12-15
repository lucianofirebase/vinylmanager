/**
 * Pre-escucha cuando no hay nada para escuchar (js/ui/preview-empty.js): disco sin videos, temas sin
 * video, videos que YouTube no deja reproducir, video que no carga, error de Discogs y sin conexión.
 * En cada caso: qué pasó en una frase, sin controles de reproducción a la vista y con salidas útiles
 * (buscar en YouTube / abrir en Discogs, en pestaña nueva). Discogs y YouTube se simulan: sin red.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { openDashboard } = require('../helpers/load-dashboard');

const ITEM = { title: 'Enough EP', artist: 'Montei', cover: '' };

describe('pre-escucha: estados vacíos', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension', settleMs: 600 }); });
  after(async () => { if (ctx) await ctx.close(); });

  // Arranca un disco con la respuesta de Discogs dada (null = Discogs no respondió).
  // keep: no cerrar la barra antes (como cuando se toca ▶ de otro disco con uno sonando).
  const play = (releaseId, data, keep = false) => ctx.page.evaluate(async ({ releaseId, data, item, keep }) => {
    window.__calls = 0;
    window.getReleaseDetails = async () => { window.__calls++; return data; };
    if (!keep) PreviewPlayer.stop();
    PreviewPlayer.start({ ...item, releaseId });
    await new Promise(r => setTimeout(r, 80));
  }, { releaseId, data, item: ITEM, keep });

  const ytError = (code) => ctx.page.evaluate((code) => {
    const frame = document.querySelector('#preview-player iframe');
    window.dispatchEvent(new MessageEvent('message', { source: frame.contentWindow, data: JSON.stringify({ event: 'onError', info: code }) }));
  }, code);

  const view = () => ctx.page.evaluate(() => {
    const bar = document.getElementById('preview-player');
    const shown = (sel) => { const el = bar.querySelector(sel); return Boolean(el && el.getClientRects().length); };
    return {
      state: bar.dataset.state || '',
      reason: bar.dataset.reason || '',
      title: bar.querySelector('.preview-player__title').textContent,
      meta: bar.querySelector('.preview-player__meta').textContent,
      controls: shown('.preview-player__controls'),
      progress: shown('.preview-player__progress'),
      volume: shown('.preview-player__volume'),
      queueBtn: shown('.preview-player__queue-btn'),
      icon: shown('.preview-player__empty-icon'),
      src: bar.querySelector('iframe').getAttribute('src') || '',
      actions: [...bar.querySelectorAll('.preview-player__actions > *')].filter(a => a.getClientRects().length).map(a => ({
        text: (() => { const c = a.cloneNode(true); c.querySelectorAll('.material-symbols-outlined').forEach(i => i.remove()); return c.textContent.trim().replace(/\s+/g, ' '); })(), // sin el nombre del ícono
        href: a.getAttribute('href') || '', target: a.getAttribute('target') || '', rel: a.getAttribute('rel') || ''
      })),
      list: [...bar.querySelectorAll('.preview-player__queue-list li')].map(li => ({
        text: (li.querySelector('.preview-player__queue-title') || li).textContent.trim(),
        clickable: Boolean(li.querySelector('button:not([disabled])'))
      }))
    };
  });

  const EXITS = [
    { text: 'Buscar en YouTube', href: 'https://www.youtube.com/results?search_query=Montei%20Enough%20EP', target: '_blank', rel: 'noopener noreferrer' },
    { text: 'Ver en Discogs', href: 'https://www.discogs.com/release/101', target: '_blank', rel: 'noopener noreferrer' }
  ];
  const exitsFor = (id) => EXITS.map(e => ({ ...e, href: e.href.replace('101', id) }));

  test('disco sin videos: lo dice, sin controles muertos, con salidas a YouTube y Discogs', async () => {
    await play('101', { tracklist: [{ position: 'A1', title: 'Exprés' }], videos: [] });
    const v = await view();
    assert.deepStrictEqual([v.state, v.reason], ['empty', 'no-videos']);
    assert.strictEqual(v.title, 'Montei — Enough EP');
    assert.strictEqual(v.meta, 'Este disco no tiene videos para escuchar en Discogs.');
    assert.deepStrictEqual([v.controls, v.progress, v.volume, v.queueBtn], [false, false, false, false], 'sin play/progreso/volumen/lista');
    assert.strictEqual(v.icon, true);
    assert.deepStrictEqual(v.actions, exitsFor('101'));
  });

  test('cambiar a un disco sin videos corta el video del disco anterior', async () => {
    await play('150', { videos: [{ uri: 'https://youtu.be/AAAAAAAAAA1', title: 'Uno' }] });
    assert.match((await view()).src, /AAAAAAAAAA1/);
    await play('151', { videos: [] }, true);
    assert.strictEqual((await view()).src, 'about:blank');
  });

  test('temas sin video: aparecen aparte, como no disponibles y sin poder elegirse', async () => {
    await play('102', {
      tracklist: [{ position: 'A1', title: 'Exprés' }, { position: 'A2', title: 'Dónde Estay' }, { position: 'B1', title: 'Zephyr' }],
      videos: [{ uri: 'https://youtu.be/AAAAAAAAAA1', title: 'Montei - Exprés' }, { uri: 'https://youtu.be/AAAAAAAAAA3', title: 'Montei - Zephyr' }]
    });
    const v = await view();
    assert.strictEqual(v.state, '', 'el disco se escucha normalmente');
    assert.strictEqual(v.controls, true);
    assert.deepStrictEqual(v.list, [
      { text: 'A1 Exprés', clickable: true }, { text: 'B1 Zephyr', clickable: true },
      { text: 'Sin video en Discogs', clickable: false }, { text: 'A2 Dónde Estay', clickable: false }
    ]);
    assert.strictEqual(await ctx.page.evaluate(() => document.querySelector('.preview-player__count').textContent), '2');
    await ctx.page.evaluate(() => document.querySelector('#preview-player .is-missing').click());
    assert.strictEqual(await ctx.page.evaluate(() => PreviewPlayer.disc.track), 0, 'tocar un tema sin video no hace nada');
  });

  test('todos los videos bloqueados por YouTube: estado vacío con el motivo; los temas quedan deshabilitados', async () => {
    await play('103', { videos: [{ uri: 'https://youtu.be/BBBBBBBBBB1', title: 'Uno' }, { uri: 'https://youtu.be/BBBBBBBBBB2', title: 'Dos' }] });
    await ytError(150);
    await ctx.page.waitForFunction(() => /BBBBBBBBBB2/.test(document.querySelector('#preview-player iframe').src), null, { timeout: 4000 });
    await ytError(150);
    const v = await view();
    assert.deepStrictEqual([v.state, v.reason], ['empty', 'all-failed']);
    assert.strictEqual(v.meta, 'Ninguno de sus videos se puede reproducir acá (el autor no permite reproducirlo fuera de YouTube).');
    assert.deepStrictEqual([v.controls, v.progress], [false, false]);
    assert.deepStrictEqual(v.actions, exitsFor('103'), 'sin "Reintentar": no se arregla reintentando');
    assert.deepStrictEqual(v.list.map(t => t.clickable), [false, false]);
  });

  test('3 errores seguidos con temas por probar: frena, y elegir otro tema de la lista vuelve a reproducir', async () => {
    const videos = [1, 2, 3, 4].map(n => ({ uri: `https://youtu.be/DDDDDDDDDD${n}`, title: `Tema ${n}` }));
    await play('104', { videos });
    for (const n of [2, 3]) {
      await ytError(150);
      await ctx.page.waitForFunction((n) => new RegExp(`DDDDDDDDDD${n}`).test(document.querySelector('#preview-player iframe').src), n, { timeout: 4000 });
    }
    await ytError(150);
    let v = await view();
    assert.deepStrictEqual([v.state, v.reason], ['empty', 'stopped']);
    assert.match(v.meta, /Frenado tras 3 errores seguidos/);
    assert.strictEqual(v.queueBtn, true, 'la lista sigue a mano para elegir otro tema');
    assert.deepStrictEqual(v.list.map(t => t.clickable), [false, false, false, true]);
    await ctx.page.evaluate(() => document.querySelector('#preview-player [data-pp-jump="3"]').click());
    v = await view();
    assert.strictEqual(v.state, '');
    assert.strictEqual(v.controls, true);
    assert.match(v.src, /DDDDDDDDDD4/);
  });

  test('error de Discogs: lo dice, ofrece "Reintentar" y al reintentar vuelve a consultar', async () => {
    await play('105', null);
    let v = await view();
    assert.deepStrictEqual([v.state, v.reason], ['empty', 'api-error']);
    assert.strictEqual(v.meta, 'No se pudo consultar Discogs. Probá de nuevo en un rato.');
    assert.deepStrictEqual([v.controls, v.queueBtn], [false, false]);
    assert.deepStrictEqual(v.actions, [{ text: 'Reintentar', href: '', target: '', rel: '' }, ...exitsFor('105')]);
    await ctx.page.evaluate(() => { window.getReleaseDetails = async () => { window.__calls++; return { videos: [{ uri: 'https://youtu.be/EEEEEEEEEE1', title: 'Uno' }] }; }; });
    await ctx.page.click('#preview-player [data-pp="retry"]');
    await ctx.page.waitForFunction(() => /EEEEEEEEEE1/.test(document.querySelector('#preview-player iframe').src), null, { timeout: 4000 });
    v = await view();
    assert.strictEqual(v.state, '');
    assert.strictEqual(await ctx.page.evaluate(() => window.__calls), 2, 'el error no quedó guardado como "sin videos"');
  });

  test('sin conexión: lo dice con otras palabras', async () => {
    await ctx.page.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }));
    await play('106', null);
    const v = await view();
    await ctx.page.evaluate(() => delete navigator.onLine);
    assert.deepStrictEqual([v.state, v.reason], ['empty', 'offline']);
    assert.strictEqual(v.meta, 'Sin conexión a internet. Revisá la conexión y probá de nuevo.');
    assert.strictEqual(v.actions[0].text, 'Reintentar');
  });

  test('video que no carga: a los N segundos avisa; si después responde, vuelve a la normalidad', async () => {
    await ctx.page.evaluate(() => { PreviewPlayer.loadTimeoutMs = 200; });
    await play('107', { videos: [{ uri: 'https://youtu.be/FFFFFFFFFF1', title: 'Uno' }] });
    await ctx.page.waitForFunction(() => document.getElementById('preview-player').dataset.reason === 'stalled', null, { timeout: 2000 });
    let v = await view();
    assert.strictEqual(v.meta, 'El video no carga. Revisá la conexión y probá de nuevo.');
    assert.strictEqual(v.actions[0].text, 'Reintentar');
    await ctx.page.evaluate(() => { PreviewPlayer.loadTimeoutMs = 15000; });
    await ctx.page.evaluate(() => {
      const frame = document.querySelector('#preview-player iframe');
      window.dispatchEvent(new MessageEvent('message', { source: frame.contentWindow, data: JSON.stringify({ event: 'infoDelivery', info: { playerState: 1 } }) }));
    });
    v = await view();
    assert.strictEqual(v.state, '');
    assert.strictEqual(v.controls, true);
  });

  test('375 px y Noir: el aviso y las salidas entran en pantalla, sobre la barra móvil, con colores del tema', async () => {
    await ctx.page.setViewportSize({ width: 375, height: 740 });
    await ctx.page.evaluate(() => document.documentElement.setAttribute('data-theme', 'noir'));
    await play('108', null);
    const r = await ctx.page.evaluate(() => {
      const bar = document.getElementById('preview-player');
      const box = bar.getBoundingClientRect();
      const actions = [...bar.querySelectorAll('.preview-player__action')].map(a => a.getBoundingClientRect());
      const hit = document.elementFromPoint(box.left + 20, box.top + box.height / 2);
      const lum = (c) => { const [r, g, b] = c.match(/\d+/g).map(Number); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
      const cs = getComputedStyle(bar);
      return {
        inside: actions.every(a => a.left >= 0 && a.right <= 375 && a.bottom <= innerHeight),
        actions: actions.length, oneRow: new Set(actions.map(a => Math.round(a.top))).size === 1,
        onTop: Boolean(hit && bar.contains(hit)),
        bg: lum(cs.backgroundColor), fg: lum(getComputedStyle(bar.querySelector('.preview-player__meta')).color)
      };
    });
    await ctx.page.evaluate(() => { document.documentElement.removeAttribute('data-theme'); PreviewPlayer.stop(); });
    await ctx.page.setViewportSize({ width: 1280, height: 720 });
    assert.strictEqual(r.actions, 3);
    assert.strictEqual(r.inside, true, 'los tres botones entran en 375 px');
    assert.strictEqual(r.oneRow, true);
    assert.strictEqual(r.onTop, true, 'la barra de acciones móvil no tapa la pre-escucha');
    assert.ok(r.bg < 0.2 && r.fg > 0.6, `Noir: fondo oscuro y texto claro (fondo ${r.bg.toFixed(2)}, texto ${r.fg.toFixed(2)})`);
  });

  test('sin errores de página', () => {
    assert.deepStrictEqual(ctx.errors, []);
  });
});
