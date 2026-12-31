/**
 * Mosaico promocional de la tienda (440×280): el nombre como en la barra de la app y, debajo, la primera tienda de las capturas
 * con sus discos. Usa la letra, los colores y el distintivo de tienda de la app (fonts/, tokens.css, shops.css).
 * Lo dibuja tools/capture-store.js; promoHtml devuelve la página, que se abre desde la carpeta de la extensión.
 */
const { DEMO, coverSvg } = require('./store-demo');

const PROMO_SIZE = { width: 440, height: 280 };
const COVERS = 6;

function promoHtml() {
  const [name, , , , , , ids] = DEMO.shops[0];
  const favorites = ids.filter(id => DEMO.favorites.includes(id));
  const initials = name.split(' ').map(w => w[0]).join('').toUpperCase();
  const covers = ids.slice(0, COVERS).map(id => `<li${favorites.includes(id) ? ' class="is-fav"' : ''}>${coverSvg(id)}</li>`).join('');
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><title>Wishlist Matcher for Discogs</title>
<link rel="stylesheet" href="fonts/fonts.css"><link rel="stylesheet" href="tokens.css"><link rel="stylesheet" href="shops.css">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { width: 440px; height: 280px; padding: 26px 24px 24px; overflow: hidden; display: flex; flex-direction: column; background: var(--top); color: var(--top-ink); font-family: var(--font-read); }
  h1 { font-size: 29px; font-weight: 800; line-height: 1.15; white-space: nowrap; }
  h1 span { font-weight: 500; color: var(--top-muted); }
  .line { margin-top: 4px; font-size: var(--size-text); line-height: 1.4; color: var(--top-muted); }
  .shop { margin-top: auto; padding: 16px; border-radius: var(--r-lg); background: var(--pure-white); color: var(--pitch-black); }
  .row { display: grid; grid-template-columns: 40px 1fr 148px; align-items: center; gap: 12px; }
  .row .shop-mark { width: 40px; height: 40px; font-size: var(--size-text); }
  .row strong { font-size: var(--size-lead); font-weight: 700; }
  .have { font-size: var(--size-note); color: var(--muted-graphite); }
  .have b { font-size: var(--size-text); color: var(--pitch-black); }
  .bar { display: flex; height: 6px; margin-top: 6px; border-radius: 3px; overflow: hidden; background: var(--prada-emerald); }
  .bar i { width: ${Math.round(favorites.length / ids.length * 100)}%; background: var(--sun); }
  ul { display: flex; gap: 8px; margin-top: 16px; list-style: none; }
  li { flex: 1; aspect-ratio: 1; border-radius: var(--r-sm); overflow: hidden; }
  li.is-fav { box-shadow: 0 0 0 3px var(--sun); }
  li svg { display: block; width: 100%; height: 100%; }
</style></head>
<body>
  <h1>Wishlist Matcher <span>for Discogs</span></h1>
  <p class="line">Tu lista de deseos, tienda por tienda</p>
  <div class="shop">
    <div class="row"><span class="shop-mark shop-tone-0">${initials}</span><strong>${name}</strong><div class="have"><b>${ids.length}</b> discos, ${favorites.length} favoritos<div class="bar"><i></i></div></div></div>
    <ul>${covers}</ul>
  </div>
</body></html>`;
}

module.exports = { PROMO_SIZE, promoHtml };
