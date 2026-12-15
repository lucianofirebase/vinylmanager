'use strict';
/* Renderiza promo/scene.html a MP4 vertical (1080×1920, 30 fps, H.264 + AAC) con Chrome o Edge vía playwright-core.
   Sin ffmpeg: Chrome codifica (WebCodecs) y mp4-mux.js arma el archivo.
     node promo/render.js                  → promo/out/discogs-wishlist-matcher-20s.mp4 (+ verificación)
     node promo/render.js --stills 1,6.5   → cuadros sueltos en promo/out/stills/
     node promo/render.js --verify         → solo verifica el MP4 ya generado (promo/out/contact-sheet.png) */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');
const { muxMp4 } = require('./mp4-mux');

const DIR = __dirname;
const OUT = path.join(DIR, 'out');
const NAME = 'discogs-wishlist-matcher-20s.mp4';
const ORIGIN = 'https://promo.local/'; // origen ficticio servido por route(): WebCodecs exige contexto seguro
const W = 1080, H = 1920, FPS = 30, SECONDS = 20, SR = 48000, AUDIO_BITRATE = 192000;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mp4': 'video/mp4' };
const errors = [];

async function launch() {
  for (const channel of ['chrome', 'msedge']) {
    try { return await chromium.launch({ channel, headless: true }); } catch { /* probar el siguiente */ }
  }
  throw new Error('No se encontró Chrome ni Edge instalados.');
}
async function open(context, file) {
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(`${file}: ${e.message}`));
  await page.goto(ORIGIN + file);
  return page;
}
function check() { if (errors.length) throw new Error(errors.join('\n')); }

async function stills(context, times) {
  const page = await open(context, 'scene.html');
  fs.mkdirSync(path.join(OUT, 'stills'), { recursive: true });
  for (const t of times) {
    await page.evaluate(x => window.seek(x), t);
    await page.screenshot({ path: path.join(OUT, 'stills', `t${t.toFixed(2).padStart(5, '0')}.png`) });
  }
  check();
}

async function render(context) {
  const scene = await open(context, 'scene.html');
  const enc = await open(context, 'encoder.html');
  await enc.evaluate(cfg => window.initVideo(cfg), {
    codec: 'avc1.640028', width: W, height: H, bitrate: 10_000_000, bitrateMode: 'variable',
    framerate: FPS, latencyMode: 'quality', avc: { format: 'avc' },
  });
  const total = FPS * SECONDS;
  const start = Date.now();
  for (let i = 0; i < total; i++) {
    await scene.evaluate(t => window.seek(t), i / FPS);
    const png = await scene.screenshot({ type: 'png' });
    await enc.evaluate(([b64, idx, fps]) => window.addFrame(b64, idx, fps), [png.toString('base64'), i, FPS]);
    if (i % 90 === 0) console.log(`cuadro ${i}/${total} · ${((Date.now() - start) / 1000).toFixed(0)} s`);
    check();
  }
  const video = await enc.evaluate(() => window.finishVideo());
  const audio = await enc.evaluate(([sr, br]) => window.makeAudio(sr, br), [SR, AUDIO_BITRATE]);
  check();
  console.log('audio:', JSON.stringify(audio.stats));
  const b = s => Buffer.from(s, 'base64');
  const mp4 = muxMp4({
    width: W, height: H, fps: FPS,
    video: { desc: b(video.desc), samples: video.chunks.map(c => ({ ts: c.ts, key: c.key, data: b(c.data) })) },
    audio: { sampleRate: SR, channels: 2, bitrate: AUDIO_BITRATE, desc: b(audio.desc), samples: audio.chunks.map(c => ({ ts: c.ts, data: b(c.data) })) },
  });
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, NAME), mp4);
  console.log(`MP4: ${(mp4.length / 1048576).toFixed(1)} MB · ${video.chunks.length} cuadros · ${audio.chunks.length} paquetes AAC`);
}

// Reabre el MP4 en Chrome: duración, tamaño, cuadros decodificados y audio decodificado.
async function verify(context) {
  const page = await open(context, 'encoder.html');
  const res = await page.evaluate(async src => {
    const bytes = await (await fetch(src)).arrayBuffer();
    const v = document.createElement('video');
    v.muted = true;
    v.src = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' })); // un Blob permite buscar (seek) sin Range
    v.style.cssText = 'width:270px;height:480px';
    document.body.appendChild(v); // fuera del DOM, Chrome no siempre presenta el cuadro nuevo tras un seek
    await new Promise((ok, ko) => { v.onloadeddata = ok; v.onerror = () => ko(new Error(`El MP4 no abre: ${v.error && v.error.message}`)); });
    const info = { duracion: v.duration, ancho: v.videoWidth, alto: v.videoHeight };
    const times = [1.5, 3.0, 5.4, 7.0, 9.5, 11.0, 13.0, 14.9, 17.5, 19.9];
    const c = document.createElement('canvas');
    c.width = 5 * 216; c.height = 2 * 384;
    const g = c.getContext('2d');
    for (const [i, t] of times.entries()) {
      const presented = new Promise(r => v.requestVideoFrameCallback((_, m) => r(m.mediaTime)));
      v.currentTime = t;
      await new Promise(r => { v.onseeked = r; });
      info.cuadros = (info.cuadros || []).concat(+(await Promise.race([presented, new Promise(r => setTimeout(() => r(-1), 2000))])).toFixed(3));
      g.drawImage(v, (i % 5) * 216, Math.floor(i / 5) * 384, 216, 384);
    }
    info.hoja = c.toDataURL('image/png');
    const ab = await new OfflineAudioContext(2, 48000, 48000).decodeAudioData(bytes);
    let peak = 0, sum = 0;
    const d = ab.getChannelData(0);
    for (const x of d) { peak = Math.max(peak, Math.abs(x)); sum += x * x; }
    info.audio = { duracion: ab.duration, canales: ab.numberOfChannels, pico: +peak.toFixed(3), rmsDb: +(10 * Math.log10(sum / d.length)).toFixed(1) };
    return info;
  }, ORIGIN + 'out/' + NAME);
  fs.writeFileSync(path.join(OUT, 'contact-sheet.png'), Buffer.from(res.hoja.split(',')[1], 'base64'));
  delete res.hoja;
  console.log('verificación:', JSON.stringify(res));
  check();
}

(async () => {
  const args = process.argv.slice(2);
  const browser = await launch();
  try {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    await context.route(`${ORIGIN}**`, route => {
      const rel = decodeURIComponent(new URL(route.request().url()).pathname).replace(/^\/+/, '');
      const file = path.resolve(DIR, rel);
      if (!file.startsWith(DIR) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ status: 200, contentType: MIME[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
    });
    const i = args.indexOf('--stills');
    if (i >= 0) await stills(context, args[i + 1].split(',').map(Number));
    else {
      if (!args.includes('--verify')) await render(context);
      await verify(context);
    }
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
