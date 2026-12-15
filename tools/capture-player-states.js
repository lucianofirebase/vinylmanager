/**
 * Capturas de los estados vacíos de la pre-escucha (sin red): node tools/capture-player-states.js <carpeta>
 * Casos: disco sin videos, temas sin video, videos que fallan, error de la API.
 * Tema claro y Noir, a 1280 y 375 px de ancho.
 */
const path = require('node:path');
const fs = require('node:fs');
const { openDashboard } = require('../test/helpers/load-dashboard');

const out = path.resolve(process.argv[2] || 'captures');
fs.mkdirSync(out, { recursive: true });

const ITEM = { title: 'Enough EP', artist: 'Montei', cover: '' };
const ytError = (page, code) => page.evaluate((code) => {
  const frame = document.querySelector('#preview-player iframe');
  window.dispatchEvent(new MessageEvent('message', { source: frame.contentWindow, data: JSON.stringify({ event: 'onError', info: code }) }));
}, code);

const CASES = {
  'sin-videos': (page) => page.evaluate((item) => {
    window.getReleaseDetails = async () => ({ tracklist: [{ position: 'A1', title: 'Exprés' }], videos: [] });
    PreviewPlayer.start({ ...item, releaseId: '101' });
  }, ITEM),
  'temas-sin-video': async (page) => {
    await page.evaluate((item) => {
      window.getReleaseDetails = async () => ({
        tracklist: [{ position: 'A1', title: 'Exprés' }, { position: 'A2', title: 'Dónde Estay' }, { position: 'B1', title: 'Zephyr' }, { position: 'B2', title: 'Enough' }],
        videos: [{ uri: 'https://youtu.be/AAAAAAAAAA1', title: 'Montei - Exprés' }, { uri: 'https://youtu.be/AAAAAAAAAA3', title: 'Montei - Zephyr' }]
      });
      PreviewPlayer.start({ ...item, releaseId: '102' });
    }, ITEM);
    await page.waitForTimeout(200);
    await page.evaluate(() => document.querySelector('#preview-player .preview-player__queue-btn').click());
  },
  'videos-fallan': async (page) => {
    await page.evaluate((item) => {
      window.getReleaseDetails = async () => ({ videos: [{ uri: 'https://youtu.be/BBBBBBBBBB1', title: 'Montei - Uno' }, { uri: 'https://youtu.be/BBBBBBBBBB2', title: 'Montei - Dos' }] });
      PreviewPlayer.start({ ...item, releaseId: '103' });
    }, ITEM);
    await page.waitForTimeout(200);
    await ytError(page, 150);
    await page.waitForTimeout(1800);
    await ytError(page, 150);
    await page.waitForTimeout(300);
    await page.evaluate(() => document.querySelector('#preview-player .preview-player__queue-btn').click());
  },
  'error-api': (page) => page.evaluate((item) => {
    window.getReleaseDetails = async () => null;
    PreviewPlayer.start({ ...item, releaseId: '104' });
  }, ITEM)
};

(async () => {
  for (const [name, run] of Object.entries(CASES)) {
    for (const theme of ['light', 'noir']) {
      for (const width of [1280, 375]) {
        const height = width > 400 ? 720 : 740;
        const ctx = await openDashboard({ mode: 'extension', settleMs: 600 });
        try {
          await ctx.page.setViewportSize({ width, height });
          await ctx.page.evaluate((t) => { if (t === 'noir') document.documentElement.setAttribute('data-theme', 'noir'); }, theme);
          // El arnés bloquea Google Fonts: los íconos se verían como texto ("queue_music"). Se dibuja un
          // marcador del tamaño de un ícono para que el layout de la captura se parezca al real.
          await ctx.page.addStyleTag({ content: '.material-symbols-outlined{font-size:0!important;width:1.15rem;display:inline-flex!important;justify-content:center;flex-shrink:0}.material-symbols-outlined::before{content:"\\25C6";font-size:14px;font-family:sans-serif}' });
          await run(ctx.page);
          await ctx.page.waitForTimeout(500);
          await ctx.page.screenshot({ path: path.join(out, `${name}-${theme}-${width}.png`), clip: { x: 0, y: height - 400, width, height: 400 } });
        } finally { await ctx.close(); }
      }
    }
  }
  console.log('capturas en', out);
})().catch(e => { console.error(e); process.exit(1); });
