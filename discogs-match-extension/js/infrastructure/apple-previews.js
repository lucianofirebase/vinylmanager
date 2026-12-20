/**
 * Vinyl Stock Manager • Adelantos de Apple Music (js/infrastructure/apple-previews.js)
 * Para los temas que no tienen video de YouTube en Discogs: busca el disco en el buscador público de Apple
 * (iTunes Search API: gratis, sin clave) y devuelve el adelanto de 30 s de cada tema.
 * Discogs muestra el mismo reproductor de Apple Music en la página del disco, pero no lo da por su API.
 * Se busca en la tienda de EE. UU. (la de Uruguay no tiene los adelantos). La búsqueda no permite CORS desde
 * una extensión: manifest.json tiene permiso para https://itunes.apple.com/*.
 * Solo se asocia un adelanto a un tema cuando el nombre coincide (nunca por número de orden: el vinilo puede
 * tener otros temas u otro orden que la versión digital), y el disco solo si coinciden artista y título. Resultado guardado por disco en
 * localStorage (CACHE_DAYS), también cuando no se encontró, para no repetir la búsqueda.
 *
 * find({ releaseId, artist, title, tracklist }) → array alineado con tracklist: URL del adelanto o ''.
 * pickAlbum / matchTracks: el criterio (puro, con tests).
 */
(function(global) {
  'use strict';

  const SEARCH_URL = 'https://itunes.apple.com/search';
  const LOOKUP_URL = 'https://itunes.apple.com/lookup';
  const CACHE_PREFIX = 'vsm_apple2_'; // con versión: si cambia cómo se asocian los temas, no se usa lo guardado antes
  const CACHE_DAYS = 14;
  const TIMEOUT_MS = 6000;
  const MIN_NAMED_MATCHES = 2; // compilados: al menos 2 temas con el mismo nombre (o todos, si son menos)

  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\(\d+\)$/, '').replace(/[^a-z0-9]+/g, ' ').trim();
  // "Mastermind - EP", "Tema - Single", "Disco (Deluxe Edition)" → "mastermind", "tema", "disco"
  const albumName = (s) => norm(String(s || '').replace(/\s+-\s+(ep|single)$/i, '').replace(/\s*[([](deluxe|remastered|expanded)[^)\]]*[)\]]/i, ''));
  // Discogs numera artistas repetidos: "Artista (2)".
  const artistName = (s) => norm(String(s || '').replace(/\s*\(\d+\)\s*$/, ''));

  // El disco de Apple que corresponde: mismo artista y mismo nombre de disco. Los compilados ("Various")
  // se aceptan solo si después coinciden los nombres de los temas (ver MIN_NAMED_MATCHES en find).
  function pickAlbum(albums, { artist, title }) {
    const a = artistName(artist);
    const t = albumName(title);
    if (!t || !a) return null;
    return (albums || []).find(al => {
      const aa = artistName(al.artistName);
      const sameArtist = aa === a || /^various/.test(a) && /^various/.test(aa);
      return albumName(al.collectionName) === t && sameArtist;
    }) || null;
  }

  // Tema por tema, solo por nombre (sin mayúsculas, tildes ni "(Original Mix)"). Los encabezados no cuentan.
  function matchTracks(tracklist, songs) {
    const clean = (s) => norm(String(s || '').replace(/\s*[([](original mix|original|radio edit|album version)[)\]]/i, ''));
    const playable = (tracklist || []).map((t, i) => ({ t, i })).filter(({ t }) => t && t.title && (!t.type_ || t.type_ === 'track'));
    const out = (tracklist || []).map(() => '');
    const used = new Set();
    playable.forEach(({ t, i }) => {
      const n = clean(t.title);
      const song = n && (songs || []).find(s => !used.has(s) && s.previewUrl && clean(s.trackName) === n);
      if (song) { used.add(song); out[i] = song.previewUrl; }
    });
    return out;
  }

  const storageOf = (st) => st || (typeof global.localStorage !== 'undefined' ? global.localStorage : null);
  function readCache(releaseId, st, now) {
    try {
      const c = JSON.parse(st.getItem(CACHE_PREFIX + releaseId) || 'null');
      return c && now - c.at < CACHE_DAYS * 864e5 ? c.previews : null;
    } catch (e) { return null; }
  }

  async function find({ releaseId, artist, title, tracklist } = {}, opts = {}) {
    const st = storageOf(opts.storage);
    const now = opts.now || Date.now();
    const empty = (tracklist || []).map(() => '');
    if (!title || !(tracklist || []).length) return empty;
    const cached = st && releaseId ? readCache(releaseId, st, now) : null;
    if (cached && cached.length === tracklist.length) return cached;
    // Con tiempo límite: si Apple no responde, la pre-escucha sigue sin adelantos (no queda esperando).
    const fetchJson = opts.fetchJson || (async (url) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
      try {
        const res = await global.fetch(url, { signal: ctrl.signal });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return await res.json();
      } finally { clearTimeout(timer); }
    });
    let previews = empty;
    try {
      const term = encodeURIComponent([artistName(artist), title].filter(Boolean).join(' '));
      const found = await fetchJson(`${SEARCH_URL}?term=${term}&entity=album&country=US&limit=10`);
      const album = pickAlbum(found && found.results, { artist, title });
      if (album) {
        const songs = await fetchJson(`${LOOKUP_URL}?id=${album.collectionId}&entity=song&country=US`);
        previews = matchTracks(tracklist, ((songs && songs.results) || []).filter(r => r.wrapperType === 'track'));
        const named = previews.filter(Boolean).length;
        const playable = tracklist.filter(t => t && t.title && (!t.type_ || t.type_ === 'track')).length;
        if (/^various/.test(artistName(artist)) && named < Math.min(MIN_NAMED_MATCHES, playable)) previews = empty;
      }
    } catch (e) {
      console.warn('[ApplePreviews] No se pudo consultar Apple:', e && e.message);
      return empty; // sin red o Apple no responde: no se guarda, se reintenta la próxima vez
    }
    if (st && releaseId) try { st.setItem(CACHE_PREFIX + releaseId, JSON.stringify({ at: now, previews })); } catch (e) {}
    return previews;
  }

  const ApplePreviews = { find, pickAlbum, matchTracks };
  global.ApplePreviews = ApplePreviews;
  if (typeof module !== 'undefined' && module.exports) module.exports = ApplePreviews;
})(typeof window !== 'undefined' ? window : globalThis);
