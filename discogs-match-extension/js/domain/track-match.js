/**
 * Vinyl Stock Manager • Qué video es de cada tema (js/domain/track-match.js)
 * En Discogs los videos son del disco, no de cada tema: lo único que los une es el título, que casi nunca está escrito igual
 * ("Lonely (Original Mix)" / "Lonely", "Rmx" / "Remix", "Supa Spees" / "Supaspees", "Oh Oh (Purpose EP)").
 * Cada video va al tema que mejor coincide. Si hay duda (dos temas que se llaman igual, un remix que el video no nombra)
 * no va a ninguno: queda suelto y se escucha con su propio título.
 *
 * assign({ title, artists, tracks: [{ title, position, artists }], videos: [título] })
 *   → { byTrack: Map(número de tema → número de video), loose: [números de los videos que no se reconocen] }
 */
(function (global) {
  'use strict';

  const SPELLED = { 'œ': 'oe', 'æ': 'ae', 'ø': 'o', 'ß': 'ss', 'ł': 'l', 'đ': 'd', 'ı': 'i' };
  // Como se compara: sin mayúsculas, tildes, signos ni apóstrofos, en cualquier alfabeto. Entre espacios, para no cortar palabras.
  function words(text) {
    const t = String(text || '').replace(/['’‘`´]/g, '').replace(/º/g, '°').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFKC')
      .replace(/[œæøßłđı]/g, c => SPELLED[c]).replace(/&/g, ' and ').replace(/[^\p{L}\p{M}\p{N}°]+/gu, ' ').trim()
      .replace(/\b(?:rmxd?|remixed)\b/g, 'remix').replace(/\bpt\b/g, 'part').replace(/\b(?:ft|featuring)\b/g, 'feat');
    return t && ` ${t} `;
  }
  const squash = (w) => w.replace(/ /g, '');
  const EASTERN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u; // se escriben sin espacios entre palabras

  const readVideo = (title) => ({ raw: words(title), pieces: String(title || '').split(/\s-|-\s|[–—−~:|/\\"“”«»「」『』()[\],]/).map(words) });

  // ¿El video dice ese nombre? Los de una o dos letras, solo si están solos entre signos ("Artista: O").
  function says(video, name) {
    const s = squash(name), eastern = EASTERN.test(s);
    if (!s) return false;
    if (s.length < (eastern ? 2 : 3)) return video.pieces.includes(name);
    if (video.raw.includes(name)) return true;
    if (eastern) return squash(video.raw).includes(s);
    return s.length >= 6 && new RegExp(` ${[...s].join(' ?')} `, 'u').test(video.raw); // juntas o separadas
  }

  const SAME_AS_PLAIN = /^ (?:original|original mix|original version|main mix|album version) $/;
  const ANOTHER_TAKE = / (?:remix|rework|dub|edit|instrumental|acapella|accapella|vip|live|reprise|beats) /;
  const ANY_MIX = / (?:re)?mix /;

  // "Scream (Ana Rmx)" → el nombre solo, y lo que aclara entre paréntesis. "(Don't) Take" no aclara nada: es el nombre.
  function readTrack(t) {
    const title = String(t.title || '').trim(), notes = [];
    const base = words(title.replace(/(?!^)[([]([^)\]]*)[)\]]/g, (m, note) => { notes.push(words(note)); return ' '; })) || words(title);
    return { full: words(title), base, notes: notes.filter(n => n && !SAME_AS_PLAIN.test(n)), position: words(t.position).trim(), artists: (t.artists || []).map(words) };
  }

  // Letras de la aclaración que el video dice, o 0 si no la dice. "Si Bego Remix" y "Si Bego Mix" son lo mismo.
  function noteSaid(video, note) {
    if (ANY_MIX.test(note) && !/ (?:re)?mix | rework /.test(video.raw)) return 0; // "Ana - Tema" no es el remix de Ana
    const own = note.trim().split(' ').filter(w => !/^(?:mix|remix|version|by|the)$/.test(w));
    const need = own.length ? own : note.trim().split(' ');
    return need.every(w => video.raw.includes(` ${w} `)) ? need.join(' ').length : 0;
  }

  // Cuánto coincide (en letras). onlyOne: ningún otro tema del disco tiene ese nombre con otra aclaración.
  function score(video, track, onlyOne) {
    if (says(video, track.full)) return track.full.length;
    if (!says(video, track.base)) return 0;
    const said = track.notes.map(n => noteSaid(video, n));
    if (said.every(Boolean)) return track.base.length + said.reduce((a, n) => a + n, 0);
    return onlyOne && !track.notes.some(n => ANOTHER_TAKE.test(n)) ? track.base.length - 1 : 0;
  }

  // Posición dicha en el título: "A2" suelto; la de una letra, solo entre signos, después del nombre o como "side A".
  const saysPosition = (video, { position: p, base }) => Boolean(p) && (/^[a-z]+\d+$/.test(p) ? video.raw.includes(` ${p} `)
    : video.pieces.includes(` ${p} `) || video.raw.includes(`${base}${p} `) || video.raw.includes(` side ${p} `) || video.raw.includes(` ${p} side `));

  // Temas que se llaman igual ("Untitled"): cuál es lo dice la posición o, si es de otro artista, su nombre.
  function pickAmongEqual(video, equal) {
    const placed = equal.filter(t => saysPosition(video, t));
    if (placed.length) return placed.length === 1 ? placed[0] : null;
    const signed = equal.filter(t => t.artists.some(a => says(video, a)));
    return signed.length === 1 && says(video, signed[0].base) ? signed[0] : null;
  }

  function assign({ title, artists = [], tracks = [], videos = [] }) {
    const list = tracks.map((t, index) => ({ ...readTrack(t), index })).filter(t => t.base);
    const sameAs = (t) => list.filter(o => o.base === t.base && o.notes.join() === t.notes.join());
    const discName = words(title).replace(/ (?:ep|lp|e p|l p|album) $/, ' ');
    const names = [...new Set([...artists.map(words), ...list.flatMap(t => t.artists)])].filter(Boolean);
    const without = (video, text) => (text.trim() ? { ...video, raw: video.raw.split(text).join(' ') } : video);

    function trackOf(videoTitle) {
      const whole = readVideo(videoTitle);
      // "Velvet EP" es el disco, no el tema "Velvet".
      const video = discName.trim() ? { ...whole, raw: whole.raw.replace(new RegExp(`${discName}(?:ep|lp|e p|l p|album) `, 'gu'), ' ') } : whole;
      let hits = [];
      list.forEach(t => {
        const equal = sameAs(t);
        if (equal.length > 1) {
          if (pickAmongEqual(video, equal) === t) hits.push({ t, points: t.base.length });
          return;
        }
        // Un tema que se llama como el artista: tiene que decirlo además del nombre del artista.
        const asArtist = names.find(n => n.includes(t.base));
        const points = score(asArtist ? { ...video, raw: video.raw.replace(asArtist, ' ') } : video, t, list.filter(o => o.base === t.base).length === 1);
        if (points) hits.push({ t, points });
      });
      // El nombre del disco suele estar en todos sus videos: si además nombra otro tema, es de ese.
      const rest = hits.filter(h => h.t.base !== discName && says(without(video, discName), h.t.base));
      if (rest.length) hits = rest;
      const best = hits.sort((a, b) => b.points - a.points)[0];
      if (!best) return null;
      const extra = without(without(video, ' original mix '), best.t.full).raw;
      return { index: best.t.index, points: best.points - (!best.t.notes.length && (ANOTHER_TAKE.test(extra) || ANY_MIX.test(extra)) ? 0.5 : 0) };
    }

    const found = videos.map(trackOf), byTrack = new Map();
    found.forEach((f, v) => { if (f && (!byTrack.has(f.index) || f.points > found[byTrack.get(f.index)].points)) byTrack.set(f.index, v); });
    return { byTrack, loose: videos.map((_, v) => v).filter(v => !found[v]) };
  }

  const TrackMatch = { assign };
  global.TrackMatch = TrackMatch;
  if (typeof module !== 'undefined' && module.exports) module.exports = TrackMatch;
})(typeof window !== 'undefined' ? window : globalThis);
