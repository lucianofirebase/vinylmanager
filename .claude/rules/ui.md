---
paths:
  - "discogs-match-extension/js/ui/**"
  - "discogs-match-extension/*.html"
---
# UI
- Usar `escapeHTML`, `formatPrice`, `I18n.countryName` (países; sin banderas, en Windows no se ven), `upgradeDiscogsImageUrl` existentes (`state.js` / `CurrencyService`);
  no crear copias locales (ya hay 4 `escapeHTML`, ver auditoría M3).
- Todo texto que venga de Discogs (vendedor, título, país) se escapa, también dentro de atributos `id`/`data-*`.
- Script nuevo en `dashboard.html`: respetar el orden de capas (core → domain → infrastructure → services → ui → legacy → facade → app).
- Estilos (rediseño, rama `rediseno`): `dashboard.html` **ya no carga `dashboard.css`** (el archivo queda sin tocar). Orden de carga:
  - `tokens.css`: colores, esquinas, sombra y letra (Figtree) como variables; claro y oscuro (`html[data-theme="noir"]`). Un color
    nuevo se agrega acá, nunca suelto en otro archivo. Los nombres viejos siguen, con otro valor: `--prada-red` es el verde de
    las acciones, `--sun` el amarillo principal; para borrar, cancelar o avisar un error va `--danger`.
  - `base.css`: clases de Tailwind que usa el código (generado por `npm run build:css`; no se edita a mano).
  - Un dueño por componente: `header.css` (barra, pestañas, filtros), `controls.css` (listas, diálogos, avisos), `player.css`,
    `cart-panel.css`, `budget.css`, `stats.css`, `scan-changes.css`, `scan-crate.css`, `motion.css`, `components.css` (página,
    ventanas, lista de deseos, análisis, celular), `shops.css` (listado y tarjeta de tienda), `record-detail.css` (detalle de un disco), `purchase.css` (columna de la compra).
- Textos en minúscula con mayúscula inicial; sin etiquetas en mayúsculas, sin franjas de color arriba de las tarjetas, sin
  puntos medios ni flechas en los botones. Texto de lectura de 14 px o más.
- Amarillo = tus favoritos y la acción principal; verde = lo que la tienda tiene y lo elegido.
- Movimiento (`js/ui/motion-polish.js`): `rollNumber` para un total que cambia, `foldAway` para una fila que se saca (avisos apilados: `toast-stack.js`), `growFrom` para lo que se despliega, `swapIcon` para cambiar un ícono, `spotlight` al
  llevar a una tienda, `pace` para que lo repetido deje de animarse. Nunca una regla `*` con `transition … !important`: anulaba
  todas las demás transiciones.
