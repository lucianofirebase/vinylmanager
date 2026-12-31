/**
 * Vinyl Stock Manager • Historial de ventas de un disco (js/domain/sales-history.js)
 * Lee la página https://www.discogs.com/sell/history/{release_id} (solo se ve con la sesión de discogs.com
 * iniciada; la API no la ofrece) y compara una oferta con lo que se pagó de verdad.
 *
 * Los precios de la página vienen en la moneda de la cuenta de Discogs del usuario: se detecta con la etiqueta
 * del gráfico (data-tooltip-label="US$") o el símbolo de la columna de precio, y se pasan a USD.
 * El resumen (promedio, mediana, alto, bajo) se lee por posición: los títulos cambian con el idioma de Discogs.
 *
 * La página de ofertas de un disco (/sell/release/{id}) también trae la mediana de sus ventas, sin pedir el historial:
 * readSoldMedian la lee al analizar y queda en cada oferta (listing.soldMedian). La usa el filtro "Gangas".
 */
(function (global) {
  'use strict';

  // Símbolos que usa Discogs para las monedas que acepta en una cuenta (las mismas de la API).
  const SYMBOLS = [
    ['US$', 'USD'], ['CA$', 'CAD'], ['A$', 'AUD'], ['NZ$', 'NZD'], ['MX$', 'MXN'], ['R$', 'BRL'],
    ['CHF', 'CHF'], ['SEK', 'SEK'], ['ZAR', 'ZAR'], ['€', 'EUR'], ['£', 'GBP'], ['¥', 'JPY'], ['$', 'USD']
  ];
  // Una oferta es "buen precio" o "cara" si se aparta más que esto de la mediana de ventas.
  const DEAL_THRESHOLD = 0.15;
  // Menos de 1 % de diferencia con la mediana puede ser solo el cambio de moneda: no es una ganga.
  const BARGAIN_MIN = 0.01;

  function currencyOf(text) {
    const t = String(text || '').trim();
    const hit = SYMBOLS.find(([sym]) => t.startsWith(sym) || t.endsWith(sym));
    return hit ? hit[1] : null;
  }

  // "$1,234.56" / "€19,99" / "¥2,300" → número.
  function amountOf(text) {
    let t = String(text || '').replace(/[^\d.,]/g, '');
    if (!t) return null;
    const lastComma = t.lastIndexOf(','), lastDot = t.lastIndexOf('.');
    if (/[.,]\d{3}$/.test(t)) t = t.replace(/[.,]/g, ''); // "¥2.300": Discogs escribe dos decimales o ninguno
    else if (lastComma > lastDot && t.length - lastComma === 3) t = t.replace(/\./g, '').replace(',', '.');
    else t = t.replace(/,/g, '');
    const n = parseFloat(t);
    return isFinite(n) ? n : null;
  }

  function isoDate(text) {
    const m = String(text || '').match(/\d{4}-\d{2}-\d{2}/);
    if (m) return m[0];
    // "Último vendido el Dec 09, 2026" (Discogs escribe el mes en inglés en todos los idiomas).
    const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    const e = String(text || '').match(/\b([A-Za-z]{3})[a-z]* (\d{1,2}), (\d{4})\b/);
    const month = e ? MONTHS.indexOf(e[1].toLowerCase()) : -1;
    return month < 0 ? null : `${e[3]}-${String(month + 1).padStart(2, '0')}-${e[2].padStart(2, '0')}`;
  }

  /**
   * @returns {{ currency, lastSold, average, median, high, low, sales: Array<{date, media, sleeve, price}> } | null}
   *          null si la página no es un historial (p. ej. pidió iniciar sesión).
   */
  function parseSalesHistory(html, { DOMParserImpl = global.DOMParser } = {}) {
    if (!html || !DOMParserImpl) return null;
    const doc = new DOMParserImpl().parseFromString(String(html), 'text/html');
    const table = doc.querySelector('.sales-history-table');
    const summaryItems = table ? [...doc.querySelectorAll('.push_down_mini ul li')] : [];
    if (!table && !doc.querySelector('#sales-history-chart')) return null;

    const sales = [...doc.querySelectorAll('tr.sales-history-row')].map(tr => {
      const cells = tr.querySelectorAll('td');
      const priceCell = tr.querySelector('td.price');
      return {
        date: isoDate(cells[0] && cells[0].textContent),
        media: (cells[1] && cells[1].textContent.trim()) || '',
        sleeve: (cells[2] && cells[2].textContent.trim()) || '',
        price: amountOf(priceCell && priceCell.textContent),
        priceText: (priceCell && priceCell.textContent.trim()) || ''
      };
    }).filter(s => s.date && s.price != null);

    const chart = doc.querySelector('#sales-history-chart');
    const currency = currencyOf(chart && chart.getAttribute('data-tooltip-label'))
      || currencyOf(sales[0] && sales[0].priceText) || null;

    // [0] "Último vendido el Dec 09, 2026"; [1..4] promedio, mediana, alto, bajo.
    const nums = summaryItems.slice(1, 5).map(li => amountOf((li.firstChild && li.firstChild.textContent) || li.textContent));
    const sorted = sales.map(s => s.price).sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const fallbackMedian = sorted.length ? (sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2) : null;
    const lastSoldItem = summaryItems[0] ? isoDate(summaryItems[0].textContent) : null;

    return {
      currency,
      lastSold: lastSoldItem || (sales[0] && sales[0].date) || null,
      average: nums[0] != null ? nums[0] : null,
      median: nums[1] != null ? nums[1] : fallbackMedian,
      high: nums[2] != null ? nums[2] : (sorted.length ? sorted[sorted.length - 1] : null),
      low: nums[3] != null ? nums[3] : (sorted.length ? sorted[0] : null),
      sales: sales.map(({ date, media, sleeve, price }) => ({ date, media, sleeve, price }))
    };
  }

  /**
   * Mediana de ventas en la página de ofertas de un disco. El cuadro tiene, en todos los idiomas: última venta, precio más
   * bajo, mediana y más alto. @returns {{ value: number, currency: string } | null}  null: nunca se vendió o no se pudo leer.
   */
  function readSoldMedian(doc) {
    const items = doc.querySelectorAll('#statistics ul.last > li');
    if (items.length !== 4) return null;
    const text = items[2].textContent.split(':').pop().trim();
    const value = amountOf(text), currency = currencyOf(text);
    return value > 0 && currency ? { value, currency } : null;
  }

  /** Pasa los montos del historial a USD (rateToUSD: moneda → multiplicador, como CURRENCY_MAP). */
  function toUSD(history, rateToUSD) {
    if (!history) return null;
    const rate = history.currency === 'USD' ? 1 : rateToUSD(history.currency);
    if (!rate) return null;
    const conv = (v) => (v == null ? null : v * rate);
    return {
      lastSold: history.lastSold,
      count: history.sales.length,
      averageUSD: conv(history.average), medianUSD: conv(history.median),
      highUSD: conv(history.high), lowUSD: conv(history.low),
      sales: history.sales.map(s => ({ ...s, priceUSD: conv(s.price) }))
    };
  }

  /** Cuánto se aparta un precio de la mediana: -0.18 = 18 % menos. null si falta alguno de los dos. */
  function diffFromMedian(priceUSD, medianUSD) {
    return priceUSD > 0 && medianUSD > 0 ? priceUSD / medianUSD - 1 : null;
  }

  function isBargain(priceUSD, medianUSD) {
    const diff = diffFromMedian(priceUSD, medianUSD);
    return diff !== null && diff <= -BARGAIN_MIN;
  }

  /**
   * Compara el precio de una oferta (USD) con la mediana de ventas (USD).
   * @returns {{ diff: number, verdict: 'deal'|'fair'|'high' } | null}  diff: -0.18 = 18 % menos que la mediana.
   */
  function compare(priceUSD, summaryUSD) {
    const diff = summaryUSD && summaryUSD.count ? diffFromMedian(priceUSD, summaryUSD.medianUSD) : null;
    if (diff === null) return null;
    const verdict = diff <= -DEAL_THRESHOLD ? 'deal' : diff >= DEAL_THRESHOLD ? 'high' : 'fair';
    return { diff, verdict };
  }

  const SalesHistory = { DEAL_THRESHOLD, currencyOf, amountOf, parseSalesHistory, readSoldMedian, toUSD, diffFromMedian, isBargain, compare };
  global.SalesHistory = SalesHistory;
  if (typeof module !== 'undefined' && module.exports) module.exports = SalesHistory;
})(typeof window !== 'undefined' ? window : globalThis);
