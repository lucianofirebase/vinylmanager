/**
 * Vinyl Stock Manager • Domain Discogs Parser (js/domain/discogs-parser.js)
 * High-performance parser for Discogs HTML releases, wantlists, listings and pricing tiers.
 * Pure data transformation without direct DOM side-effects.
 */

(function(global) {
  'use strict';

  function upgradeDiscogsImageUrl(url) {
    if (!url || typeof url !== 'string') return '';
    let clean = url.trim();
    if (clean.includes('/images/spacer.gif') || clean.includes('data:image')) return '';
    clean = clean.replace(/discogs-images\/R-\d+-\d+-\d+\.(?:jpeg|jpg|png|gif)\.jpg$/, (m) => m.replace(/\.jpg$/, ''));
    clean = clean.replace(/\/R-(?:90|150|300)-/g, '/R-600-');
    clean = clean.replace(/\/image\/R-(?:90|150|300)-/g, '/image/R-600-');
    clean = clean.replace(/\/fit-in\/\d+x\d+\//g, '/fit-in/600x600/');
    return clean;
  }

  // Grado Goldmine desde un texto ("Near Mint (NM or M-)", "VG+", ...). null si no se reconoce.
  // Código entre paréntesis que Discogs pone en todos los idiomas: "Very Good (VG)", "Near Mint (NM or M-)".
  const GRADE_CODE = /\((NM or M-|M-|NM|M|VG\+|VG|G\+|G|F|P)\)/i;
  // Límites de palabra que entienden acentos: con \b, la "m" de "música" (texto de ayuda de VG en español)
  // quedaba suelta y el disco se leía como Mint.
  const word = (w) => new RegExp('(?<![\\p{L}\\p{N}])' + w + '(?![\\p{L}\\p{N}])', 'iu');

  function gradeFromText(text) {
    const code = GRADE_CODE.exec(String(text || ''));
    if (code) {
      const c = code[1].toUpperCase();
      return c === 'NM OR M-' || c === 'M-' ? 'NM' : c;
    }
    if (/Near Mint/i.test(text) || word('NM').test(text) || /(?<![\p{L}\p{N}])M-(?![\p{L}\p{N}])/iu.test(text)) return 'NM';
    if (word('Mint').test(text) || word('M').test(text)) return 'M';
    if (/Very Good Plus|VG\+|VGplus/i.test(text)) return 'VG+';
    if (/Very Good/i.test(text) || word('VG').test(text)) return 'VG';
    if (/Good Plus|G\+|Gplus/i.test(text)) return 'G+';
    if (word('Good').test(text) || word('G').test(text)) return 'G';
    if (word('Fair').test(text) || word('F').test(text)) return 'F';
    if (word('Poor').test(text) || word('P').test(text)) return 'P';
    return null;
  }

  // "Sin gastos de envío adicionales" (la tienda ya tiene un pedido tuyo en el carrito), en los idiomas de Discogs.
  const NO_EXTRA_SHIPPING = /sin gastos de env[ií]o adicionales|no (?:additional|extra) shipping|keine zus[äa]tzlichen versandkosten|sans frais (?:de port|d['’]exp[ée]dition|de livraison) suppl[ée]mentaires/i;
  // "Gratis" junto a un número: el número es la compra mínima, no lo que cuesta el envío.
  const FREE_WORD = /free|gr[aá]tis|gratuit|kostenlos|frei\b/i;

  // Funda: además de los grados, Discogs admite "Generic", "No Cover" y "Not Graded". Cada uno es un dato distinto.
  function sleeveFromText(text) {
    if (GRADE_CODE.test(text)) return gradeFromText(text);
    if (/Generic/i.test(text)) return 'Generic';
    if (/No Cover|Sin funda/i.test(text)) return 'No Cover';
    if (/Not Graded|(?:no|sin) calific/i.test(text)) return 'Not Graded';
    return gradeFromText(text);
  }

  const DiscogsParser = {
    gradeFromText,

    /**
     * Condición del disco y de la funda desde el texto de la oferta. Formatos:
     * "Media: Near Mint (NM or M-) Sleeve: Very Good Plus (VG+)" o "Very Good (VG) / Good Plus (G+)".
     * sleeveOverride: texto del elemento de funda si la página lo trae aparte.
     * Devuelve también el texto de cada parte. Lo que no se pudo leer queda en null: no se supone ningún estado.
     */
    readConditionText(text, sleeveOverride = null) {
      const full = String(text || '').trim();
      let mediaText = full;
      let sleeveText = null;
      const label = /Sleeve(?:\s+Condition)?\s*:|Condici[oó]n de la funda\s*:/i.exec(full);
      if (label) {
        mediaText = full.slice(0, label.index);
        sleeveText = full.slice(label.index + label[0].length);
      } else if (/\s\/\s/.test(full)) {
        const parts = full.split(/\s\/\s/);
        mediaText = parts[0];
        sleeveText = parts.slice(1).join(' / ');
      }
      if (sleeveOverride != null && String(sleeveOverride).trim()) sleeveText = String(sleeveOverride);
      mediaText = mediaText.replace(/Media(?:\s+Condition)?\s*:/i, '');

      sleeveText = sleeveText || '';
      return { media: gradeFromText(mediaText), mediaText, sleeve: sleeveFromText(sleeveText), sleeveText };
    },

    upgradeDiscogsImageUrl,

    parseLocalePrice(cleanPrice, currency) {
      if (!cleanPrice) return 0;

      const nonDecimalCurrencies = ['JPY', 'UYU', 'ARS', 'CLP', 'COP'];
      if (nonDecimalCurrencies.includes(currency)) {
        return parseFloat(cleanPrice.replace(/[.,]/g, '')) || 0;
      }

      const hasDot = cleanPrice.includes('.');
      const hasComma = cleanPrice.includes(',');

      if (hasDot && hasComma) {
        const lastDotIndex = cleanPrice.lastIndexOf('.');
        const lastCommaIndex = cleanPrice.lastIndexOf(',');
        if (lastCommaIndex > lastDotIndex) {
          // European format: 1.250,50 -> 1250.50
          const numStr = cleanPrice.replace(/\./g, '').replace(',', '.');
          return parseFloat(numStr) || 0;
        } else {
          // US/UK format: 1,250.50 -> 1250.50
          const numStr = cleanPrice.replace(/,/g, '');
          return parseFloat(numStr) || 0;
        }
      } else if (hasComma && !hasDot) {
        const parts = cleanPrice.split(',');
        if (parts[1] && parts[1].length === 3 && currency === 'EUR') {
          return parseFloat(cleanPrice.replace(',', '')) || 0;
        }
        return parseFloat(cleanPrice.replace(',', '.')) || 0;
      } else if (hasDot && !hasComma) {
        const parts = cleanPrice.split('.');
        if (parts[1] && parts[1].length === 3 && (currency === 'EUR' || currency === 'BRL')) {
          return parseFloat(cleanPrice.replace('.', '')) || 0;
        }
        return parseFloat(cleanPrice) || 0;
      }

      return parseFloat(cleanPrice) || 0;
    },

    detectCurrencyInContext(text, fallbackCurrency = 'USD') {
      if (!text) return fallbackCurrency;
      const upper = text.toUpperCase();
      if (upper.includes('EUR') || upper.includes('€')) return 'EUR';
      if (upper.includes('GBP') || upper.includes('£')) return 'GBP';
      if (upper.includes('USD') || upper.includes('$')) return 'USD';
      if (upper.includes('JPY') || upper.includes('¥')) return 'JPY';
      if (upper.includes('CAD') || upper.includes('CA$')) return 'CAD';
      if (upper.includes('AUD') || upper.includes('AU$')) return 'AUD';
      if (upper.includes('BRL') || upper.includes('R$')) return 'BRL';
      return fallbackCurrency;
    },

    parseWantlistHTML(html) {
      if (!html) return [];
      let doc;
      if (typeof DOMParser !== 'undefined') {
        const parser = new DOMParser();
        doc = parser.parseFromString(html, 'text/html');
      } else {
        return [];
      }

      const wants = [];
      let rows = doc.querySelectorAll('.shortcut_navigable, tr.shortcut_navigable, tr, .want_item, .release-card, [class*="want"]');
      if (rows.length === 0) {
        rows = doc.querySelectorAll('a[href*="/release/"]');
      }

      rows.forEach(row => {
        const allLinks = Array.from(row.matches && row.matches('a[href*="/release/"]') ? [row] : row.querySelectorAll('a[href*="/release/"]'));
        const releaseLink = allLinks.find(a => (a.textContent || '').trim().length > 0) || allLinks[0];
        if (!releaseLink) return;

        const href = releaseLink.getAttribute('href') || '';
        const match = href.match(/\/release\/(\d+)/);
        if (!match) return;

        const id = parseInt(match[1], 10);
        if (wants.some(w => w.id === id)) return;

        const artistEl = row.querySelector('.artist, [class*="artist"], a[href*="/artist/"]');
        const titleEl = row.querySelector('.item_description, .title, [class*="title"], [class*="release-title"]');

        let text = (releaseLink.textContent || '').trim();
        let artist = artistEl ? artistEl.textContent.trim() : '';
        let title = titleEl ? titleEl.textContent.trim() : '';

        if (!title && text) {
          let cleanText = text.replace(/\s*\d+\s*(?:en venta|for sale)\s*(?:desde|from)\s*.*$/i, '').trim();
          const parts = cleanText.split(/\s+[-–—]\s+/);
          if (parts.length >= 2) {
            if (!artist) artist = parts[0].trim();
            title = parts.slice(1).join(' - ').replace(/\s*\([^)]*\)\s*$/, '').trim();
          } else {
            title = cleanText.replace(/\s*\([^)]*\)\s*$/, '').trim();
          }
        } else if (title && !artist && title.includes(' - ')) {
          const parts = title.split(/\s+[-–—]\s+/);
          artist = parts[0].trim();
          title = parts.slice(1).join(' - ').trim();
        }

        if (!artist) artist = 'Desconocido';
        if (!title) title = 'Disco #' + id;

        artist = artist.replace(/\s*\d+\s*(?:en venta|for sale)\s*(?:desde|from)\s*.*$/i, '').trim();
        title = title.replace(/\s*\d+\s*(?:en venta|for sale)\s*(?:desde|from)\s*.*$/i, '').trim();

        const img = row.querySelector('img[data-src], img[srcset], img[src]');
        let image = '';
        if (img) {
          const srcset = img.getAttribute('srcset');
          if (srcset) {
            const parts = srcset.split(',').map(s => s.trim()).filter(Boolean);
            if (parts.length > 0) {
              const candidate = parts[parts.length - 1].split(/\s+/)[0];
              if (candidate && (candidate.startsWith('http://') || candidate.startsWith('https://'))) {
                image = candidate;
              }
            }
          }
          if (!image) {
            image = img.getAttribute('data-src') || img.getAttribute('src') || '';
          }
          image = upgradeDiscogsImageUrl(image);
        }

        let rowWantCount = null;
        let rowHaveCount = null;
        const rowText = row.textContent.toLowerCase();
        const wantMatch = rowText.match(/(\d[\d.,]*)\s*(?:quieren|wants?)/i) || rowText.match(/(?:quieren|wants?)\S*\s*:?\s*(\d[\d.,]*)/i);
        if (wantMatch) rowWantCount = parseInt(wantMatch[1].replace(/[^\d]/g, ''), 10);
        const haveMatch = rowText.match(/(\d[\d.,]*)\s*(?:tienen|haves?)/i) || rowText.match(/(?:tienen|haves?)\S*\s*:?\s*(\d[\d.,]*)/i);
        if (haveMatch) rowHaveCount = parseInt(haveMatch[1].replace(/[^\d]/g, ''), 10);

        let rowForSaleCount = 0;
        const forSaleMatch = rowText.match(/(\d[\d.,]*)\s*(?:en venta|for sale|a la venta|disponibles|copias|items)/i) ||
                             rowText.match(/(?:en venta|for sale|a la venta|disponibles)\s*[:(]?\s*(\d[\d.,]*)/i);
        if (forSaleMatch) {
          rowForSaleCount = parseInt(forSaleMatch[1].replace(/[^\d]/g, ''), 10) || 0;
        } else {
          const sellLink = row.querySelector('a[href*="/sell/release/"], a[href*="/sell/list"]');
          if (sellLink) {
            const sMatch = sellLink.textContent.match(/(\d[\d.,]*)/);
            if (sMatch) rowForSaleCount = parseInt(sMatch[1].replace(/[^\d]/g, ''), 10) || 0;
          }
        }

        wants.push({
          id,
          title,
          artist,
          year: '',
          image,
          wantCount: rowWantCount,
          haveCount: rowHaveCount,
          forSaleCount: rowForSaleCount
        });
      });

      return wants;
    },

    /** Total de copias que informa la paginación del listado ("1 – 10 de 10", "0 – 0 of 0"), o null si no está. */
    parsePaginationTotal(doc) {
      const el = doc && doc.querySelector('.pagination_total');
      if (!el) return null;
      const m = el.textContent.replace(/\s+/g, ' ').match(/(?:de|of)\s+([\d.,]+)\s*$/i);
      if (!m) return null;
      const n = parseInt(m[1].replace(/[^\d]/g, ''), 10);
      return Number.isNaN(n) ? null : n;
    },

    /** ¿Es la última página de un listado? "801 – 884 de 884" → true, "1 – 100 de 884" → false, null si no lo dice. */
    paginationAtEnd(html) {
      const el = new DOMParser().parseFromString(String(html || ''), 'text/html').querySelector('.pagination_total');
      const m = el && el.textContent.replace(/\s+/g, ' ').match(/([\d.,]+) ?(?:de|of) ([\d.,]+) ?$/i);
      if (!m) return null;
      const [to, total] = [m[1], m[2]].map(n => parseInt(n.replace(/\D/g, ''), 10));
      return to >= total;
    },

    /**
     * País de envío de la cuenta con la que se pidió la página: Discogs lo pone en la configuración que
     * acompaña cada página ("buyer_shipping_country":"Uruguay"). null si no está (sin sesión).
     */
    accountShippingCountry(html) {
      const m = String(html || '').match(/"buyer_shipping_country"\s*:\s*"([^"\\<>]{1,60})"/);
      return m ? m[1].trim() || null : null;
    },

    // El texto de un elemento sin el de los que se dejan afuera.
    textOutside(root, excluded) {
      const out = new Set(excluded);
      const nodes = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
        node => (out.has(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT));
      let text = '';
      while (nodes.nextNode()) text += nodes.currentNode.nodeType === Node.TEXT_NODE ? nodes.currentNode.data : '';
      return text;
    },

    parseReleaseHTML(html, releaseId, buyerCountryVal = '', cacheRepo = null) {
      if (!html) return { listings: [], totalWorldListings: 0, unshippableCount: 0, unshippableLocations: [], communityStats: {} };

      let doc;
      if (typeof DOMParser !== 'undefined') {
        const parser = new DOMParser();
        doc = parser.parseFromString(html, 'text/html');
      } else {
        return { listings: [], totalWorldListings: 0, unshippableCount: 0, unshippableLocations: [], communityStats: {} };
      }

      const listings = [];
      let haveCount = null;
      let wantCount = null;

      try {
        const statsAnchors = doc.querySelectorAll('a[href*="/release/stats/"]');
        statsAnchors.forEach(a => {
          const cleanText = a.textContent.trim();
          const num = parseInt(cleanText.replace(/[^\d]/g, ''), 10);
          if (isNaN(num) || num <= 0) return;

          const parentText = (a.parentElement ? a.parentElement.textContent : '').toLowerCase();
          const containerText = (a.closest('tr, li, div, section') ? a.closest('tr, li, div, section').textContent : '').toLowerCase();
          const contextText = parentText + ' ' + containerText;

          if (contextText.includes('quieren') || contextText.includes('want')) {
            if (wantCount === null) wantCount = num;
          } else if (contextText.includes('tienen') || contextText.includes('have')) {
            if (haveCount === null) haveCount = num;
          }
        });

        let nextDataForSaleCount = 0;
        const nextDataScript = doc.querySelector('script#__NEXT_DATA__');
        if (nextDataScript && nextDataScript.textContent) {
          try {
            const nextData = JSON.parse(nextDataScript.textContent);
            const pProps = nextData?.props?.pageProps;
            const relData = pProps?.release || pProps?.data || pProps?.releaseData;
            if (relData) {
              if (relData.community?.want && wantCount === null) wantCount = parseInt(relData.community.want, 10);
              if (relData.community?.have && haveCount === null) haveCount = parseInt(relData.community.have, 10);
              if (relData.num_want && wantCount === null) wantCount = parseInt(relData.num_want, 10);
              if (relData.num_have && haveCount === null) haveCount = parseInt(relData.num_have, 10);
            }
            const candidateForSale = [
              relData?.num_for_sale,
              relData?.numForSale,
              relData?.community?.num_for_sale,
              relData?.community?.for_sale,
              pProps?.num_for_sale,
              pProps?.numForSale,
              pProps?.listingCount,
              pProps?.totalListings,
              pProps?.totalCount,
              pProps?.marketplace?.num_for_sale,
              pProps?.marketplace?.total,
              pProps?.statistics?.for_sale,
              pProps?.statistics?.total_for_sale
            ];
            for (const c of candidateForSale) {
              const parsed = parseInt(c, 10);
              if (!isNaN(parsed) && parsed > 0 && parsed > nextDataForSaleCount) {
                nextDataForSaleCount = parsed;
              }
            }
          } catch (e) {}
        }

        if (wantCount === null || haveCount === null) {
          const bodyText = doc.body ? doc.body.textContent : html;
          if (wantCount === null) {
            const esWantText = bodyText.match(/(\d[\d.,]*)\s*(?:miembros\s*)?quieren\s*esto/i) ||
                               bodyText.match(/(\d[\d.,]*)\s*people\s*want\s*this/i) ||
                               bodyText.match(/(?:lo quieren|quieren)\s*:\s*(\d[\d.,]*)/i);
            if (esWantText) {
              const num = parseInt(esWantText[1].replace(/[^\d]/g, ''), 10);
              if (!isNaN(num) && num > 0) wantCount = num;
            }
          }

          if (haveCount === null) {
            const esHaveText = bodyText.match(/(\d[\d.,]*)\s*(?:miembros\s*)?tienen\s*esto/i) ||
                               bodyText.match(/(\d[\d.,]*)\s*people\s*have\s*this/i) ||
                               bodyText.match(/(?:lo tienen|tienen)\s*:\s*(\d[\d.,]*)/i);
            if (esHaveText) {
              const num = parseInt(esHaveText[1].replace(/[^\d]/g, ''), 10);
              if (!isNaN(num) && num > 0) haveCount = num;
            }
          }
        }
      } catch (err) {}

      let lowPrice = null;
      let highPrice = null;
      let ratingValue = null;
      let catalogNumber = null;
      let recordLabel = null;
      let jsonLdOffersCount = 0;

      try {
        const jsonLdEls = doc.querySelectorAll('script#release_schema, script[type="application/ld+json"]');
        jsonLdEls.forEach(el => {
          try {
            const data = JSON.parse(el.textContent);
            if (!data) return;
            if (data.catalogNumber && !catalogNumber) catalogNumber = data.catalogNumber;
            if (data.recordLabel && !recordLabel) {
              if (Array.isArray(data.recordLabel) && data.recordLabel[0]?.name) {
                recordLabel = data.recordLabel[0].name;
              } else if (data.recordLabel?.name) {
                recordLabel = data.recordLabel.name;
              }
            }
            if (data.aggregateRating?.ratingValue && !ratingValue) ratingValue = parseFloat(data.aggregateRating.ratingValue);
            if (data.offers) {
              if (!lowPrice) lowPrice = parseFloat(data.offers.lowPrice) || null;
              if (!highPrice) highPrice = parseFloat(data.offers.highPrice) || null;
              if (data.offers.offerCount != null) {
                const count = parseInt(data.offers.offerCount, 10) || 0;
                if (count > jsonLdOffersCount) jsonLdOffersCount = count;
              } else if (Array.isArray(data.offers)) {
                if (data.offers.length > jsonLdOffersCount) jsonLdOffersCount = data.offers.length;
              }
            }
          } catch (itemErr) {}
        });
      } catch (ldErr) {}

      const pageAspBanners = global.ShippingEngine?.extractPageAspBanners
        ? global.ShippingEngine.extractPageAspBanners(html)
        : {};

      let rows = doc.querySelectorAll('.shortcut_navigable');
      if (rows.length === 0) {
        rows = doc.querySelectorAll('tr[class*="shortcut_navigable"], .listing_row, tr');
        // La fila de encabezado de la tabla ("Vendedor", con th.seller_info_header) no es una copia.
        rows = Array.from(rows).filter(r => !r.querySelector('th') && r.querySelector('.seller_info, [class*="seller"]'));
      }

      const rawRowsCount = rows.length;
      const reading = global.ReadingReport.newPage(rawRowsCount); // qué no se pudo leer; no cambia las ofertas
      const pageTotal = DiscogsParser.parsePaginationTotal(doc);
      const soldMedian = global.SalesHistory.readSoldMedian(doc);
      let unshippableCount = 0;
      const unshippableLocations = [];

      rows.forEach(row => {
        try {
          // Discogs marca con "unavailable" las copias que no llegan a tu país, en cualquier idioma. Las frases quedan por si
          // deja de hacerlo, sin la celda donde escribe el vendedor: su nota puede decir lo mismo de otro país.
          const rowTextLower = DiscogsParser.textOutside(row, row.querySelectorAll('.item_description')).toLowerCase();
          if (
            row.classList.contains('unavailable') ||
            rowTextLower.includes('no disponible en') ||
            rowTextLower.includes('does not ship') ||
            rowTextLower.includes('not available in') ||
            rowTextLower.includes('no hace envíos') ||
            rowTextLower.includes('no envia a') ||
            rowTextLower.includes('no envía a')
          ) {
            unshippableCount++;
            reading.unshippable++;
            const sellerInfoText = row.querySelector('.seller_info')?.textContent || '';
            let shipsFrom = '';
            if (sellerInfoText.toLowerCase().includes('ships from:') || sellerInfoText.toLowerCase().includes('desde:')) {
              const parts = sellerInfoText.split(/(?:Ships From:|Desde:)/i);
              if (parts.length > 1) {
                shipsFrom = parts[1].split('\n')[0].trim();
              }
            } else {
              const locationEl = row.querySelector('.seller_info li:nth-child(3), .seller_info span:nth-child(3)');
              if (locationEl) shipsFrom = locationEl.textContent.split(':').pop().trim(); // "Versand aus:Germany"
            }
            if (shipsFrom) {
              shipsFrom = shipsFrom.replace(/[\n\r]/g, '').trim();
              if (shipsFrom && !unshippableLocations.includes(shipsFrom)) {
                unshippableLocations.push(shipsFrom);
              }
            }
            return;
          }

          const sellerLink = row.querySelector('.seller_info a, a[href^="/user/"], [class*="seller"] a');
          if (!sellerLink) { reading.noShop++; return; }

          let sellerName = '';
          const href = sellerLink.getAttribute('href') || '';
          const sellerMatch = href.match(/\/seller\/([^/]+)\/profile/i);
          const userMatch = href.match(/\/user\/([^/?#]+)/i);

          if (sellerMatch) {
            sellerName = decodeURIComponent(sellerMatch[1]);
          } else if (userMatch) {
            sellerName = decodeURIComponent(userMatch[1]);
          } else {
            sellerName = sellerLink.textContent.trim();
          }

          if (!sellerName || sellerName.toLowerCase() === 'view seller profile' || sellerName.toLowerCase() === 'vendedor') { reading.noShop++; return; }

          const sellerIdAttr = row.querySelector('[data-seller-id], .show-shipping-methods, [data-seller-uid]')?.getAttribute('data-seller-id') ||
                               row.querySelector('[data-seller-uid]')?.getAttribute('data-seller-uid') ||
                               row.getAttribute('data-seller-id');
          const sellerId = sellerIdAttr ? parseInt(sellerIdAttr, 10) : null;

          const sellerInfoEl = row.querySelector('.seller_info, [class*="seller_info"], [class*="seller-info"]');
          const sellerInfoText = sellerInfoEl?.textContent || row.textContent || '';
          let shipsFrom = 'Unknown';
          const shipsFromText = sellerInfoText.toLowerCase();
          if (shipsFromText.includes('ships from:') || shipsFromText.includes('desde:')) {
            const parts = sellerInfoText.split(/(?:Ships From:|Desde:)/i);
            if (parts.length > 1) {
              shipsFrom = parts[1].split('\n')[0].trim();
            }
          } else {
            const locationEl = row.querySelector('.seller_info li:nth-child(3), .seller_info span:nth-child(3)');
            if (locationEl) shipsFrom = locationEl.textContent.trim();
          }
          shipsFrom = shipsFrom.replace(/[\n\r]/g, '').trim();

          // Del texto de la tienda, sin su nombre ni su país: "100%vinilo" es un nombre, no una calificación.
          const country = shipsFrom === 'Unknown' ? '' : shipsFrom;
          const place = /[\d%]/.test(country) ? '' : country; // sin el país escrito, la tercera celda puede ser la calificación
          const aboutSeller = global.ReadingReport.textWithout(sellerInfoText, [sellerLink.textContent.trim(), place]);
          let rating = global.FilterEngine.knownRating((aboutSeller.match(/\d+(?:[.,]\d+)?\s*%/) || [])[0]);
          let ratingCount = null;

          const reviewLink = row.querySelector('a[href*="/history"], a[href*="/reviews"], a[href*="/feedback"]');
          if (reviewLink) {
            const matchNum = reviewLink.textContent.match(/([\d.,]+)/);
            if (matchNum) {
              const cleanNum = matchNum[1].replace(/[.,]/g, '');
              if (cleanNum && !isNaN(cleanNum)) ratingCount = parseInt(cleanNum, 10);
            }
          }

          if (!ratingCount) {
            const countMatch = aboutSeller.match(/\(([\d.,]+)\s*(?:ratings?|valoraciones|calificaciones|evaluaciones|bewertungen)?\)/i);
            if (countMatch) {
              const cleanNum = countMatch[1].replace(/[.,]/g, '');
              if (cleanNum && !isNaN(cleanNum)) ratingCount = parseInt(cleanNum, 10);
            } else {
              const altCount = aboutSeller.match(/(?:%[,\s]+|ratings?|valoraciones|calificaciones|evaluaciones)[:\s]*([\d.,]+)/i) ||
                               aboutSeller.match(/([\d.,]+)\s*(?:ratings?|valoraciones|calificaciones|evaluaciones|bewertungen)/i);
              if (altCount) {
                const cleanNum = altCount[1].replace(/[.,]/g, '');
                if (cleanNum && !isNaN(cleanNum)) ratingCount = parseInt(cleanNum, 10);
              }
            }
          }
          // Cero calificaciones, aunque Discogs ponga un porcentaje al lado: no tiene.
          if (ratingCount === 0 || (!ratingCount && global.ReadingReport.statusOf('rating', { text: aboutSeller }) === 'none')) { rating = null; ratingCount = 0; }

          const priceEl = row.querySelector('.price, .item_price, .price_value');
          let priceText = '';
          if (priceEl) {
            const priceClone = priceEl.cloneNode(true);
            priceClone.querySelectorAll('.converted_price, .converted-price, .converted').forEach(el => el.remove());
            priceText = priceClone.textContent.trim();
          }

          let priceVal = null; // sin precio leído: nunca 0
          let currency = null; // sin moneda reconocida: no se supone ninguna
          const upperPrice = priceText.toUpperCase();
          if (/(?:^|[^A-Z])R\$/.test(upperPrice) || upperPrice.includes('BRL')) currency = 'BRL';
          else if (upperPrice.includes('€') || upperPrice.includes('EUR')) currency = 'EUR';
          else if (upperPrice.includes('£') || upperPrice.includes('GBP')) currency = 'GBP';
          else if (upperPrice.includes('¥') || upperPrice.includes('JPY')) currency = 'JPY';
          else if (upperPrice.includes('MEX$') || upperPrice.includes('MX$') || upperPrice.includes('MXN')) currency = 'MXN';
          else if (upperPrice.includes('CA$') || upperPrice.includes('C$') || upperPrice.includes('CAD')) currency = 'CAD';
          else if (upperPrice.includes('A$') || upperPrice.includes('AU$') || upperPrice.includes('AUD')) currency = 'AUD';
          else if (upperPrice.includes('NZ$') || upperPrice.includes('NZD')) currency = 'NZD';
          else if (upperPrice.includes('CLP')) currency = 'CLP';
          else if (upperPrice.includes('COP')) currency = 'COP';
          else if (upperPrice.includes('ARS')) currency = 'ARS';
          else if (upperPrice.includes('UYU')) currency = 'UYU';
          else if (upperPrice.includes('SEK')) currency = 'SEK';
          else if (upperPrice.includes('NOK')) currency = 'NOK';
          else if (upperPrice.includes('DKK')) currency = 'DKK';
          else if (upperPrice.includes('CHF')) currency = 'CHF';
          else if (upperPrice.includes('ZAR')) currency = 'ZAR';
          // "$" solo o "US$" es dólar estadounidense; con otras letras adelante ("HK$") es una moneda que no conocemos.
          else if (upperPrice.includes('USD') || /(?:^|[^A-Z])(?:US)?\$/.test(upperPrice)) currency = 'USD';

          const priceValAttr = priceEl?.getAttribute('data-pricevalue');
          if (priceValAttr) {
            priceVal = parseFloat(priceValAttr) || null;
          } else if (priceText) {
            const cleanText = priceText.split(/(?:\+tax|\+envío|\+shipping|envío|shipping|Es posible|sobre|about|\()/i)[0].trim();
            const cleanPrice = cleanText.replace(/[^\d.,]/g, '');
            priceVal = DiscogsParser.parseLocalePrice(cleanPrice, currency) || null;
          }

          if (currency === 'JPY' && priceText) {
            const cleanText = priceText.split(/(?:\+tax|\+envío|\+shipping|envío|shipping|Es posible|sobre|about|\()/i)[0].trim();
            const digitsOnly = cleanText.replace(/[^\d]/g, '');
            if (digitsOnly) priceVal = parseInt(digitsOnly, 10) || null;
          }

          const shippingEl = row.querySelector('.item_shipping, .shipping');
          let shippingText = '';
          if (shippingEl) {
            const shippingClone = shippingEl.cloneNode(true);
            shippingClone.querySelectorAll('.converted_price, .converted-price, .converted').forEach(el => el.remove());
            shippingText = shippingClone.textContent.trim();
          }

          // null = sin dato. 0 solo si Discogs dice que es gratis o que va en el pedido que ya está en el carrito.
          let shippingVal = null;
          let isDirectFree = false;
          // Con discos de esa tienda en el carrito, Discogs muestra "+sin gastos de envío adicionales" en vez del
          // envío: la tienda envía y el costo va en ese pedido. No es "envío desconocido" (antes la tienda entera
          // quedaba como estimada y el filtro "Envía a mi país" la sacaba de los resultados).
          const shipsWithCartOrder = NO_EXTRA_SHIPPING.test(shippingText);

          if (shipsWithCartOrder) {
            shippingVal = 0;
          } else if (shippingText) {
            const upperShipping = shippingText.toUpperCase();
            const hasCondition = /(?:pedidos|orders|over|ab\s+\d|desde|partir|compras|solo|nur|only|domestic|innerhalb)/i.test(shippingText);
            isDirectFree = !hasCondition && /^\s*(?:\+\s*)?(?:free\s+shipping|env[íi]o\s+(?:gratis|gratuito)|gratis|free|kostenloser\s+versand|livraison\s+gratuite)\s*$/i.test(shippingText.trim());
            const cleanText = shippingText.split(/\(|(?:\+tax|\+envío|\+shipping|envío|shipping|Es posible)/i)[0].trim();

            if (isDirectFree) {
              shippingVal = 0;
            } else if (!hasCondition && !FREE_WORD.test(cleanText) && /\d/.test(cleanText)) {
              // "Gratis en pedidos de más de €50" tiene un número, pero no es el costo del envío: queda sin dato.
              shippingVal = currency === 'JPY' || upperShipping.includes('JPY') || upperShipping.includes('¥')
                ? parseInt(cleanText.replace(/[^\d]/g, ''), 10)
                : DiscogsParser.parseLocalePrice(cleanText.replace(/[^\d.,]/g, ''), currency);
            }
          }
          const isShippingEstimated = shippingVal === null;

          const parsedThresholds = {};
          if (sellerName && pageAspBanners[sellerName.toLowerCase()]) {
            parsedThresholds.aspBannerThreshold = pageAspBanners[sellerName.toLowerCase()];
          }

          const repo = cacheRepo || global.CacheRepository;
          if (!parsedThresholds.aspBannerThreshold && sellerName && repo?.getCachedAspBanner) {
            const cachedThreshold = repo.getCachedAspBanner(sellerName, buyerCountryVal);
            if (cachedThreshold) {
              parsedThresholds.aspBannerThreshold = cachedThreshold;
            }
          }

          const freeShippingThreshold = parsedThresholds.aspBannerThreshold || null;

          const conditionEl = row.querySelector('.item_condition, .condition');
          const sleeveEl = row.querySelector('.item_sleeve_condition');
          const condition = DiscogsParser.readConditionText(
            conditionEl ? conditionEl.textContent : '',
            sleeveEl ? sleeveEl.textContent : null
          );
          const { media: mediaCondition, sleeve: sleeveCondition } = condition;

          let mediaCondClass = mediaCondition;
          if (mediaCondClass === 'VG+') mediaCondClass = 'VGplus';
          if (mediaCondClass === 'G+') mediaCondClass = 'Gplus';

          // Discogs en otro idioma antepone el idioma ("/es/sell/item/123"), y algunos enlaces traen "?ev=…".
          const itemLink = row.querySelector('a[href*="/sell/item/"]');
          const itemMatch = itemLink ? (itemLink.getAttribute('href') || '').match(/\/sell\/item\/(\d+)/) : null;
          const listingId = itemMatch ? itemMatch[1] : '';
          const listingUrl = listingId ? `https://www.discogs.com/sell/item/${listingId}` : '';

          listings.push({
            releaseId,
            sellerName,
            sellerId: sellerId || null,
            rating,
            ratingCount,
            shipsFrom,
            priceVal,
            shippingVal,
            currency,
            isShippingEstimated,
            isDirectFree,
            shipsWithCartOrder,
            freeShippingThreshold,
            thresholds: parsedThresholds,
            mediaCondition,
            mediaCondClass,
            sleeveCondition,
            listingUrl,
            listingId,
            ...(soldMedian ? { soldMedian } : {}) // sin ventas registradas o sin poder leerlas: no está
          });

          reading.offers.push(global.ReadingReport.readOffer(listingId, {
            media: { value: condition.media, text: condition.mediaText },
            sleeve: { value: condition.sleeve, text: condition.sleeveText },
            rating: { value: rating, text: aboutSeller },
            price: { value: priceVal > 0 ? priceVal : null, text: priceText },
            currency: { value: currency, text: priceText },
            shipping: { value: shippingVal, text: shippingText },
            country: { value: place || null, text: country }
          }));
        } catch (e) {
          reading.failed++;
        }
      });

      const bodyText = doc.body ? doc.body.textContent : html;
      // El aviso es de la página: sin las filas, porque un vendedor puede escribir lo mismo en la nota de su oferta.
      const noticeText = (doc.body ? DiscogsParser.textOutside(doc.body, rows) : html).toLowerCase();

      // Si la página dice exactamente 0 copias ("0 – 0 de 0"), no hay nada bloqueado: el aviso
      // genérico "no hay artículos que se envíen a..." no debe inventar una copia.
      const exactZero = pageTotal === 0 && rawRowsCount === 0;
      const hasShippingBlockNotice = !exactZero && (
        noticeText.includes('no hay artículos disponibles a la venta que se envíen a') ||
        noticeText.includes('no hay articulos disponibles a la venta que se envien a') ||
        noticeText.includes('no hay copias disponibles a la venta que se envíen a') ||
        noticeText.includes('no hay copias disponibles a la venta que se envien a') ||
        noticeText.includes('no hay artículos disponibles para enviar a') ||
        noticeText.includes('no hay articulos disponibles para enviar a') ||
        noticeText.includes('no se encontraron artículos que se envíen a') ||
        noticeText.includes('no se encontraron articulos que se envien a') ||
        noticeText.includes('no items found that ship to') ||
        noticeText.includes('no items currently available for sale that ship to') ||
        noticeText.includes('no items for sale that ship to') ||
        noticeText.includes('no copies available that ship to') ||
        noticeText.includes('no sellers currently ship to') ||
        noticeText.includes('does not ship to your location') ||
        noticeText.includes('does not ship to your country') ||
        noticeText.includes('items available from other countries') ||
        noticeText.includes('copias disponibles de otros países') ||
        noticeText.includes('copias disponibles de otros paises') ||
        noticeText.includes('artículos disponibles de otros países') ||
        noticeText.includes('articulos disponibles de otros paises'));

      let textOffersCount = 0;
      const textMatches = [
        // "Ver los 15 artículos", "Show all 15 items", "Ver todas las 15 copias"
        bodyText.match(/(?:ver|show|view)\s+(?:todos?|all)?\s*(?:los|las)?\s*(\d[\d.,]*)\s*(?:artículos|items|copias|copies|disponibles|ofertas|listings)/i),
        // "En venta: 15", "For sale: 15", "En venta (15)"
        bodyText.match(/(?:en venta|for sale|a la venta|disponibles?)\s*[:(]\s*(\d[\d.,]*)/i),
        // "15 en venta", "15 for sale", "15 a la venta", "15 copias disponibles"
        bodyText.match(/(\d[\d.,]*)\s*(?:copias?|art[ií]culos?|items?|ofertas?|listings?)\s*(?:en venta|for sale|a la venta|disponibles?)\b/i),
        // "Mostrando 0 de 15 artículos", "Showing 0 of 15 items"
        bodyText.match(/(?:mostrando|showing)\s+\d+\s*(?:–|-|a|to)?\s*\d*\s*(?:de|of)\s*(\d[\d.,]*)/i),
        // "0 de 15 artículos", "0 of 15 items"
        bodyText.match(/\b0\s+(?:de|of)\s+(\d[\d.,]*)\s*(?:artículos|items|copias|ofertas|resultados|results|listings)/i),
        // "15 de otros países", "15 from other countries"
        bodyText.match(/(\d[\d.,]*)\s*(?:items?|copias?|art[ií]culos?)\s*(?:de otros pa[ií]ses|from other countries)/i)
      ];

      for (const tm of textMatches) {
        if (tm && tm[1]) {
          const val = parseInt(tm[1].replace(/[^\d]/g, ''), 10) || 0;
          if (val > textOffersCount) {
            textOffersCount = val;
          }
        }
      }

      // Check specific marketplace release link anchors (e.g. <a href="/sell/release/1234">15 for sale</a>)
      const sellAnchors = doc.querySelectorAll('a[href*="/sell/release/"], a[href*="ships_from="], a[href*="#marketplace"], .release_stats_for_sale, [data-testid*="for-sale"]');
      sellAnchors.forEach(a => {
        const aText = a.textContent.trim();
        const isExplicitStat = a.matches('.release_stats_for_sale, [data-testid*="for-sale"]');
        const aMatch = isExplicitStat
          ? aText.match(/(\d[\d.,]*)/)
          : (
              aText.match(/(\d[\d.,]*)\s*(?:copias?|art[ií]culos?|items?|ofertas?|listings?)?\s*(?:en venta|for sale|a la venta|disponibles?)\b/i) ||
              aText.match(/(?:en venta|for sale|a la venta|disponibles?)\s*[:(]?\s*(\d[\d.,]*)/i)
            );
        if (aMatch && aMatch[1]) {
          const aCount = parseInt(aMatch[1].replace(/[^\d]/g, ''), 10) || 0;
          if (aCount > textOffersCount) textOffersCount = aCount;
        }
      });

      let nextDataForSaleCount = 0;
      const nextDataScript = doc.querySelector('script#__NEXT_DATA__');
      if (nextDataScript && nextDataScript.textContent) {
        try {
          const nextData = JSON.parse(nextDataScript.textContent);
          const pProps = nextData?.props?.pageProps;
          const relData = pProps?.release || pProps?.data || pProps?.releaseData || pProps?.marketplace;
          const candidateForSale = [
            relData?.num_for_sale,
            relData?.numForSale,
            relData?.marketplace?.total,
            relData?.total,
            relData?.listingCount,
            pProps?.totalListings
          ];
          for (const cand of candidateForSale) {
            if (cand !== undefined && cand !== null) {
              const parsed = typeof cand === 'number' ? cand : parseInt(String(cand).replace(/[^\d]/g, ''), 10);
              if (!isNaN(parsed) && parsed > 0 && parsed > nextDataForSaleCount) {
                nextDataForSaleCount = parsed;
              }
            }
          }
        } catch (e) {}
      }

      // Si la página trae su total ("1 – 10 de 10"), ese número manda: las heurísticas de texto
      // y los contadores externos pueden estar desactualizados (p. ej. la última copia ya se vendió).
      let totalWorldListings = pageTotal !== null
        ? Math.max(pageTotal, rawRowsCount)
        : Math.max(
          rawRowsCount,
          unshippableCount,
          jsonLdOffersCount || 0,
          textOffersCount || 0,
          nextDataForSaleCount || 0
        );

      // If Discogs explicitly reported that copies exist but don't ship to buyer's country,
      // or if we detected unshippable rows/locations while having 0 valid listings:
      let isBlocked = false;
      if (hasShippingBlockNotice) {
        isBlocked = true;
        if (unshippableCount === 0) {
          unshippableCount = Math.max(1, totalWorldListings);
        }
        if (totalWorldListings === 0) {
          totalWorldListings = unshippableCount;
        }
      } else if (unshippableCount > 0 && listings.length === 0) {
        isBlocked = true;
      } else if (totalWorldListings > 0 && listings.length === 0) {
        isBlocked = true;
        if (unshippableCount === 0) {
          unshippableCount = totalWorldListings;
        }
      }

      return {
        listings,
        totalWorldListings,
        unshippableCount,
        unshippableLocations,
        isBlockedByShipping: isBlocked,
        hasShippingBlockNotice: hasShippingBlockNotice,
        worldCountExact: pageTotal !== null,
        reading,
        communityStats: {
          haveCount,
          wantCount,
          lowPrice,
          highPrice,
          ratingValue,
          catalogNumber,
          recordLabel,
          totalOffersCount: totalWorldListings
        }
      };
    }
  };

  global.DiscogsParser = DiscogsParser;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = DiscogsParser;
  }
})(typeof window !== 'undefined' ? window : globalThis);
