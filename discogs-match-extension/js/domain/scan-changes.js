/**
 * Vinyl Stock Manager • Scan Changes (js/domain/scan-changes.js)
 * Qué cambió entre dos escaneos completos. Puro: sin DOM ni almacenamiento.
 *
 * snapshot({ listings, wants, country, at }) → foto compacta de un escaneo:
 *   { at, country, releases: { [releaseId]: [[listingId, precio, moneda, tienda, disco, funda], …] | null } }
 *   null = ese disco no se leyó completo y no se puede comparar.
 * compare(prev, { listings, wants, country }) → null si no hay con qué comparar, o
 *   { since, compared, skipped, appeared: [releaseId], added: [listing],
 *     drops: [{ listing, before }], gone: [{ releaseId, sellerName, priceVal, currency, mediaCondition }], byListing: Map }
 *
 * Para no inventar cambios:
 * - solo compara discos leídos completos en los dos escaneos (uno que falló no "se vendió";
 *   uno recién sumado a la lista no tiene "copias nuevas");
 * - una rebaja es la misma publicación, en la misma moneda, más barata (no la cotización);
 * - una copia republicada igual (misma tienda, disco, estado y precio, con otro número) no es ni nueva ni vendida.
 */
(function (global) {
  'use strict';

  const ONE_PAGE = 250; // copias que entran en una página de Discogs (ScanPlan.RELEASE_PAGE_SIZE)
  const norm = (v) => String(v || '').trim().toLowerCase();

  // scanPartial no existe en análisis guardados por versiones viejas: ahí se duda de los discos de más de una página.
  function wasFullyRead(want) {
    if (want.scanFailed) return false;
    if (want.scanPartial === undefined) return !(want.totalWorldListings > ONE_PAGE);
    return !want.scanPartial;
  }

  function groupByRelease(listings) {
    const map = new Map();
    (listings || []).forEach(l => {
      if (!l) return;
      const id = String(l.releaseId);
      if (!map.has(id)) map.set(id, []);
      map.get(id).push(l);
    });
    return map;
  }

  // Copias de un disco leído completo, o null si alguna no tiene número de publicación (no se la puede seguir).
  function comparableCopies(want, byRelease) {
    if (!wasFullyRead(want)) return null;
    const copies = byRelease.get(String(want.id)) || [];
    return copies.every(l => l.listingId) ? copies : null;
  }

  // En lo guardado, precio 0 o moneda '' = sin leer.
  const toRow = (l) => [String(l.listingId), Number(l.priceVal) || 0, l.currency || '', l.sellerName || '', l.mediaCondition || '', l.sleeveCondition || ''];

  function snapshot({ listings, wants, country, at }) {
    const byRelease = groupByRelease(listings);
    const releases = {};
    (wants || []).forEach(w => {
      const copies = comparableCopies(w, byRelease);
      releases[String(w.id)] = copies && copies.map(toRow);
    });
    return { at: at || Date.now(), country: country || null, releases };
  }

  function compareRelease(releaseId, before, copies, out) {
    const old = new Map(before.map(row => [row[0], row]));
    const fresh = [];
    copies.forEach(l => {
      const row = old.get(String(l.listingId));
      if (!row) { fresh.push(l); return; }
      old.delete(row[0]);
      if (global.ListingPrice.isUsable(l) && row[1] - Number(l.priceVal) >= 0.005 && row[2] === (l.currency || '')) out.drops.push({ listing: l, before: row[1] });
    });
    const sameCopy = (row, l) => { const now = toRow(l); return row.every((v, i) => i === 0 || v === now[i]); };
    fresh.forEach(l => {
      const relisted = [...old.values()].find(row => sameCopy(row, l));
      if (relisted) old.delete(relisted[0]);
      else if (global.ListingPrice.isUsable(l)) out.added.push(l);
    });
    old.forEach(row => out.gone.push({ releaseId, sellerName: row[3], priceVal: (row[2] && row[1]) || null, currency: row[2], mediaCondition: row[4] }));
    if (!before.length && copies.some(l => global.ListingPrice.isUsable(l))) out.appeared.push(releaseId);
  }

  function compare(prev, { listings, wants, country }) {
    if (!prev || !prev.releases || !prev.country || norm(prev.country) !== norm(country)) return null;
    const byRelease = groupByRelease(listings);
    const out = { since: prev.at, compared: 0, skipped: 0, appeared: [], added: [], drops: [], gone: [], byListing: new Map() };
    (wants || []).forEach(w => {
      const id = String(w.id);
      if (!Object.prototype.hasOwnProperty.call(prev.releases, id)) return; // disco sumado a la lista después
      const before = prev.releases[id];
      const copies = comparableCopies(w, byRelease);
      if (!before || !copies) { out.skipped++; return; }
      out.compared++;
      compareRelease(id, before, copies, out);
    });
    if (!out.compared) return null;
    out.added.forEach(l => out.byListing.set(String(l.listingId), { kind: 'new' }));
    out.drops.forEach(d => out.byListing.set(String(d.listing.listingId), { kind: 'drop', before: d.before }));
    return out;
  }

  const ScanChanges = { snapshot, compare };
  if (typeof global !== 'undefined') global.ScanChanges = ScanChanges;
  if (typeof module !== 'undefined' && module.exports) module.exports = ScanChanges;
})(typeof window !== 'undefined' ? window : globalThis);
