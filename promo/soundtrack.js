'use strict';
/* Banda sonora sintetizada para el vídeo: 120 BPM (un compás = 2 s), La menor, 20 s, estéreo.
   Va al compás de scene.js: intro con crepitar de vinilo (0–3,6 s), scratch, subida (4–6 s),
   golpe a los 6 s cuando aparece el vinilo, groove hasta los 19 s y acorde final.
   renderSoundtrack(sr) → Promise<AudioBuffer>. Determinista: mismo resultado en cada render. */
async function renderSoundtrack(sr = 48000) {
  const LEN = 20;
  const ctx = new OfflineAudioContext(2, LEN * sr, sr);
  let seed = 7;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);

  /* ---------- Buses y utilidades ---------- */
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -20; comp.knee.value = 10; comp.ratio.value = 2.5; comp.attack.value = 0.006; comp.release.value = 0.22;
  comp.connect(ctx.destination);
  const master = ctx.createGain(); master.gain.value = 0.7; master.connect(comp);
  const noiseBuf = ctx.createBuffer(1, sr * 2, sr);
  noiseBuf.getChannelData(0).forEach((_, i, d) => { d[i] = rnd() * 2 - 1; });
  const rev = ctx.createConvolver();
  rev.buffer = (() => {
    const n = Math.floor(2.4 * sr), b = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (rnd() * 2 - 1) * Math.pow(1 - i / n, 3); }
    return b;
  })();
  const revOut = ctx.createGain(); revOut.gain.value = 0.3; rev.connect(revOut).connect(master);

  function out(node, pan = 0, send = 0) {
    const p = ctx.createStereoPanner(); p.pan.value = pan; node.connect(p).connect(master);
    if (send) { const s = ctx.createGain(); s.gain.value = send; node.connect(s).connect(rev); }
  }
  function amp(t, peak, attack, decay) { // envolvente percusiva
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return g;
  }
  function gate(t, dur, v, a = 0.006, r = 0.03) { // envolvente sostenida
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setValueAtTime(v, t + dur - r); g.gain.linearRampToValueAtTime(0, t + dur);
    return g;
  }
  function noise(t, dur) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(t, rnd() * 1.8); s.stop(t + dur); return s; }
  function filt(type, f, q = 0.7) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
  function osc(type, f, t, dur) { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.start(t); o.stop(t + dur); return o; }

  /* ---------- Instrumentos ---------- */
  function kick(t, v = 1) {
    const o = osc('sine', 150, t, 0.5); o.frequency.exponentialRampToValueAtTime(48, t + 0.12);
    const g = amp(t, v, 0.003, 0.42); o.connect(g); out(g);
    const n = noise(t, 0.02), gc = amp(t, v * 0.2, 0.001, 0.015); n.connect(filt('highpass', 2500)).connect(gc); out(gc);
  }
  function snare(t, v = 1) {
    const n = noise(t, 0.3), g = amp(t, v * 0.9, 0.002, 0.17); n.connect(filt('bandpass', 1900, 0.8)).connect(g); out(g, 0.05, 0.35);
    const o = osc('triangle', 220, t, 0.15); o.frequency.exponentialRampToValueAtTime(160, t + 0.08);
    const go = amp(t, v * 0.4, 0.002, 0.09); o.connect(go); out(go);
  }
  function hat(t, v = 0.1, open = false) {
    const n = noise(t, open ? 0.4 : 0.08), g = amp(t, v, 0.001, open ? 0.26 : 0.045);
    n.connect(filt('highpass', 7500)).connect(g); out(g, 0.3);
  }
  function crash(t, v = 0.2) {
    const n = noise(t, 2.2), g = amp(t, v, 0.002, 1.8); n.connect(filt('highpass', 4200)).connect(g); out(g, -0.2, 0.4);
  }
  function bass(t, m, dur, v = 0.26) {
    const o = osc('sawtooth', hz(m), t, dur + 0.05), s = osc('sine', hz(m - 12), t, dur + 0.05);
    const f = filt('lowpass', 1100, 3); f.frequency.setValueAtTime(1100, t); f.frequency.exponentialRampToValueAtTime(280, t + Math.min(dur, 0.25));
    const g = gate(t, dur, v), gs = gate(t, dur, v * 1.1);
    o.connect(f).connect(g); out(g); s.connect(gs); out(gs);
  }
  function ep(t, m, dur, v, pan) { // piano eléctrico simple
    const a = osc('sine', hz(m), t, dur + 0.4), b = osc('triangle', hz(m) * 2, t, dur + 0.4);
    const bg = ctx.createGain(); bg.gain.value = 0.18;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.006);
    g.gain.exponentialRampToValueAtTime(v * 0.35, t + Math.max(0.08, dur * 0.6)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.35);
    a.connect(g); b.connect(bg).connect(g); out(g, pan, 0.3);
  }
  function chord(t, ms, dur, v) { ms.forEach((m, i) => ep(t, m, dur, v, (i / (ms.length - 1) - 0.5) * 0.4)); }
  function pad(t, ms, dur, v, cut0, cut1, bendAt = 0) { // colchón; bendAt = frenada de cinta (scratch)
    const f = filt('lowpass', cut0, 0.6); f.frequency.setValueAtTime(cut0, t); f.frequency.exponentialRampToValueAtTime(cut1, t + dur);
    const g = ctx.createGain(), end = t + dur;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.35);
    if (bendAt) { g.gain.setValueAtTime(v, bendAt); g.gain.linearRampToValueAtTime(0, bendAt + 0.42); }
    else { g.gain.setValueAtTime(v, end - 0.3); g.gain.linearRampToValueAtTime(0, end + 0.2); }
    f.connect(g); out(g, 0, 0.4);
    const stop = Math.max(end + 0.25, bendAt + 0.5) - t;
    ms.forEach(m => [-9, 9].forEach(det => {
      const o = osc('sawtooth', hz(m), t, stop);
      o.detune.setValueAtTime(det, t);
      if (bendAt) { o.detune.setValueAtTime(det, bendAt); o.detune.linearRampToValueAtTime(det - 1500, bendAt + 0.42); }
      const p = ctx.createStereoPanner(); p.pan.value = det > 0 ? 0.35 : -0.35;
      o.connect(p).connect(f);
    }));
  }
  function riser(t0, t1, v = 0.22) {
    const n = noise(t0, t1 - t0), f = filt('bandpass', 400, 2.5);
    f.frequency.setValueAtTime(400, t0); f.frequency.exponentialRampToValueAtTime(7000, t1);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t1 - 0.02); g.gain.linearRampToValueAtTime(0, t1);
    n.connect(f).connect(g); out(g, 0, 0.3);
  }
  function impact(t) {
    const o = osc('sine', 75, t, 1.6); o.frequency.exponentialRampToValueAtTime(32, t + 1.2);
    const g = amp(t, 0.9, 0.004, 1.4); o.connect(g); out(g);
    const n = noise(t, 0.7), gn = amp(t, 0.5, 0.002, 0.55); n.connect(filt('lowpass', 900)).connect(gn); out(gn, 0, 0.5);
    crash(t, 0.22);
  }
  function thunk(t, m, v = 0.28) { // cada "+US$ 18" que aparece
    const o = osc('triangle', hz(m), t, 0.3); o.frequency.exponentialRampToValueAtTime(hz(m) * 0.82, t + 0.14);
    const g = amp(t, v, 0.003, 0.2); o.connect(g); out(g, 0, 0.25);
  }
  function bell(t, m, v = 0.1) {
    [[0, 1], [12, 0.4], [19, 0.18]].forEach(([d, k]) => {
      const o = osc('sine', hz(m + d), t, 1.4), g = amp(t, v * k, 0.002, 1.1); o.connect(g); out(g, 0.15, 0.5);
    });
  }
  function tick(t, v = 0.04) { const n = noise(t, 0.01), g = amp(t, v, 0.0005, 0.006); n.connect(filt('highpass', 3500)).connect(g); out(g, 0.2); }
  function whoosh(t, dur = 0.45, v = 0.1) {
    const n = noise(t, dur), f = filt('bandpass', 500, 1.2);
    f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(4000, t + dur * 0.6); f.frequency.exponentialRampToValueAtTime(1200, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(f).connect(g); out(g, 0, 0.3);
  }
  function scratch(t) { // ida y vuelta del disco: ruido y sierra siguen la misma curva de velocidad
    const n = noise(t, 0.4), f = filt('bandpass', 1000, 4), o = osc('sawtooth', 100, t, 0.4);
    [[0, 0.25], [0.07, 1.6], [0.15, 0.3], [0.23, 1.3], [0.34, 0.15]].forEach(([dt, k], i) => {
      const fn = i ? 'linearRampToValueAtTime' : 'setValueAtTime';
      f.frequency[fn](1100 * k + 200, t + dt); o.frequency[fn](260 * k + 40, t + dt);
    });
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.4, t + 0.02); g.gain.setValueAtTime(0.4, t + 0.28); g.gain.linearRampToValueAtTime(0, t + 0.36);
    const go = ctx.createGain(); go.gain.value = 0.22;
    n.connect(f).connect(g); o.connect(filt('lowpass', 2200)).connect(go).connect(g); out(g);
  }
  function crackle() { // crepitar de vinilo durante todo el vídeo
    const n = LEN * sr, b = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < n; i++) { lp += (rnd() * 2 - 1 - lp) * 0.2; d[i] = lp * 0.02; }
      for (let k = 0; k < LEN * 9; k++) {
        const at = Math.floor(rnd() * (n - 64)), a = Math.pow(rnd(), 3) * 0.25 * (rnd() < 0.5 ? -1 : 1), len = 2 + Math.floor(rnd() * 10);
        for (let j = 0; j < len; j++) d[at + j] += a * Math.exp(-j / (len / 3)) * (j % 2 ? -0.6 : 1);
      }
    }
    const s = ctx.createBufferSource(); s.buffer = b;
    const g = ctx.createGain();
    [[0, 0.9], [3.6, 0.9], [4.0, 0.45], [6.0, 0.22], [16, 0.3], [19, 0.75], [20, 0.75]]
      .forEach(([tt, v], i) => (i ? g.gain.linearRampToValueAtTime(v, tt) : g.gain.setValueAtTime(v, tt)));
    s.connect(filt('highpass', 400)).connect(g); out(g); s.start(0);
  }

  /* ---------- Partitura ---------- */
  const CH = {
    Am9: [45, [57, 60, 64, 67, 71]], F9: [41, [57, 60, 64, 67]], Dm9: [50, [60, 64, 65, 69]],
    C9: [48, [59, 62, 64, 67]], G69: [43, [59, 62, 64, 69]],
  };
  const BARS = ['Am9', 'F9', 'Dm9', 'Am9', 'F9', 'C9', 'G69', 'Am9', 'F9', 'Am9'];
  crackle();
  // 0–3,6 s · intro: el problema
  pad(0, CH.Am9[1], 2.0, 0.022, 420, 1300);
  pad(2, CH.F9[1], 1.6, 0.022, 1300, 2400, 3.6);
  chord(0, CH.Am9[1], 1.2, 0.035); chord(2, CH.F9[1], 1.2, 0.035);
  for (let t = 0; t < 3.5; t += 0.25) hat(t, t % 0.5 ? 0.06 : 0.035);
  [0, 1, 2, 3].forEach(t => kick(t, 0.75));
  [2.5, 3.5].forEach(t => snare(t, 0.5));
  [2, 3].forEach(t => bass(t, 41, 0.45, 0.24));
  [69, 72, 74, 76, 79].forEach((m, i) => thunk(2.05 + i * 0.1, m));
  scratch(3.6);
  // 4–6 s · subida: la pregunta
  pad(4, CH.Dm9[1], 2.0, 0.026, 300, 3200);
  riser(4.0, 5.95);
  [4, 4.5, 5, 5.5].forEach((t, i) => kick(t, 0.5 + i * 0.1));
  [5.0, 5.25, 5.5, 5.625, 5.75, 5.875].forEach((t, i) => snare(t, 0.25 + i * 0.08));
  // 6–19 s · golpe y groove
  impact(6.0);
  for (let bar = 3; bar < 10; bar++) {
    const T = bar * 2;
    const [root, voice] = CH[BARS[bar]];
    pad(T, voice, 2.0, 0.012, 900, 1100);
    for (let b = 0; b < 4; b++) {
      const t = T + b * 0.5;
      if (t >= 19) break;
      kick(t, 0.95);
      if (b % 2) snare(t, 0.6);
      hat(t + 0.25, 0.11, true);
      hat(t + 0.125, 0.04); hat(t + 0.375, 0.04);
    }
    [[0, 0, 0.3], [0.375, 0, 0.12], [0.75, 12, 0.12], [1.0, 0, 0.3], [1.375, 7, 0.12], [1.75, 12, 0.12]]
      .forEach(([dt, d, len]) => { if (T + dt < 19) bass(T + dt, root + d, len); });
    [[0, 0.3], [0.75, 0.18], [1.25, 0.3]].forEach(([dt, len]) => { if (T + dt < 19) chord(T + dt, voice, len, 0.045); });
  }
  bell(10.8, 88); bell(10.95, 93);          // "mejor opción"
  [7.8, 11.85, 15.75].forEach(t => whoosh(t)); // cambios de escena
  for (let i = 0; i < 19; i++) tick(17.0 + i * 0.053); // tipeo de la dirección
  // 19–20 s · cierre
  kick(19, 0.9); crash(19, 0.2); chord(19, CH.Am9[1], 0.9, 0.06); bass(19, 45, 0.9);

  /* ---------- Render, limitador suave y fundidos ---------- */
  const buf = await ctx.startRendering();
  const L = buf.getChannelData(0), R = buf.getChannelData(1);
  const mags = [];
  for (let i = 0; i < L.length; i += 5) mags.push(Math.abs(L[i]), Math.abs(R[i]));
  mags.sort((a, b) => a - b);
  const gainK = 0.9 / (mags[Math.floor(mags.length * 0.999)] || 1);
  for (const d of [L, R]) {
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      const fade = Math.min(1, t / 0.01, (LEN - t) / 0.6);
      d[i] = 0.98 * Math.tanh((d[i] * gainK) / 0.98) * fade;
    }
  }
  return buf;
}
