/**
 * Vinyl Stock Manager • Temas de un release para la pre-escucha (js/domain/release-tracks.js)
 * A partir de releases/{id} de la API de Discogs: los videos de YouTube que se pueden embeber,
 * nombrados con la posición del tracklist cuando se reconoce el tema ("A1 Exprés").
 */
(function (global) {
  const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

  // El título del video suele ser "Artista - Tema (Original Mix)": gana el tema más largo contenido en él.
  // Temas de menos de 3 letras no se usan (darían falsos positivos).
  function matchTrack(videoTitle, tracklist) {
    const v = norm(videoTitle);
    let best = null;
    let bestLen = 0;
    (tracklist || []).forEach(t => {
      const n = norm(t && t.title);
      if (n.length >= 3 && v.includes(n) && n.length > bestLen) { best = t; bestLen = n.length; }
    });
    return best ? { position: best.position || '', title: best.title } : null;
  }

  // extractYouTubeId: función que saca el id de 11 caracteres de una URL de YouTube (modals.js).
  // Discogs suele tener varios videos del mismo tema (subidas distintas, versiones en vivo, el disco
  // entero): queda uno por tema, en el orden del tracklist. Los videos que no se reconocen como un tema
  // van al final, sin repetir id ni título.
  function tracksFromRelease(data, extractYouTubeId = global.extractYouTubeId) {
    const tracklist = (data && data.tracklist) || [];
    const byTrack = new Map();   // índice en el tracklist → primer video de ese tema
    const others = [];
    const seenIds = new Set();
    const seenTitles = new Set();
    ((data && data.videos) || [])
      .filter(v => v && v.embed !== false) // Discogs marca los que YouTube no deja reproducir fuera de su sitio
      .forEach(v => {
        const id = extractYouTubeId(v.uri || '');
        if (!id || seenIds.has(id)) return;
        seenIds.add(id);
        const t = matchTrack(v.title, tracklist);
        if (t) {
          const at = tracklist.findIndex(x => x && x.title === t.title && (x.position || '') === t.position);
          if (!byTrack.has(at)) byTrack.set(at, { id, title: [t.position, t.title].filter(Boolean).join(' ') });
          return;
        }
        const key = norm(v.title);
        if (key && seenTitles.has(key)) return;
        if (key) seenTitles.add(key);
        others.push({ id, title: v.title || '' });
      });
    return [...[...byTrack.entries()].sort((x, y) => x[0] - y[0]).map(([, t]) => t), ...others];
  }

  const ReleaseTracks = { matchTrack, tracksFromRelease };
  global.ReleaseTracks = ReleaseTracks;
  if (typeof module !== 'undefined' && module.exports) module.exports = ReleaseTracks;
})(typeof window !== 'undefined' ? window : globalThis);
