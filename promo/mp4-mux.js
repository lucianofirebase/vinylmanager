'use strict';
/* Muxer MP4 mínimo: una pista H.264 (avcC) y una AAC (esds), muestras intercaladas por segundo
   y moov al principio ("faststart", lo que piden Instagram/TikTok para subir rápido). */

const u8 = v => Buffer.from([v & 255]);
const u16 = v => { const b = Buffer.alloc(2); b.writeUInt16BE(v & 0xffff); return b; };
const u24 = v => Buffer.from([(v >> 16) & 255, (v >> 8) & 255, v & 255]);
const u32 = v => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; };
const zeros = n => Buffer.alloc(n);
const str = s => Buffer.from(s, 'latin1');
const box = (type, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([u32(body.length + 8), str(type), body]); };
const fullBox = (type, version, flags, ...parts) => box(type, u8(version), u24(flags), ...parts);
const MATRIX = Buffer.concat([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32));
// Descriptor MPEG-4 con longitud en 4 bytes (válida para < 128 bytes, nuestro caso)
const descriptor = (tag, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([u8(tag), Buffer.from([0x80, 0x80, 0x80, body.length]), body]); };

function avc1Entry(w, h, avcC) {
  return box('avc1', zeros(6), u16(1), u16(0), u16(0), zeros(12), u16(w), u16(h), u32(0x00480000), u32(0x00480000),
    u32(0), u16(1), zeros(32), u16(0x0018), u16(0xffff), box('avcC', avcC), box('pasp', u32(1), u32(1)));
}
function mp4aEntry(sr, channels, asc, bitrate) {
  const dcd = descriptor(0x04, u8(0x40), u8(0x15), u24(0), u32(bitrate), u32(bitrate), descriptor(0x05, asc));
  const esd = descriptor(0x03, u16(0), u8(0), dcd, descriptor(0x06, u8(0x02)));
  return box('mp4a', zeros(6), u16(1), zeros(8), u16(channels), u16(16), u16(0), u16(0), u32(sr * 65536), fullBox('esds', 0, 0, esd));
}
function runLength(values) { // [[cuenta, valor], …]
  const out = [];
  for (const v of values) { const last = out[out.length - 1]; if (last && last[1] === v) last[0]++; else out.push([1, v]); }
  return out;
}

function trak(tr, id, movieDuration) {
  const isVideo = tr.kind === 'vide';
  const mediaDuration = tr.durations.reduce((a, b) => a + b, 0);
  const stts = runLength(tr.durations);
  const stsc = [];
  tr.chunkCounts.forEach((n, i) => { if (!stsc.length || stsc[stsc.length - 1][1] !== n) stsc.push([i + 1, n]); });
  const stbl = box('stbl',
    fullBox('stsd', 0, 0, u32(1), tr.entry),
    fullBox('stts', 0, 0, u32(stts.length), ...stts.flatMap(([n, d]) => [u32(n), u32(d)])),
    ...(isVideo ? [fullBox('stss', 0, 0, u32(tr.keys.length), ...tr.keys.map(u32))] : []),
    fullBox('stsc', 0, 0, u32(stsc.length), ...stsc.flatMap(([first, n]) => [u32(first), u32(n), u32(1)])),
    fullBox('stsz', 0, 0, u32(0), u32(tr.sizes.length), ...tr.sizes.map(u32)),
    fullBox('stco', 0, 0, u32(tr.offsets.length), ...tr.offsets.map(u32)));
  const minf = box('minf',
    isVideo ? fullBox('vmhd', 0, 1, u16(0), zeros(6)) : fullBox('smhd', 0, 0, u16(0), u16(0)),
    box('dinf', fullBox('dref', 0, 0, u32(1), fullBox('url ', 0, 1))),
    stbl);
  const mdia = box('mdia',
    fullBox('mdhd', 0, 0, u32(0), u32(0), u32(tr.timescale), u32(mediaDuration), u16(0x55c4), u16(0)),
    fullBox('hdlr', 0, 0, u32(0), str(tr.kind), zeros(12), str(isVideo ? 'VideoHandler' : 'SoundHandler'), u8(0)),
    minf);
  const tkhd = fullBox('tkhd', 0, 3, u32(0), u32(0), u32(id), u32(0), u32(movieDuration), zeros(8),
    u16(0), u16(isVideo ? 0 : 1), u16(isVideo ? 0 : 0x0100), u16(0), MATRIX, u32((tr.width || 0) * 65536), u32((tr.height || 0) * 65536));
  return box('trak', tkhd, mdia);
}

/**
 * @param {{width:number,height:number,fps:number,
 *   video:{desc:Buffer,samples:{ts:number,key:boolean,data:Buffer}[]},
 *   audio:{sampleRate:number,channels:number,bitrate:number,desc:Buffer,samples:{ts:number,data:Buffer}[]}}} o
 *   ts en microsegundos, como los da WebCodecs.
 */
function muxMp4({ width, height, fps, video, audio }) {
  video.samples.forEach((s, i) => {
    if (i && s.ts <= video.samples[i - 1].ts) throw new Error('Cuadros fuera de orden (B-frames): haría falta ctts.');
  });
  const vScale = fps * 1000;
  const tracks = [
    { kind: 'vide', timescale: vScale, width, height, entry: avc1Entry(width, height, video.desc), samples: video.samples,
      durations: video.samples.map(() => 1000), keys: video.samples.flatMap((s, i) => (s.key ? [i + 1] : [])) },
    { kind: 'soun', timescale: audio.sampleRate, entry: mp4aEntry(audio.sampleRate, audio.channels, audio.desc, audio.bitrate),
      samples: audio.samples, durations: audio.samples.map(() => 1024) },
  ];
  // Intercalado: un chunk por pista y por segundo
  const seconds = Math.ceil(Math.max(...tracks.map(tr => tr.samples[tr.samples.length - 1].ts)) / 1e6) + 1;
  const order = [];
  for (const tr of tracks) { tr.sizes = tr.samples.map(s => s.data.length); tr.chunkCounts = []; tr.offsets = []; }
  for (let s = 0; s < seconds; s++) {
    for (const tr of tracks) {
      const inSec = tr.samples.filter(x => Math.floor(Math.max(0, x.ts) / 1e6) === s);
      if (inSec.length) { order.push({ tr, samples: inSec }); tr.chunkCounts.push(inSec.length); }
    }
  }
  const durationMs = tr => Math.round((tr.durations.reduce((a, b) => a + b, 0) * 1000) / tr.timescale);
  const movieDuration = Math.max(...tracks.map(durationMs));
  const ftyp = box('ftyp', str('isom'), u32(512), str('isom'), str('iso2'), str('avc1'), str('mp41'));
  const buildMoov = () => box('moov',
    fullBox('mvhd', 0, 0, u32(0), u32(0), u32(1000), u32(movieDuration), u32(0x10000), u16(0x0100), zeros(10), MATRIX, zeros(24), u32(3)),
    ...tracks.map((tr, i) => trak(tr, i + 1, durationMs(tr))));
  for (const tr of tracks) tr.offsets = tr.chunkCounts.map(() => 0);
  const moovSize = buildMoov().length; // los offsets no cambian el tamaño
  let offset = ftyp.length + moovSize + 8;
  const counters = new Map(tracks.map(tr => [tr, 0]));
  for (const c of order) {
    const idx = counters.get(c.tr);
    c.tr.offsets[idx] = offset;
    counters.set(c.tr, idx + 1);
    offset += c.samples.reduce((a, s) => a + s.data.length, 0);
  }
  const payload = Buffer.concat(order.flatMap(c => c.samples.map(s => s.data)));
  return Buffer.concat([ftyp, buildMoov(), u32(payload.length + 8), str('mdat'), payload]);
}

module.exports = { muxMp4 };
