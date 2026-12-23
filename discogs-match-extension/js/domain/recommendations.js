/**
 * Vinyl Stock Manager • Recomendaciones a partir de la lista de deseos (js/domain/recommendations.js)
 * Reglas puras, sin red ni DOM. Solo se recomienda por algo que se puede decir: el mismo artista o el mismo sello que
 * otros discos de la lista. Los estilos en común y cuánta gente lo quiere solo ordenan.
 *   tasteOf(wants, favorites) → { artists, labels, styles, total }: cuántos discos hay de cada uno.
 *   queriesFor(taste)         → qué buscar en Discogs: [{ kind: 'artist'|'label', name }].
 *   rank({ taste, items, have }) → [{ id, title, artist, …, reasons: [{ kind, name, n }] }], lo mejor primero.
 * wants y have son discos como los da Discogs (basic_information); items, resultados de su buscador.
 */
(function (global) {
  'use strict';

  const MAX_QUERIES = 14;  // de cada tipo
  const MAX_RESULTS = 120;
  const PER_ARTIST = 3, PER_LABEL = 4; // que no sea todo del mismo
  const NOT_AN_ARTIST = /^(various|unknown artist|no artist)( artists)?$/i;
  const NOT_A_LABEL = /^(not on label|white label|none)\b/i;

  const key = (name) => String(name || '').replace(/\*+$/, '').trim().toLowerCase(); // "Nombre*": variante que muestra Discogs
  const plain = (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\s*\(\d+\)/g, '').replace(/\*/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const displayName = (name) => String(name || '').replace(/\s*\(\d+\)$/, '').replace(/\*+$/, '');
  const infoOf = (record) => record.basic_information || record;

  function tasteOf(wants, favorites = new Set()) {
    const taste = { artists: new Map(), labels: new Map(), styles: new Map(), total: (wants || []).length };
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
      once((info.artists || []).map(a => a.name)).filter(n => !NOT_AN_ARTIST.test(displayName(n))).forEach(n => count(taste.artists, n, favorite));
      once((info.labels || []).map(l => l.name)).filter(n => !NOT_A_LABEL.test(n)).forEach(n => count(taste.labels, n, favorite));
      once(info.styles).forEach(n => count(taste.styles, n, favorite));
    });
    return taste;
  }

  const weight = (entry) => entry.n + entry.favorites; // un favorito vale doble

  function queriesFor(taste) {
    const top = (map, kind) => [...map.values()].sort((a, b) => weight(b) - weight(a)).slice(0, MAX_QUERIES).map(e => ({ kind, name: e.name }));
    return [...top(taste.artists, 'artist'), ...top(taste.labels, 'label')];
  }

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

  function rank({ taste, items, have }) {
    const alreadyHave = haveIndex(have);
    const groups = new Map(); // artista + título → la edición más buscada
    (items || []).forEach(item => {
      if (!item || !item.id || (item.type && item.type !== 'release')) return;
      const names = splitTitle(item.title);
      if (!names.artist || !names.title || alreadyHave(item, names)) return;
      const mine = item.user_data || {};
      if (mine.in_wantlist || mine.in_collection) return;

      const artists = [...new Set(artistsIn(names.artist))].map(k => taste.artists.get(k)).filter(Boolean);
      const labels = [...new Set((item.label || []).map(key))].map(k => taste.labels.get(k)).filter(Boolean);
      const styles = (item.style || []).map(s => taste.styles.get(key(s))).filter(Boolean);
      // Un sello grande edita de todo: por el sello solo, además tiene que ser de un estilo de la lista.
      if (!artists.length && !(labels.length && styles.length)) return;

      const best = (entries) => entries.reduce((a, b) => (a && weight(a) >= weight(b) ? a : b), null);
      const artist = best(artists), label = best(labels), style = best(styles);
      const want = Number(item.community && item.community.want) || 0;
      const reco = {
        id: item.id, title: names.title, artist: displayName(names.artist), year: item.year || '', country: item.country || '',
        image: /spacer/.test(item.cover_image || '') ? '' : (item.cover_image || item.thumb || ''),
        label: (item.label || [])[0] || '', catno: item.catno || '', formats: (item.format || []).join(', '),
        styles: item.style || [], want, have: Number(item.community && item.community.have) || 0,
        reasons: [artist && { kind: 'artist', name: displayName(artist.name), n: artist.n }, label && { kind: 'label', name: label.name, n: label.n }].filter(Boolean),
        score: (artist ? 3 * Math.log2(1 + weight(artist)) : 0) + (label ? 2 * Math.log2(1 + weight(label)) : 0) +
          (style ? 3 * style.n / taste.total : 0) + 0.5 * Math.log10(1 + want)
      };
      const group = `${plain(names.artist)}|${plain(names.title)}`;
      const prev = groups.get(group);
      if (!prev || reco.want > prev.want) groups.set(group, reco);
    });

    const used = new Map();
    const room = (name, max) => { const n = used.get(name) || 0; used.set(name, n + 1); return n < max; };
    return [...groups.values()].sort((a, b) => b.score - a.score || b.want - a.want)
      .filter(r => room('a:' + key(r.artist), PER_ARTIST) && room('l:' + key(r.label), PER_LABEL))
      .slice(0, MAX_RESULTS);
  }

  const Recommendations = { tasteOf, queriesFor, rank };
  global.Recommendations = Recommendations;
  if (typeof module !== 'undefined' && module.exports) module.exports = Recommendations;
})(typeof window !== 'undefined' ? window : globalThis);
