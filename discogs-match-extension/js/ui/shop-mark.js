/**
 * Distintivo de cada tienda (js/ui/shop-mark.js): una etiqueta de disco con sus iniciales y un color propio, igual en
 * el listado, en "Tu compra", en el presupuesto y en lo que más conviene, para reconocerla de un vistazo.
 * El color se reparte por orden de aparición (así dos tiendas seguidas no lo repiten) y se mantiene toda la sesión,
 * aunque cambien el orden o los filtros. No significa nada más: no es una calificación. Colores en shops.css.
 */
const SHOP_TONES = 8;
const shopTones = new Map(); // tienda → número de color

function shopTone(name) {
  if (!shopTones.has(name)) shopTones.set(name, shopTones.size % SHOP_TONES);
  return shopTones.get(name);
}

// "Disquería del Faro" → DF; "ny_records" → NR; "vinylhaus" → VI.
function shopInitials(name) {
  const words = String(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const main = words.filter(w => w.length > 3);
  const pick = main.length > 1 ? main : words;
  const letters = pick.length > 1 ? [...pick[0]][0] + [...pick[1]][0] : [...(pick[0] || '?')].slice(0, 2).join('');
  return letters.toUpperCase();
}

function shopMarkHTML(name) {
  return `<span class="shop-mark shop-tone-${shopTone(name)}" aria-hidden="true">${escapeHTML(shopInitials(name))}</span>`;
}
