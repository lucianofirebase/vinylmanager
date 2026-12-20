/**
 * Vinyl Stock Manager • Temas de un release para la pre-escucha (js/domain/release-tracks.js)
 * A partir de releases/{id} de la API de Discogs: los videos de YouTube que se pueden embeber,
 * nombrados con la posición del tracklist cuando se reconoce el tema ("A1 Exprés").
 * apple (opcional): array alineado con el tracklist con la URL del adelanto de Apple Music de cada tema
 * (js/infrastructure/apple-previews.js); un tema sin video pero con adelanto se escucha con ese audio.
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
  function collect(data, extractYouTubeId) {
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
          if (!byTrack.has(at)) byTrack.set(at, { id, title: label(t) });
          return;
        }
        const key = norm(v.title);
        if (key && seenTitles.has(key)) return;
        if (key) seenTitles.add(key);
        others.push({ id, title: v.title || '' });
      });
    return { tracklist, byTrack, others };
  }
  const label = (t) => [t.position, t.title].filter(Boolean).join(' ');

  // Temas del tracklist sin video que tienen adelanto de Apple: índice → { audio, title, source }.
  function appleByTrack(tracklist, byTrack, apple) {
    const out = new Map();
    (apple || []).forEach((url, i) => {
      const t = tracklist[i];
      if (url && t && t.title && !byTrack.has(i)) out.set(i, { audio: url, title: label(t), source: 'apple' });
    });
    return out;
  }

  function tracksFromRelease(data, extractYouTubeId = global.extractYouTubeId, apple = []) {
    const { tracklist, byTrack, others } = collect(data, extractYouTubeId);
    const all = new Map([...byTrack, ...appleByTrack(tracklist, byTrack, apple)]);
    return [...[...all.entries()].sort((x, y) => x[0] - y[0]).map(([, t]) => t), ...others];
  }

  // Temas del tracklist que no tienen video para escuchar (la pre-escucha los muestra como no disponibles).
  // Se saltean los encabezados de lado/sección (type_ 'heading' o 'index').
  function tracksWithoutVideo(data, extractYouTubeId = global.extractYouTubeId, apple = []) {
    const { tracklist, byTrack } = collect(data, extractYouTubeId);
    return tracklist
      .map((t, i) => (t && t.title && (!t.type_ || t.type_ === 'track') && !byTrack.has(i) && !(apple || [])[i] ? { title: label(t) } : null))
      .filter(Boolean);
  }

  // El tracklist completo, para mostrar qué trae el disco (inspector): encabezados de lado/sección como
  // { heading }, y cada tema { position, title, duration, videoId } (videoId: su video para escuchar, o '').
  // Los temas con partes (type_ 'index', ej. una suite) van seguidos de sus partes con sub: true.
  function fullTracklist(data, extractYouTubeId = global.extractYouTubeId, apple = []) {
    const { tracklist, byTrack } = collect(data, extractYouTubeId);
    const rows = [];
    tracklist.forEach((t, i) => {
      if (!t || !t.title) return;
      if (t.type_ === 'heading') { rows.push({ heading: t.title }); return; }
      const video = byTrack.get(i);
      const row = { position: t.position || '', title: t.title, duration: t.duration || '', videoId: video ? video.id : '' };
      if (!video && (apple || [])[i]) row.apple = apple[i];
      rows.push(row);
      (t.type_ === 'index' ? t.sub_tracks || [] : []).forEach(s => {
        if (s && s.title) rows.push({ position: s.position || '', title: s.title, duration: s.duration || '', videoId: '', sub: true });
      });
    });
    return rows;
  }

  // ¿Hace falta buscar adelantos de Apple? Solo si algún tema no tiene video.
  function needsApple(data, extractYouTubeId = global.extractYouTubeId) {
    return tracksWithoutVideo(data, extractYouTubeId).length > 0;
  }

  // Salidas cuando no se puede escuchar acá: buscar el disco en YouTube o abrir su página en Discogs.
  function searchLinks({ releaseId, artist, title } = {}) {
    const query = [artist, title].filter(Boolean).join(' ');
    return {
      youtube: `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
      discogs: releaseId ? `https://www.discogs.com/release/${encodeURIComponent(releaseId)}` : ''
    };
  }

  const ReleaseTracks = { matchTrack, tracksFromRelease, tracksWithoutVideo, fullTracklist, needsApple, searchLinks };
  global.ReleaseTracks = ReleaseTracks;
  if (typeof module !== 'undefined' && module.exports) module.exports = ReleaseTracks;
})(typeof window !== 'undefined' ? window : globalThis);
