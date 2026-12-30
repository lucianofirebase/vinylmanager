/**
 * Vinyl Stock Manager • Recomendaciones a partir de la lista de deseos (js/domain/recommendations.js)
 * Reglas puras, sin red ni DOM. Solo se recomienda por algo que se puede decir: el mismo artista, el mismo sello o, si se
 * piden artistas o sellos nuevos, el mismo estilo que otros discos de la lista. Que lo quiera mucha gente no suma: solo
 * desempata entre los que se parecen igual a la lista.
 *   tasteOf(wants, favorites)   → { artists, labels, styles, years, total }: cuántos discos hay de cada uno.
 *   stylesOf(wants)             → [{ name, n }], los estilos de la lista, el más repetido primero.
 *   queriesFor(taste, criteria) → qué buscar en Discogs: [{ kind: 'artist'|'label'|'style', name, style?, year? }].
 *   rank({ taste, items, have, criteria }) → [{ id, title, artist, …, reasons: [{ kind, name, n }] }], lo mejor primero.
 * criteria: { artists, labels: 'any' | 'mine' (de la lista) | 'new' (ni en la lista ni en have), style: '' | uno | NEW_STYLES,
 *             reach: cuánta gente, como mucho, lo tiene o lo quiere; 0 sin límite }.
 * wants y have son discos como los da Discogs (basic_information); items, resultados de su buscador.
 * También da lo que comparte con js/domain/shared-taste.js: haveIndex, albumOf, groupOf, splitTitle, displayName, cardOf
 * y spread. isArtist lo usa también release-tracks.js.
 */
(function (global) {
  'use strict';

  const MAX_QUERIES = 14;  // de cada tipo
  const MAX_RESULTS = 120;
  const NEW_STYLES = '*new';
  const ANY = { artists: 'any', labels: 'any', style: '', reach: 0 };
  const PER_ARTIST = 3, PER_LABEL = 4; // que no sea todo del mismo
  const NOT_AN_ARTIST = /^(various|unknown artist|no artist)( artists)?$/i;
  const NOT_A_LABEL = /^(not on label|white label|none)\b/i;

  const key = (name) => String(name || '').replace(/\*+$/, '').trim().toLowerCase(); // "Nombre*": variante que muestra Discogs
  const plain = (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\s*\(\d+\)/g, '').replace(/\*/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const displayName = (name) => String(name || '').replace(/\s*\(\d+\)$/, '').replace(/\*+$/, '');
  const isArtist = (name) => Boolean(name) && !NOT_AN_ARTIST.test(displayName(name)); // "Various" o "Unknown Artist" no dicen de quién es
  const infoOf = (record) => record.basic_information || record;

  function tasteOf(wants, favorites = new Set()) {
    const taste = { artists: new Map(), labels: new Map(), styles: new Map(), years: new Map(), total: (wants || []).length };
    const count = (map, name, favorite) => {
      const entry = map.get(key(name)) || { name, n: 0, favorites: 0 };
      entry.n++;
      if (favorite) entry.favorites++;
      map.set(key(name), entry);
    };
    (wants || []).forEach(w => {
      const info = infoOf(w);
      const favorite = favorites.has(String(info.id));
      const once = (list) => [...new Map((list || []).filter(Boolean).map(name => [key(name), name])).values()];
      once((info.artists || []).map(a => a.name)).filter(isArtist).forEach(n => count(taste.artists, n, favorite));
      once((info.labels || []).map(l => l.name)).filter(n => !NOT_A_LABEL.test(n)).forEach(n => count(taste.labels, n, favorite));
      once(info.styles).forEach(n => {
        count(taste.styles, n, favorite);
        if (Number(info.year) > 0) count(taste.years, `${n}|${info.year}`, favorite); // de qué años le gusta ese estilo
      });
    });
    return taste;
  }

  const weight = (entry) => entry.n + entry.favorites; // un favorito vale doble

  const heaviest = (entries) => [...entries].sort((a, b) => weight(b) - weight(a));
  const stylesOf = (wants) => heaviest(tasteOf((wants || []).map(w => ({ styles: infoOf(w).styles }))).styles.values()).map(({ name, n }) => ({ name, n }));

  function queriesFor(taste, { artists, labels, style, reach } = ANY) {
    const chosen = style && style !== NEW_STYLES ? style : '';
    const top = (map, kind) => heaviest(map.values()).slice(0, MAX_QUERIES).map(e => ({ kind, name: e.name, ...(chosen && { style: chosen }) }));
    const byStyle = () => {
      const ours = (name) => !chosen || key(name) === key(chosen);
      const years = heaviest(taste.years.values()).map(e => { const at = e.name.lastIndexOf('|'); return { kind: 'style', name: e.name.slice(0, at), year: Number(e.name.slice(at + 1)) }; });
      const byYear = years.filter(q => ours(q.name));
      // Un estilo entero tiene más discos de los que Discogs muestra: no llega a los poco conocidos. Con el año, sí.
      const whole = (name) => !reach || !byYear.some(q => key(q.name) === key(name));
      return [...heaviest(taste.styles.values()).filter(e => ours(e.name) && whole(e.name)).slice(0, MAX_QUERIES).map(e => ({ kind: 'style', name: e.name })),
        ...byYear.slice(0, MAX_QUERIES)];
    };
    const own = artists === 'mine' || labels === 'mine';
    return [
      ...(artists === 'mine' || (artists === 'any' && labels !== 'mine') ? top(taste.artists, 'artist') : []),
      ...(labels === 'mine' || (labels === 'any' && artists !== 'mine') ? top(taste.labels, 'label') : []),
      // Con algo nuevo y nada fijado en lo de la lista, se parte de sus estilos. A estilos nuevos no se llega por ahí.
      ...(!own && (artists === 'new' || labels === 'new') && style !== NEW_STYLES ? byStyle() : [])
    ];
  }

  // known: todo lo que hay en la lista y la colección. Lo que no se puede saber no se da por nuevo: "Various", un nombre
  // con * (es la variante de otro), un disco sin sello o sin estilo.
  const isNewArtist = (text, known) => !text.includes('*') && !NOT_AN_ARTIST.test(displayName(text)) && !artistsIn(text).some(k => known.artists.has(k));
  const isNewLabel = (labels, known) => labels.length > 0 && !labels.some(l => NOT_A_LABEL.test(l) || known.labels.has(key(l)));
  const isNewStyle = (styles, known) => styles.length > 0 && !styles.some(s => known.styles.has(key(s)));

  // El buscador devuelve "Artista - Título".
  function splitTitle(text) {
    const at = String(text || '').indexOf(' - ');
    return at < 0 ? { artist: '', title: String(text || '').trim() } : { artist: text.slice(0, at).trim(), title: text.slice(at + 3).trim() };
  }

  const artistsIn = (text) => [text, ...text.split(/\s*(?:,|&|\/|\+|\s(?:and|vs\.?|feat\.?|ft\.?|with|presents|pres\.?|x)\s)\s*/i)].map(key);

  // Lo que ya está en la lista o la colección, en cualquier edición: por id, o por mismo título y artista.
  function haveIndex(have) {
    const ids = new Set(), byTitle = new Map();
    (have || []).forEach(r => {
      const info = infoOf(r);
      ids.add(String(info.id));
      const title = plain(info.title);
      byTitle.set(title, (byTitle.get(title) || []).concat((info.artists || []).map(a => plain(a.name))));
    });
    return (item, names) => ids.has(String(item.id)) ||
      (byTitle.get(plain(names.title)) || []).some(a => a && ` ${plain(names.artist)} `.includes(` ${a} `));
  }

  const community = (item) => ({ want: Number(item.community && item.community.want) || 0, have: Number(item.community && item.community.have) || 0 });
  const groupOf = (names) => `${plain(names.artist)}|${plain(names.title)}`;
  // Las ediciones de un mismo disco comparten master_id; con 0, es la única. Si no vino, por artista y título.
  const albumOf = (item, names) => (item.master_id ? 'm' + item.master_id : item.master_id === 0 ? 'r' + item.id : groupOf(names || splitTitle(item.title)));

  function rank({ taste, items, have, criteria = ANY }) {
    // Los que pasan el límite en alguna edición: Discogs cuenta cada una por separado.
    const wellKnown = new Set((items || []).filter(item => item && criteria.reach && Math.max(...Object.values(community(item))) > criteria.reach).map(item => albumOf(item)));
    const alreadyHave = haveIndex(have);
    const known = tasteOf(have);
    const anyNew = criteria.artists === 'new' || criteria.labels === 'new';
    const newStyles = criteria.style === NEW_STYLES;
    const groups = new Map(); // artista + título → la edición más buscada
    (items || []).forEach(item => {
      if (!item || !item.id || (item.type && item.type !== 'release')) return;
      const names = splitTitle(item.title);
      if (!names.artist || !names.title || alreadyHave(item, names)) return;
      if (wellKnown.has(albumOf(item))) return;
      const mine = item.user_data || {};
      if (mine.in_wantlist || mine.in_collection) return;

      const artists = [...new Set(artistsIn(names.artist))].map(k => taste.artists.get(k)).filter(Boolean);
      const labels = [...new Set((item.label || []).map(key))].map(k => taste.labels.get(k)).filter(Boolean);
      const styles = (item.style || []).map(s => taste.styles.get(key(s))).filter(Boolean);
      if (criteria.artists === 'mine' && !artists.length) return;
      if (criteria.artists === 'new' && !isNewArtist(names.artist, known)) return;
      if (criteria.labels === 'mine' && !labels.length) return;
      if (criteria.labels === 'new' && !isNewLabel(item.label || [], known)) return;
      if (newStyles && !isNewStyle(item.style || [], known)) return;
      if (criteria.style && !newStyles && !(item.style || []).some(s => key(s) === key(criteria.style))) return;
      // Un sello grande edita de todo: por el sello solo, además tiene que ser de un estilo de la lista.
      if (!artists.length && !(labels.length && (styles.length || newStyles)) && !(anyNew && styles.length)) return;

      const best = (entries) => entries.reduce((a, b) => (a && weight(a) >= weight(b) ? a : b), null);
      const artist = best(artists), label = best(labels), style = best(styles);
      const reco = {
        ...cardOf(item, names), ...community(item),
        reasons: [artist && { kind: 'artist', name: displayName(artist.name), n: artist.n }, label && { kind: 'label', name: label.name, n: label.n },
          !artist && !label && { kind: 'style', name: style.name, n: style.n }].filter(Boolean),
        score: (artist ? 3 * Math.log2(1 + weight(artist)) : 0) + (label ? 2 * Math.log2(1 + weight(label)) : 0) +
          (style ? 3 * style.n / taste.total : 0)
      };
      const group = groupOf(names);
      const prev = groups.get(group);
      if (!prev || reco.want > prev.want) groups.set(group, reco);
    });

    return spread([...groups.values()].sort((a, b) => b.score - a.score || b.want - a.want)).slice(0, MAX_RESULTS);
  }

  // Lo que muestra la tarjeta de un disco.
  const cardOf = (item, names) => ({
    id: item.id, title: names.title, artist: displayName(names.artist), year: item.year || '', country: item.country || '',
    image: /spacer/.test(item.cover_image || '') ? '' : (item.cover_image || item.thumb || ''),
    label: (item.label || [])[0] || '', catno: item.catno || '', formats: (item.format || []).join(', '), styles: item.style || []
  });

  // Que no sea todo del mismo artista ni del mismo sello. Con various: "Various" y "Not On Label" no cuentan como uno.
  function spread(recos, { various = false } = {}) {
    const used = new Map();
    const room = (name, max) => { const n = used.get(name) || 0; used.set(name, n + 1); return n < max; };
    return recos.filter(r => ((various && NOT_AN_ARTIST.test(r.artist)) || room('a:' + key(r.artist), PER_ARTIST)) &&
      ((various && NOT_A_LABEL.test(r.label)) || room('l:' + key(r.label), PER_LABEL)));
  }

  const Recommendations = { NEW_STYLES, PER_ARTIST, PER_LABEL, tasteOf, stylesOf, queriesFor, rank, haveIndex, albumOf, groupOf, splitTitle, displayName, isArtist, cardOf, spread };
  global.Recommendations = Recommendations;
  if (typeof module !== 'undefined' && module.exports) module.exports = Recommendations;
})(typeof window !== 'undefined' ? window : globalThis);
