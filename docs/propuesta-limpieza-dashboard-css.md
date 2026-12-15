# Propuesta: limpieza futura de `dashboard.css`

> **Estado: etapas 0 a 3 hechas (2026-12-15, autorizadas por el usuario); etapa 4 (opcional) pendiente.** `dashboard.css` es CSS legacy protegido; cualquier cambio requiere
> autorización explícita del usuario (ver `CLAUDE.md` y `.claude/rules/ui.md`). Escrita el 2026-12-14.

## Hecho

- **Etapa 0:** `tools/compare-styles.js` (`dump` / `diff`): 8 vistas × 2 temas × 2 anchos (1300 y 375 px),
  ~35 000 elementos, 42 propiedades computadas cada uno. Dos volcados seguidos sin cambios dan 0 diferencias.
- **Etapa 1:** se borraron 322 reglas (126 KB → 90 KB, 5241 → ~3900 líneas): toda regla cuyo selector usa una
  clase o id que no aparece en ningún `.html`/`.js` de la extensión (selectores con `:is/:where/:has` se
  conservan; se revisó que ninguna de esas clases se arme con `${...}` o concatenación). Incluye la sección
  de colección/comprados, las utilidades de Tailwind sin uso (paleta `surface-*`, `on-*`, `neutral-*`…) y
  clases de componentes viejos (`smart-candidate-*`, `listings-table`, `cond-*`, `stitch-bento-*`).
  Resultado de `compare-styles diff`: 0 diferencias.
- **Etapa 2:** pares regla vieja / parche, y reglas que nunca ganan.
  - Tooltips: se borraron los `[data-tooltip]::before/::after` (12 reglas) y el `content:none` que los apagaba en
    `motion.css`. Efecto visible: la casilla de cada disco en la tarjeta de vendedor vuelve a mostrar el tilde
    (el parche también apagaba su `::before`).
  - Selects de la barra de filtros: se borraron `#filter-toolbar select` (×2), `… option` y `#sort-by`, y el
    parche de `header.css` que los neutralizaba; `header.css` (`.hdr-chip select`) tiene ahora lo que faltaba
    (`line-height: 1.2`, padding de las opciones). Efecto visible: un filtro deshabilitado muestra el cursor de
    "no disponible", igual que su recuadro.
  - Reglas que nunca ganan: se apagó cada regla en las 32 pantallas y se miró si cambiaba algún estilo computado de
    los elementos que toca y sus hijos. Se borraron 12 que nunca cambian nada (stats / no disponibles, contenedor de
    resultados, botones de navegación, `.modal-overlay.open`…). No se tocaron: reglas base de Tailwind, utilidades
    sueltas (pueden aplicar en pantallas no cubiertas), reglas de transición/animación (la comparación las apaga) ni
    selectores repetidos en varias reglas (`.smart-purchase-card`: apagar una sola daba un falso "sin cambios").
  - `compare-styles diff` contra el original: solo las dos diferencias de arriba.
- **Etapa 3:** 97 colores fijos de `dashboard.css` pasaron a variables, según la propiedad (fondos blancos →
  `--pure-white`, bordes `#1A1A1A` → `--hairline-dark`, rojo → `--prada-red`, tinta en texto/bordes →
  `--pitch-black`…). Un blanco de texto o un negro de fondo no se tocan: son texto sobre botones de color.
  - Modo claro: 0 diferencias. Noir: se arreglan superficies claras que se colaban (barra inferior del celular,
    celdas de totales del vendedor en celular, opciones de los desplegables, bordes del panel de escaneo).
  - Después se borraron 20 reglas de `theme-noir.css` que ya daban lo mismo que las variables (se apagó cada una
    en las 16 pantallas Noir). Las dos de `.not-for-sale-tab-btn` se quedan: cada una sobraba solo con la otra.
    0 diferencias.

Las tablas de abajo describen el archivo **antes** de la etapa 1.

## Situación

`dashboard.css` **no es un archivo generado**. Se compiló una vez con Tailwind 3.4.19 y después se editó a mano
en 36 commits. No hay un build que lo regenere: recompilarlo desde `tailwind-input.css` borraría todo lo agregado
a mano.

| Parte | Líneas | `!important` |
|---|---|---|
| Salida compilada de Tailwind (base, componentes, utilidades) | 1–2961 | 197 |
| Secciones escritas a mano (13) | 2962–5241 | 947 |
| **Total** | **5241** | **~1144** |

Las secciones a mano, con sus `!important`:

| Líneas | Sección | `!important` |
|---|---|---|
| 2962–3187 | Highlighter pen (búsqueda) | 30 |
| 3188–3451 | Scanning digging station & docked logger | 162 |
| 3452–3569 | Directional padding & input/select icon fixes | 84 |
| 3570–3785 | Color & contrast utilities | 75 |
| 3786–3964 | Archival record card & favorite star | 77 |
| 3965–4251 | Stitch archival luxury / Linea Rossa | 130 |
| 4252–4404 | Micro-tooltip system (reemplazado por `tooltip-layer`) | 15 |
| 4405–4523 | Wantlist manager toolbar | 73 |
| 4524–4658 | Grid system & breakpoints (marketplace, bento) | 75 |
| 4659–4765 | Onboarding choice cards | 45 |
| 4766–4841 | Account & testing dropdown | 32 |
| 4842–5075 | Comprehensive responsive engine (mobile/tablet) | 111 |
| 5076–5241 | Personal collection (purchased records) — función eliminada el 2026-12-15: CSS muerto, se borra entero | 38 |

Hay 40 bloques que combinan selector de id con `!important`; son los que más pelean con el CSS nuevo.

## Problema que resuelve

Cada componente rediseñado necesitó una regla en los CSS nuevos que pise a la vieja con más especificidad y
`!important`. Hoy hay, entre otros:

- `header.css:193-199`: neutraliza `#filter-toolbar select {padding…!important}` y `#sort-by {color:#0B0B0C!important}`.
- `header.css:108-113`: pestañas; `bg-prada-blue-night` viejo es `!important`.
- `theme-noir.css` (589 de 678 declaraciones con `!important`): casi todo es para ganarle a colores fijos
  con `!important` de `dashboard.css`. Ejemplos: `.scan-station-card` (`background:#FFFFFF!important`),
  `.input-fallback`, `.not-for-sale-tab-btn.active`, `.seller-card`.
- `motion.css:871`: tooltips propios porque los pseudo-elementos del sistema viejo quedaban recortados.

Costo: cada cambio visual tiene que descubrir primero qué regla vieja lo pisa, y Noir crece regla por regla.

## Propuesta (por etapas, cada una con su autorización)

**Etapa 0: herramienta de comparación (no toca `dashboard.css`).**
Pasar a `tools/compare-styles.js` el script usado el 2026-12-14 para auditar los CSS nuevos. Vuelca el estilo
computado de cada elemento en 6 vistas × 2 temas y compara antes/después. Criterio de aceptación de cada etapa
siguiente: **0 diferencias**, salvo las que el usuario apruebe.

**Etapa 1: código muerto.** Sacar secciones que ya no usa nada; se confirma con `grep` de cada selector en
`*.html` y `js/`. La primera candidata son las reglas `[data-tooltip…]::before/::after` del micro-tooltip
system (4252–4404), reemplazadas por `js/ui/tooltip-layer.js`, que hoy las apaga con `content:none`
(`motion.css:872`). Esa sección también tiene reglas vivas para `#filter-toolbar`, `#header-nav-row` y
`#tab-navigation`: esas no son código muerto y van en la etapa 2. Riesgo bajo.

**Etapa 2: pares regla vieja / parche.** Por cada parche de la lista de arriba, borrar en el mismo commit la
regla vieja de `dashboard.css` y el parche, y comparar estilos. Orden sugerido: header (filtros, sort, pestañas),
panel de escaneo, menú de cuenta, pestañas de stats.

**Etapa 3: colores fijos → variables.** Reemplazar los hex fijos de las secciones a mano (`#FFFFFF`, `#1A1A1A`,
`#E02B20`…) por las variables que ya existen (`--pure-white`, `--pitch-black`, `--prada-red`). Así Noir se
adapta solo y se pueden borrar los overrides equivalentes de `theme-noir.css`.

**Etapa 4 (opcional): separar.** Mover las secciones a mano a archivos por componente y dejar `dashboard.css`
solo con la salida de Tailwind, regenerable con el mismo `tailwindcss@3.4.19` que usa `build:css-gaps`. Esto
también eliminaría `utility-gaps.css`. Es el paso más grande; conviene decidirlo después de las etapas 1–3.

## Qué no incluye

- Ningún cambio visual intencional: si una etapa muestra diferencias, se frena y se consulta.
- Las vistas móviles (sección 4842–5075) necesitan su propia comparación a 375 px antes de tocarlas.

## Para arrancar

Autorizar explícitamente la etapa (por ejemplo "autorizo la etapa 1 sobre `dashboard.css`"). El hook
`.claude/hooks/guard-protected.js` sigue bloqueando la edición: la autorización se aplica desactivando ese bloqueo
solo para esa tarea, por decisión del usuario.
