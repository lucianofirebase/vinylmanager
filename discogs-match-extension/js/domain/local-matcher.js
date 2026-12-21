/**
 * Vinyl Stock Manager • Domain Local Matcher (js/domain/local-matcher.js)
 * Parsing and fuzzy matching algorithms for cross-referencing local record store catalogs (Sheets / Excel).
 * Pure data transformation without direct DOM side-effects.
 */

(function(global) {
  'use strict';

  function normalizeText(str) {
    if (!str || typeof str !== 'string') return '';
    return str
      .toLowerCase()
      .replace(/&/g, ' and ')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\b(?:lp|vinyl|vinilo|ep|12\s*inch|album|reissue|remastered|re-mastered|gatefold|single|maxi)\b/gi, ' ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Palabras que no distinguen un disco de otro: si es lo único que sobra, sigue siendo el mismo disco.
  const STOP_WORDS = new Set(['the', 'a', 'an', 'el', 'la', 'los', 'las', 'and', 'y', 'de', 'of']);
  // Datos de la copia que una disquería suele agregar al título ("Toy 2xLP 180g ltd").
  const COPY_NOISE = /^(?:\d+x|\d+xlp|\d+lp|\d+g|180|ltd|limited|edition|deluxe|re|rp|rm|press|pressing|repress|colou?red|colou?r|black|clear|sealed|new|nuevo|usado|original|promo|import|importado)$/;

  const words = (s) => (s ? s.split(' ').filter(Boolean) : []);
  // Artista de Discogs sin el número que distingue homónimos ni el asterisco: "Nativo (6)" → "Nativo".
  const cleanDiscogsArtist = (a) => String(a || '').replace(/\s*\(\d+\)/g, '').replace(/\*/g, '');

  /** Sobra de "big" al sacarle una vez cada palabra de "small" (o null si a big le falta alguna). */
  function leftover(big, small) {
    const rest = big.slice();
    for (const w of small) {
      const i = rest.indexOf(w);
      if (i < 0) return null;
      rest.splice(i, 1);
    }
    return rest;
  }

  /** Números distintos en los dos textos ("Vol 2" / "Vol 3", "001" / "002"): no es el mismo disco. */
  function numbersClash(a, b) {
    const na = a.filter(w => /^\d+$/.test(w)).map(Number).sort((x, y) => x - y).join(',');
    const nb = b.filter(w => /^\d+$/.test(w)).map(Number).sort((x, y) => x - y).join(',');
    return na !== '' && nb !== '' && na !== nb;
  }

  /**
   * ID de Discogs de una celda: de un enlace a un disco (/release/123, /sell/release/123, con o sin idioma)
   * o de una celda que es solo el número ("123456", "r123456", "[r123456]"). Un número dentro de una búsqueda
   * ("/search/?q=22247005", un número de catálogo) no es un ID.
   */
  function discogsIdFromCell(val) {
    const text = String(val == null ? '' : val).trim();
    const link = text.match(/discogs\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:sell\/)?release\/(\d+)/i);
    if (link) return parseInt(link[1], 10);
    const bare = text.match(/^\[?r?(\d{1,9})\]?$/i);
    return bare ? parseInt(bare[1], 10) : null;
  }

  /** Separa una línea por el delimitador respetando comillas ("Crosby, Stills & Nash") y "" como comilla. */
  function splitDelimited(line, delimiter) {
    const cells = [];
    let cur = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (quoted) {
        if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (c === '"') quoted = false;
        else cur += c;
      } else if (c === '"' && cur.trim() === '') { quoted = true; cur = ''; }
      else if (c === delimiter) { cells.push(cur.trim()); cur = ''; }
      else cur += c;
    }
    cells.push(cur.trim());
    return cells;
  }

  /**
   * ¿La fila de la planilla es ese disco de la lista? { score, reason } o null.
   * Sin título en la fila no se compara por texto (una fila con solo "Sade" no es un disco de Sade).
   */
  function textMatch(sellerArtist, sellerTitle, want) {
    if (!sellerTitle) return null;
    const wantArtist = normalizeText(cleanDiscogsArtist(want.artist));
    const wantTitle = normalizeText(want.title);
    if (!wantArtist || !wantTitle) return null;
    if (sellerArtist && sellerArtist === wantArtist && sellerTitle === wantTitle) return { score: 98, reason: t('match.exact') };
    const seller = words(`${sellerArtist} ${sellerTitle}`);
    const wanted = words(`${wantArtist} ${wantTitle}`);
    if (numbersClash(seller, wanted)) return null;
    // La fila trae el disco y además datos de la copia ("Toy 2xLP 180g"), o artista y título en una sola columna.
    const extra = leftover(seller, wanted);
    if (extra && extra.every(w => STOP_WORDS.has(w) || COPY_NOISE.test(w))) {
      return sellerArtist ? { score: 90, reason: t("match.fuzzy") } : { score: 90, reason: t("match.column") };
    }
    // A la fila le faltan solo palabras sin peso ("Smiths" por "The Smiths").
    const missing = leftover(wanted, seller);
    if (missing && missing.every(w => STOP_WORDS.has(w))) return { score: 85, reason: t('match.fuzzy') };
    // Mismas palabras en otro orden o con alguna de más/menos, en las dos direcciones ("Toy Box" no es "Toy").
    const sig = (list) => list.filter(w => w.length > 2 && !STOP_WORDS.has(w) && !COPY_NOISE.test(w));
    const a = sig(wanted);
    const b = sig(seller);
    if (a.length === 0 || b.length === 0) return null;
    const shared = a.filter(w => b.includes(w));
    const ratio = Math.min(shared.length / a.length, shared.length / b.length);
    if (shared.length >= 2 && ratio >= 0.75) {
      return { score: Math.round(ratio * 90), reason: t('match.partial', { pct: Math.round(ratio * 100) }) };
    }
    return null;
  }

  const LocalMatcher = {
    normalizeText,
    discogsIdFromCell,

    parseSheetText(text) {
      if (!text || typeof text !== 'string' || !text.trim()) return [];
      const lines = text.split(/\r?\n/).filter(line => line.trim().length > 0);
      if (lines.length === 0) return [];

      const sample = lines[0];
      let delimiter = '\t';
      if (sample.includes('\t')) {
        delimiter = '\t';
      } else if (sample.includes(';')) {
        delimiter = ';';
      } else if (sample.includes(',')) {
        delimiter = ',';
      }

      return lines.map(line => splitDelimited(line, delimiter));
    },

    matchLocalCatalog(wants, rows, mapping) {
      if (!Array.isArray(wants) || !Array.isArray(rows) || !mapping) {
        return [];
      }

      const matches = [];
      const startIndex = rows.length > 1 ? 1 : 0;

      for (let r = startIndex; r < rows.length; r++) {
        const row = rows[r];
        if (!Array.isArray(row)) continue;

        let sellerArtist = '';
        let sellerTitle = '';
        let sellerPrice = '';
        let sellerFormat = '';
        let sellerCondition = '';
        let sellerDiscogsId = null;

        Object.keys(mapping).forEach(colIdx => {
          const idx = parseInt(colIdx, 10);
          const val = row[idx] || '';
          const field = mapping[colIdx];

          if (field === 'artist') sellerArtist = val;
          else if (field === 'title') sellerTitle = val;
          else if (field === 'price') sellerPrice = val;
          else if (field === 'format') sellerFormat = val;
          else if (field === 'condition') sellerCondition = val;
          else if (field === 'discogs_id') sellerDiscogsId = discogsIdFromCell(val);
        });

        const normSellerArtist = normalizeText(sellerArtist);
        const normSellerTitle = normalizeText(sellerTitle);
        if (!normSellerArtist && !normSellerTitle && !sellerDiscogsId) continue;

        for (const want of wants) {
          let isMatch = false;
          let matchScore = 0;
          let matchReason = '';

          if (sellerDiscogsId && sellerDiscogsId === want.id) {
            isMatch = true;
            matchScore = 100;
            matchReason = t('match.id');
          } else {
            const found = textMatch(normSellerArtist, normSellerTitle, want);
            if (found) {
              isMatch = true;
              matchScore = found.score;
              matchReason = found.reason;
            }
          }

          if (isMatch) {
            matches.push({
              wantItem: want,
              sellerArtist,
              sellerTitle,
              sellerPrice,
              sellerFormat,
              sellerCondition,
              matchScore,
              matchReason,
              rawRow: row
            });
            break;
          }
        }
      }

      return matches;
    },

    /** ¿El encabezado de una columna de planilla indica favoritos? (Favorito, Prioridad, Estrella, ★...) */
    isFavoriteHeader(header) {
      const h = String(header || '').toLowerCase().trim();
      return /favorit|priori|estrella|\bstar|★|⭐|^fav$/.test(h);
    },

    /** ¿El valor de una celda marca el disco como favorito? (sí, x, ★, 1, true...) */
    isFavoriteMark(value) {
      const v = String(value == null ? '' : value).trim().toLowerCase();
      if (!v) return false;
      if (/[★⭐✓✔]/.test(v)) return true;
      return /^(s[ií]|y|yes|x|\*|1|true|verdadero|fav|favorito|alta|high)$/.test(v);
    }
  };

  global.LocalMatcher = LocalMatcher;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = LocalMatcher;
  }
})(typeof window !== 'undefined' ? window : globalThis);
