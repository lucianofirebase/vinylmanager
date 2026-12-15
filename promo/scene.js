'use strict';
/* Línea de tiempo del vídeo (1080×1920, 20 s). window.seek(t) dibuja el cuadro del segundo t.
   Sin animaciones CSS: cada cuadro se calcula a partir de t, así el render cuadro a cuadro es exacto.
   scene.html?t=6.5 muestra un cuadro; scene.html?play lo reproduce en tiempo real (sin audio). */
(() => {
  const DURATION = 20;
  const URL_TEXT = 'lucianofirebase.github.io/vinylmanager';
  const stage = document.getElementById('stage');
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const mix = (a, b, k) => a + (b - a) * k;
  const prog = (t, t0, d) => clamp((t - t0) / d);
  const EASE = {
    lin: k => k,
    out: k => 1 - Math.pow(1 - k, 3),
    in: k => k * k * k,
    inOut: k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2),
    back: k => 1 + 2.6 * Math.pow(k - 1, 3) + 1.6 * Math.pow(k - 1, 2),
    expo: k => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * k)),
  };
  const thousands = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const pulse = t => (t >= 6 && t < 19 ? Math.exp(-((t - 6) % 0.5) * 7) : 0); // un golpe por negra (120 BPM)

  const BASE = { x: 0, y: 0, s: 1, r: 0, o: 1, b: 0 };
  const tracks = [];
  const updaters = [];

  function el(cls, css, html = '', parent = stage) {
    const d = document.createElement('div');
    d.className = cls;
    d.style.cssText = css;
    d.innerHTML = html;
    parent.appendChild(d);
    return d;
  }
  // Claves [tiempo, props, easing]; cada clave hereda de la anterior lo que no define.
  function anim(node, ...groups) {
    const keys = groups.flat().sort((a, b) => a[0] - b[0]);
    let prev = { ...BASE };
    tracks.push({ node, keys: keys.map(([t, p = {}, e = 'out']) => [t, (prev = { ...prev, ...p }), e]) });
    return node;
  }
  function sample(keys, t) {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      const [t1, p1, e] = keys[i];
      if (t < t1) {
        const [t0, p0] = keys[i - 1];
        const k = EASE[e]((t - t0) / (t1 - t0));
        const o = {};
        for (const key in p1) o[key] = mix(p0[key], p1[key], k);
        return o;
      }
    }
    return keys[keys.length - 1][1];
  }
  function apply(node, p) {
    const o = clamp(p.o);
    node.style.opacity = o.toFixed(3);
    node.style.visibility = o < 0.002 ? 'hidden' : 'visible';
    node.style.transform = `translate(${p.x.toFixed(2)}px,${p.y.toFixed(2)}px) scale(${p.s.toFixed(4)}) rotate(${p.r.toFixed(2)}deg)`;
    node.style.filter = p.b > 0.05 ? `blur(${p.b.toFixed(2)}px)` : 'none';
  }
  const inUp = (t, d = 0.45, dy = 60) => [[t, { o: 0, y: dy, b: 10 }], [t + d, { o: 1, y: 0, b: 0 }, 'out']];
  const outUp = (t, d = 0.3, dy = -50) => [[t, {}], [t + d, { o: 0, y: dy, b: 8 }, 'in']];
  const pop = (t, d = 0.4) => [[t, { o: 0, s: 0.5 }], [t + d, { o: 1, s: 1 }, 'back']];
  const fadeOut = (t, d = 0.3) => [[t, {}], [t + d, { o: 0 }, 'in']];
  function maskLine(text, top, size, tIn, tOut, cls = '') {
    const wrap = anim(el('el mask', `top:${top}px;left:0;width:1080px;height:${Math.round(size * 1.08)}px`), outUp(tOut));
    const line = el(`h center ${cls}`, `position:absolute;left:0;top:0;width:1080px;font-size:${size}px`, text, wrap);
    return anim(line, [[tIn, { y: size * 1.15 }], [tIn + 0.6, { y: 0 }, 'expo']]);
  }

  /* ---------- Luces de fondo ---------- */
  anim(el('glow', 'left:-260px;top:880px;width:1600px;height:1200px;background:radial-gradient(closest-side,rgba(238,106,95,.22),transparent)'),
    [[1.9, { o: 0 }], [2.6, { o: 1 }], [3.4, {}], [3.9, { o: 0 }]]);
  const glowY = anim(el('glow', 'left:40px;top:220px;width:1000px;height:1000px',
    '<i style="background:radial-gradient(closest-side,rgba(242,194,27,.24),rgba(242,194,27,.06) 60%,transparent)"></i>'),
  [[5.95, { o: 0 }], [6.4, { o: 1 }], [7.8, {}], [8.2, { o: 0 }], [16.3, { o: 0, y: -120, s: 0.72 }], [16.85, { o: 1 }]]);
  const glowCore = glowY.querySelector('i');
  updaters.push(t => { glowCore.style.transform = `scale(${(1 + 0.07 * pulse(t)).toFixed(4)})`; });

  /* ---------- 1 · El problema (0–3,9 s) ---------- */
  const COVERS = ['c1', 'c2', 'c3', 'c4', 'c5'];
  const CITIES = ['Berlín', 'Madrid', 'Nueva York', 'Tokio', 'Londres'];
  anim(el('el kicker', 'top:292px;left:92px', 'Tu wantlist'), inUp(0.05, 0.4, 30), outUp(3.45));
  anim(el('el h', 'top:336px;left:88px', 'Querés 5 discos.'), inUp(0.15), outUp(3.5));
  anim(el('el h', 'top:458px;left:88px', 'Están en 5 tiendas.'), inUp(1.0), outUp(3.55));
  anim(el('el h red', 'top:580px;left:88px', 'Pagás 5 envíos.'), inUp(2.0), outUp(3.6));
  COVERS.forEach((c, i) => {
    const x = 96 + i * 182;
    anim(el(`el cover ${c}`, `top:764px;left:${x}px`),
      [[0.3 + i * 0.08, { o: 0, s: 0.6, y: 40 }], [0.8 + i * 0.08, { o: 1, s: 1, y: 0 }, 'back']], outUp(3.48 + i * 0.03));
    anim(el('el city', `top:944px;left:${x - 10}px;width:180px`, CITIES[i]), inUp(1.05 + i * 0.07, 0.35, 20), outUp(3.5 + i * 0.03));
    anim(el('el price', `top:994px;left:${x + 6}px;width:148px`, '+US$ 18'), pop(2.05 + i * 0.1, 0.35), outUp(3.52 + i * 0.03));
  });
  const s1tot = anim(el('el', 'top:1112px;left:92px', '<div class="kicker">Total en envíos</div>'), inUp(2.0, 0.4, 30), outUp(3.6));
  const s1num = el('num red', 'font-size:176px;margin-top:12px;transform-origin:0 70%', 'US$ 0', s1tot);
  updaters.push(t => {
    const n = t < 2.05 ? 0 : Math.min(5, Math.floor((t - 2.05) / 0.1) + 1);
    s1num.textContent = `US$ ${n * 18}`;
    const since = n ? t - (2.05 + (n - 1) * 0.1) : 9;
    s1num.style.transform = `scale(${(1 + 0.08 * Math.exp(-since * 14)).toFixed(4)})`;
  });

  /* ---------- 2 · La pregunta (3,7–6 s) ---------- */
  ['¿Y si un solo', 'vendedor tiene', '<span class="yellow">casi todos?</span>'].forEach((txt, i) => {
    anim(el('el h center', `top:${480 + i * 124}px;left:0;width:1080px;font-size:124px`, txt),
      inUp(3.72 + i * 0.13, 0.45, 60), [[5.72, {}], [5.98, { o: 0, s: 1.1, b: 14 }, 'in']]);
  });
  const SX = [150, 345, 540, 735, 930];
  const STACK = { 0: [-30, -11], 1: [-10, -4], 2: [10, 4], 4: [30, 10] }; // los 4 que tiene el mismo vendedor
  SX.forEach((cx, i) => {
    const st = STACK[i];
    const move = st
      ? [[4.85 + i * 0.04, {}], [5.35 + i * 0.04, { x: 540 + st[0] - cx, y: -14, r: st[1] }, 'inOut']]
      : [[4.85, {}], [5.3, { o: 0.22, y: 50, s: 0.85 }, 'inOut']];
    anim(el(`el cover sm ${COVERS[i]}`, `top:1040px;left:${cx - 65}px`), pop(4.1 + i * 0.06, 0.4), move, fadeOut(5.72, 0.26));
  });
  anim(el('el center', 'top:1236px;left:0;width:1080px', '<span class="pill">4 de tus 5</span>'), pop(5.38, 0.35), fadeOut(5.72, 0.26));

  /* ---------- 3 · La marca (6–8 s); el vinilo sigue como insignia hasta el final ---------- */
  const grooves = Array.from({ length: 22 }, (_, i) => `<circle r="${(43 + i * 2.55).toFixed(2)}"/>`).join('');
  const VINYL_SVG = `<svg class="disc" viewBox="-100 -100 200 200" aria-hidden="true">
    <defs><radialGradient id="vg" r="0.5"><stop offset="0.35" stop-color="#1d1d1c"/><stop offset="1" stop-color="#0a0a0a"/></radialGradient>
    <path id="lp" d="M0,-27 A27,27 0 1,1 -0.01,-27"/></defs>
    <circle r="99" fill="url(#vg)"/><g fill="none" stroke="#2a2a28" stroke-width=".5">${grooves}</g>
    <circle r="98.5" fill="none" stroke="#3b3a37" stroke-width="1"/>
    <circle r="38" fill="#F2C21B"/><circle r="35.5" fill="none" stroke="#c99a10" stroke-width=".7"/>
    <text font-family="Consolas" font-size="6" font-weight="700" fill="#5a4505" letter-spacing="1.1"><textPath href="#lp">WISHLIST MATCHER · 33⅓ RPM · SIDE A ·</textPath></text>
    <circle r="3.6" fill="#141413"/></svg>`;
  anim(el('el ring', 'left:190px;top:370px;width:700px;height:700px'),
    [[6.0, { o: 0, s: 0.25 }], [6.04, { o: 0.9 }, 'lin'], [6.75, { o: 0, s: 1.55 }, 'out']]);
  const vinyl = anim(el('el vinyl', 'left:190px;top:370px;width:700px;height:700px', `<div class="shadow"></div>${VINYL_SVG}<div class="sheen"></div>`),
    [[5.92, { o: 0, s: 0.05 }], [6.0, { o: 1, s: 0.14 }, 'lin'], [6.5, { s: 1 }, 'back'],
      [7.85, {}], [8.35, { x: -402, y: -420, s: 0.137 }, 'inOut'],
      [15.95, {}], [16.6, { x: 0, y: -120, s: 0.6 }, 'inOut']]);
  const disc = vinyl.querySelector('.disc');
  updaters.push(t => {
    const a = 200 * t + 620 * EASE.out(prog(t, 6, 1.3)) + 360 * EASE.out(prog(t, 15.95, 1.1));
    disc.style.transform = `rotate(${a.toFixed(2)}deg)`;
  });
  maskLine('Discogs Wishlist', 1128, 118, 6.35, 7.85);
  maskLine('Matcher', 1252, 118, 6.47, 7.9, 'yellow');
  anim(el('el sub center', 'top:1402px;left:120px;width:840px', 'Encontrá a los vendedores que tienen más discos de tu lista.'),
    inUp(6.85, 0.45, 30), outUp(7.9));
  anim(el('el kicker', 'top:284px;left:206px;color:var(--ink)', 'Discogs Wishlist Matcher'),
    [[8.3, { o: 0, x: -24 }], [8.7, { o: 1, x: 0 }], [15.85, {}], [16.1, { o: 0 }, 'in']]);

  /* ---------- 4 · Cómo lo hace (8,2–12 s) ---------- */
  anim(el('el kicker yellow', 'top:410px;left:92px', 'Conectás tu Discogs y listo'), inUp(8.3, 0.4, 30), outUp(11.85));
  anim(el('el h', 'top:452px;left:88px', 'Revisa miles'), inUp(8.4), outUp(11.88));
  anim(el('el h', 'top:574px;left:88px', 'de ofertas por vos.'), inUp(8.52), outUp(11.92));
  const scan = anim(el('el card', 'top:770px;left:90px;width:900px;height:340px',
    `<div class="kicker" style="position:absolute;left:40px;top:40px;color:var(--ink)"><i class="dot"></i>Analizando el marketplace</div>
     <div class="bar" style="position:absolute;left:40px;right:40px;top:104px"><b></b></div>
     <div class="cols"><div><div class="num">0</div><div class="kicker">tiendas</div></div><div><div class="num">0</div><div class="kicker">ofertas</div></div></div>`),
  inUp(8.62, 0.45, 50), [[9.85, {}], [10.1, { o: 0, y: -30, s: 0.97 }, 'in']]);
  const scanBar = scan.querySelector('.bar b');
  const scanDot = scan.querySelector('.dot');
  const [nTiendas, nOfertas] = scan.querySelectorAll('.cols .num');
  updaters.push(t => {
    const k = EASE.inOut(prog(t, 8.75, 1.05));
    scanBar.style.width = `${(k * 100).toFixed(2)}%`;
    nTiendas.textContent = thousands(2106 * k);
    nOfertas.textContent = thousands(5133 * k);
    scanDot.style.opacity = Math.floor(t * 4) % 2 ? 0.25 : 1;
  });
  anim(el('el kicker', 'top:772px;left:92px', 'Más discos de tu lista'), inUp(10.0, 0.35, 20), outUp(11.85));
  const RANK = [
    ['surco_records', 'Montevideo · 4 de tus 5 discos', '4/5', 0.8],
    ['discos.del.sur', 'Buenos Aires · 3 de tus 5', '3/5', 0.6],
    ['waxandco', 'Madrid · 2 de tus 5', '2/5', 0.4],
  ];
  const rows = RANK.map(([name, meta, score, pct], i) => {
    const row = anim(el('el card rank', `top:${824 + i * 178}px;left:90px;width:900px;height:150px`,
      `<div class="rk">${i + 1}</div><div class="name">${name}</div><div class="meta">${meta}</div>
       <div class="score ${i ? 'soft' : 'yellow'}">${score}</div><div class="bar"><b style="${i ? 'background:var(--soft)' : ''}"></b></div>
       ${i ? '' : '<div class="tag">Mejor opción</div>'}`),
    inUp(10.05 + i * 0.12, 0.45, 50), outUp(11.85 + i * 0.03));
    return { row, bar: row.querySelector('.bar b'), pct, t0: 10.25 + i * 0.12 };
  });
  anim(rows[0].row.querySelector('.tag'), pop(10.85, 0.35));
  const rk1 = rows[0].row.querySelector('.rk');
  updaters.push(t => {
    rows.forEach(r => { r.bar.style.width = `${(r.pct * 100 * EASE.out(prog(t, r.t0, 0.7))).toFixed(2)}%`; });
    const k = prog(t, 10.8, 0.25);
    rows[0].row.style.borderColor = k ? `rgba(242,194,27,${(0.15 + 0.85 * k).toFixed(3)})` : '';
    rows[0].row.style.boxShadow = k ? `0 0 ${Math.round(70 * k)}px rgba(242,194,27,${(0.16 * k).toFixed(3)})` : '';
    rk1.style.color = k > 0.5 ? 'var(--yellow)' : '';
  });
  anim(el('el foot', 'top:1474px;left:92px', 'Ejemplo ilustrativo'), [[10.0, { o: 0 }], [10.3, { o: 1 }], [15.8, {}], [16.0, { o: 0 }]]);

  /* ---------- 5 · El ahorro (12–16 s) ---------- */
  anim(el('el h', 'top:392px;left:88px;font-size:140px', 'Un vendedor.'), inUp(12.05), outUp(15.8));
  anim(el('el h yellow', 'top:532px;left:88px;font-size:140px', 'Un envío.'), inUp(12.5), outUp(15.84));
  const receipt = anim(el('el card receipt', 'top:716px;left:90px;width:900px;height:340px',
    `<div class="row" style="top:44px"><span>4 discos de tu lista</span><b>US$ 92</b></div>
     <div class="row" style="top:110px"><span>Envío estimado</span><b>US$ 22</b></div>
     <div class="sep"></div>
     <div class="row total"><span class="kicker">Total estimado</span><span class="num">US$ 0</span></div>`),
  inUp(12.6, 0.45, 50), outUp(15.84));
  receipt.querySelectorAll('.row').forEach((r, i) => anim(r, inUp(12.78 + i * 0.15, 0.35, 20)));
  anim(receipt.querySelector('.sep'), [[13.0, { o: 0 }], [13.2, { o: 1 }]]);
  const total = receipt.querySelector('.total .num');
  updaters.push(t => { total.textContent = `US$ ${Math.round(114 * EASE.out(prog(t, 13.1, 0.5)))}`; });

  const PARCEL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9M7.5 5.25l9 4.5"/></svg>';
  const cmp = anim(el('el', 'top:1096px;left:90px;width:900px;height:160px',
    `<div class="kicker">Envíos</div>
     ${[0, 1, 2, 3].map(i => `<div class="parcel" style="left:${i * 104}px">${PARCEL}${i ? '<div class="x"></div>' : ''}</div>`).join('')}
     <div style="position:absolute;right:0;top:12px;display:flex;align-items:center;gap:26px">
       <span class="num red" style="font-size:132px;position:relative">4<i class="strike"></i></span>
       <span class="num soft" style="font-size:80px;font-family:var(--body)">→</span>
       <span class="num green one" style="font-size:132px">1</span></div>`),
  inUp(13.45, 0.4, 40), outUp(15.86));
  const parcels = [...cmp.querySelectorAll('.parcel')];
  const strike = cmp.querySelector('.strike');
  anim(cmp.querySelector('.one'), pop(14.25, 0.4));
  updaters.push(t => {
    parcels.forEach((p, i) => {
      if (!i) {
        p.style.color = t > 14.2 ? 'var(--green)' : '';
        p.style.transform = `scale(${(1 + (t > 14.2 ? 0.14 * Math.exp(-(t - 14.2) * 8) : 0)).toFixed(4)})`;
        return;
      }
      p.querySelector('.x').style.transform = `rotate(-45deg) scaleX(${EASE.out(prog(t, 13.7 + i * 0.12, 0.22)).toFixed(3)})`;
      p.style.opacity = (1 - 0.7 * prog(t, 13.85 + i * 0.12, 0.25)).toFixed(3);
    });
    strike.style.transform = `scaleX(${EASE.out(prog(t, 14.0, 0.25)).toFixed(3)})`;
  });
  const chips = anim(el('el chips', 'top:1300px;left:90px;width:900px',
    ['<b>★</b>Tus discos prioritarios', '<b>◎</b>Envío a tu país', '<b>⇅</b>Filtros por precio']
      .map(c => `<span class="chip">${c}</span>`).join('')), outUp(15.86));
  [...chips.children].forEach((c, i) => anim(c, pop(14.5 + i * 0.12, 0.4)));

  /* ---------- 6 · Llamada a la acción (16–20 s) ---------- */
  maskLine('Discogs Wishlist', 862, 106, 16.35, 99);
  maskLine('Matcher', 974, 106, 16.47, 99, 'yellow');
  anim(el('el sub center', 'top:1104px;left:0;width:1080px;color:var(--ink);font-size:48px', 'Instalala gratis en 1 minuto.'), inUp(16.75, 0.45, 30));
  const urlBox = anim(el('el urlbox', 'top:1196px;left:90px;width:900px;height:108px', '<span></span><i></i>'), inUp(16.88, 0.4, 30));
  const urlText = urlBox.querySelector('span');
  const caret = urlBox.querySelector('i');
  anim(el('el kicker center', 'top:1346px;left:0;width:1080px', 'Chrome · Brave · en la compu'), inUp(17.55, 0.4, 20));
  updaters.push(t => {
    urlText.textContent = URL_TEXT.slice(0, Math.round(URL_TEXT.length * prog(t, 17.0, 1.0)));
    caret.style.opacity = (t >= 17.0 && t < 18.05) || Math.floor(t * 2.5) % 2 === 0 ? 1 : 0;
    const p = t > 18 ? pulse(t) : 0;
    urlBox.style.boxShadow = `0 0 ${Math.round(20 + 40 * p)}px rgba(242,194,27,${(0.1 + 0.25 * p).toFixed(3)})`;
  });

  /* ---------- Ajuste de anchos y API ---------- */
  stage.querySelectorAll('.h').forEach(node => {
    const r = document.createRange();
    r.selectNodeContents(node);
    const w = r.getBoundingClientRect().width;
    if (w > 904) node.style.fontSize = `${(parseFloat(getComputedStyle(node).fontSize) * 904) / w}px`;
  });
  function seek(t) {
    for (const tr of tracks) apply(tr.node, sample(tr.keys, t));
    for (const fn of updaters) fn(t);
  }
  window.seek = seek;
  window.DURATION = DURATION;
  const q = new URLSearchParams(location.search);
  seek(Number(q.get('t')) || 0);
  if (q.has('play')) {
    const t0 = performance.now();
    const loop = () => { seek(((performance.now() - t0) / 1000) % DURATION); requestAnimationFrame(loop); };
    loop();
  }
})();
