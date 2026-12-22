---
paths:
  - "discogs-match-extension/js/ui/**"
  - "discogs-match-extension/*.html"
---
# UI
- Usar `escapeHTML`, `formatPrice`, `getCountryFlag`, `upgradeDiscogsImageUrl` existentes (`state.js` / `CurrencyService`);
  no crear copias locales (ya hay 4 `escapeHTML`, ver auditoría M3).
- Todo texto que venga de Discogs (vendedor, título, país) se escapa, también dentro de atributos `id`/`data-*`.
- Script nuevo en `dashboard.html`: respetar el orden de capas (core → domain → infrastructure → services → ui → legacy → facade → app).
- `dashboard.css` es CSS legacy protegido (compilado una vez con Tailwind y editado a mano; no hay build que lo regenere).
  No se modifica sin autorización explícita del usuario. Estilos nuevos van en los CSS propios, cada uno con un dueño:
  - `utility-gaps.css`: clases de Tailwind que faltan (generado por `npm run build:css-gaps`, no se edita a mano).
  - `type-scale.css`: tipografía: escala de tamaños de texto y qué letra usa cada texto (Hanken Grotesk para leer;
    JetBrains Mono para etiquetas en mayúsculas, botones y números; títulos con mayúscula inicial, no en mayúsculas).
  - `header.css`: header, pestañas y chips de filtros.
  - `controls.css`: controles propios (listas desplegables, diálogos, checkbox, radio, scrollbars).
  - `stats.css`: resumen de la pestaña Estadísticas (números clave y gráficos de barras de `js/ui/stats-insights.js`).
  - `player.css`: pre-escucha (barra fija, lista de temas desplegable, volumen y botones de escuchar).
  - `cart-panel.css`: panel flotante de "Al carrito" (cajón 3D, pastilla minimizada); colores en variables --cp-*.
  - `budget.css`: presupuesto ("¿Cuánto querés gastar?", selectores y compras que entran) en "Dónde te conviene comprar".
  - `scan-changes.css`: "Qué cambió desde el último escaneo" (resumen y marcas "Nueva"/"Bajó" en las tiendas).
  - `motion.css`: animaciones, tooltips, transiciones del escaneo y del análisis restaurado.
  - `theme-noir.css`: tema oscuro; reasigna colores y hace ajustes tipográficos de legibilidad (tamaño mínimo,
    tracking, fuente de títulos). No cambia layout (anchos, márgenes, display).
- Si una regla vieja de `dashboard.css` (id + `!important`) pisa un estilo nuevo, se pisa con el selector más
  acotado posible en el CSS dueño de ese componente y se deja un comentario que nombre la regla vieja. No agregar
  `!important` "por las dudas" ni repetir la misma corrección en dos archivos.
- Movimiento (`js/ui/motion-polish.js`): `growFrom` para lo que se despliega, `swapIcon` para cambiar un ícono, `spotlight` al
  llevar a una tienda, `pace` para que lo repetido deje de animarse. Nunca una regla `*` con `transition … !important`: anulaba
  todas las demás transiciones.
