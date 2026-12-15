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
  function tracksFromRelease(data, extractYouTubeId = global.extractYouTubeId) {
    return ((data && data.videos) || [])
      .filter(v => v && v.embed !== false) // Discogs marca los que YouTube no deja reproducir fuera de su sitio
      .map(v => {
        const t = matchTrack(v.title, data.tracklist);
        return { id: extractYouTubeId(v.uri || ''), title: t ? [t.position, t.title].filter(Boolean).join(' ') : (v.title || '') };
      })
      .filter(t => t.id);
  }

  const ReleaseTracks = { matchTrack, tracksFromRelease };
  global.ReleaseTracks = ReleaseTracks;
  if (typeof module !== 'undefined' && module.exports) module.exports = ReleaseTracks;
})(typeof window !== 'undefined' ? window : globalThis);
