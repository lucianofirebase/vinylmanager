/**
 * Vinyl Stock Manager • Gente con tu gusto (js/domain/shared-taste.js)
 * Reglas puras, sin red ni DOM: qué tienen, y vos no, las personas que comparten discos con vos.
 *   closeTo(people, mine)        → quienes comparten MIN_SHARED discos o más: [{ shared, albums, items }], de más a menos
 *     parecido. shared cuenta solo discos que son el mismo para Discogs, no los que tienen el mismo nombre.
 *   rank({ people, mine, from }) → [{ id, title, artist, …, reasons: [{ kind: 'people', n, shared }] }], lo mejor primero:
 *     lo que tienen dos o más. n: cuántas lo tienen; shared: cuántos discos comparte con vos la más parecida de ellas.
 *   within(recos, reach)         → los que tiene y quiere hasta esa cantidad de gente; lo que no se sabe no pasa.
 * people: una lista de discos por persona, como los da Discogs en una colección (basic_information), sin su nombre.
 * mine: tu colección y tu lista. from: { kind: 'master' | 'release', id, title }, el disco de partida: no se recomienda.
 */
(function (global) {
  'use strict';

  const R = global.Recommendations;
  const MIN_SHARED = 3;
  const infoOf = (record) => record.basic_information || record;
  const namesOf = (info) => ({ artist: (info.artists || []).map(a => R.displayName(a.name)).join(', '), title: String(info.title || '').trim() });
  const albumOf = (info) => R.albumOf(info, namesOf(info));
  const isVinyl = (info) => (info.formats || []).some(f => f.name === 'Vinyl');

  function closeTo(people, mine) {
    const own = new Set((mine || []).map(infoOf).map(albumOf));
    return people.map(list => {
      const items = [...new Map((list || []).map(infoOf).filter(i => i.id && i.title).map(i => [i.id, i])).values()];
      const albums = new Set(items.map(albumOf));
      return { shared: [...albums].filter(a => own.has(a)).length, albums: albums.size, items };
    }).filter(p => p.shared >= MIN_SHARED).sort((a, b) => b.shared - a.shared);
  }

  // Los discos que son el de partida: por su número y, si esa edición no está entre lo leído, por artista y título.
  function startOf(people, from) {
    const name = from.title && R.groupOf(R.splitTitle(from.title));
    const same = (info) => (from.kind === 'master' ? info.master_id : info.id) === from.id || R.groupOf(namesOf(info)) === name;
    return new Set(people.flatMap(p => p.items).filter(same).map(albumOf));
  }

  function rank({ people, mine, from = {} }) {
    const alreadyHave = R.haveIndex(mine), start = startOf(people, from);
    const found = new Map();
    people.forEach(({ shared, albums, items }) => {
      // Tener mil discos y compartir diez dice menos que tener cien y compartir diez.
      const closeness = shared / Math.sqrt(albums);
      const counted = new Set(); // dos ediciones del mismo disco son una persona sola
      items.filter(i => isVinyl(i) && !start.has(albumOf(i)) && !alreadyHave(i, namesOf(i))).forEach(info => {
        const album = albumOf(info);
        if (counted.has(album)) return;
        counted.add(album);
        const entry = found.get(album) || { n: 0, shared: 0, score: 0, editions: new Map() };
        const edition = entry.editions.get(info.id) || { info, n: 0 };
        edition.n++;
        entry.editions.set(info.id, edition);
        entry.n++;
        entry.score += closeness;
        entry.shared = Math.max(entry.shared, shared);
        found.set(album, entry);
      });
    });
    const recos = [...found.values()].filter(e => e.n > 1).map(({ n, shared, score, editions }) => {
      const { info } = [...editions.values()].reduce((a, b) => (b.n > a.n ? b : a));
      return { ...asReco(info), want: null, have: null, reasons: [{ kind: 'people', n, shared }], score };
    });
    return R.spread(recos.sort((a, b) => b.score - a.score || a.id - b.id), { various: true });
  }

  function asReco(info) {
    const label = (info.labels || [])[0] || {};
    return R.cardOf({ ...info, label: [label.name], catno: label.catno, format: (info.formats || []).map(f => f.name), style: info.styles }, namesOf(info));
  }

  const within = (recos, reach) => (reach ? recos.filter(r => r.want !== null && r.have !== null && Math.max(r.want, r.have) <= reach) : recos);

  const SharedTaste = { MIN_SHARED, closeTo, rank, within };
  global.SharedTaste = SharedTaste;
  if (typeof module !== 'undefined' && module.exports) module.exports = SharedTaste;
})(typeof window !== 'undefined' ? window : globalThis);
