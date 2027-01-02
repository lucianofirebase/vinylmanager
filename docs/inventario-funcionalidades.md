# Inventario de funcionalidades — Discogs Wishlist Matcher 1.1.0

Revisión del 21/12/2026. Cada función figura con dónde está en la app, qué hace, qué código la resuelve
y **qué tan revisada está**:

- ✅ **Comprobada contra Discogs o tu carrito real** (en la revisión del 20–21/12).
- 🟡 **Solo pruebas automáticas** o revisión parcial: funciona en pruebas, pero no se comparó con Discogs.
- ⚪ **Sin revisar.**

## Diagrama de flujo

```mermaid
flowchart TD
  U([Vos]) --> C{¿Cuenta conectada?}
  C -- No --> OA[Conectar con Discogs<br/>OAuth: el Worker de Cloudflare solo firma]
  OA --> WL
  C -- Sí --> R{¿Hay un análisis guardado?}
  R -- Restaurar --> G
  R -- No / nuevo --> WL[Cargar lista de deseos<br/>API de Discogs · si falla, página web]
  WL --> FM[Completar formatos de cada disco<br/>para el peso del envío]
  FM --> M{Modo de análisis}
  M -- Caché turbo --> CA[(Ofertas guardadas<br/>menos de 6 h · 2 h favoritos)]
  M -- En vivo --> SC
  CA -- faltan o vencidas --> SC[Leer páginas de ofertas de cada disco<br/>a través de una pestaña de discogs.com<br/>con límite de pedidos]
  SC --> P[DiscogsParser: precio, moneda, envío,<br/>estado del disco y funda, vendedor, país]
  P --> CA
  CA --> G[Agrupar por tienda<br/>todas las copias de cada disco]
  G --> POL[Tablas de envío oficiales<br/>de cada tienda · API]
  G --> CART[Leer tu carrito de Discogs<br/>envío exacto de cada pedido]
  POL --> SH
  CART --> SH
  SH{{Cálculo de envío<br/>1. exacto del carrito<br/>2. tabla de la tienda por peso o cantidad<br/>3. fórmula si no hay tabla}}
  G --> F[Filtros: lote, estado, origen,<br/>reputación, envía a mi país,<br/>envío gratis, favoritos, búsqueda]
  F --> V[Vendedores: ranking y tarjetas]
  F --> B[Presupuesto: 3 compras<br/>más discos · favoritos · mejores precios<br/>una tienda · combinar]
  F --> SP[Compra inteligente<br/>mayor catálogo · lote más económico]
  G --> ST[Estadísticas<br/>precios con el filtro de estado]
  ST --> SH2[Historial de ventas de Discogs<br/>guardado 3 semanas]
  SH -.-> V
  SH -.-> B
  SH -.-> SP
  V --> AC[Al carrito]
  B --> AC
  SP --> AC
  AC --> DC[Carrito de discogs.com]
  DC --> PAY([Pagás en Discogs])
  DC -.->|envío exacto| CART
  V --> I[Inspector del disco<br/>estado, notas, temas]
  I --> PL[Pre-escucha<br/>YouTube de Discogs · Apple Music 30 s]
  WL --> LS[Lista de deseos: favoritos ★,<br/>sin stock, exportar CSV o Sheets]
  XL[/Planilla de una disquería<br/>pegar · Excel · CSV/] --> LM[Coincidencias locales<br/>ID · exacto · columna única · parcial]
  WL --> LM
```

---

## 1. Cuenta y lista de deseos

| # | Función | Dónde | Qué hace | Código | Estado |
|---|---|---|---|---|---|
| 1.1 | Conectar con Discogs (OAuth) | Inicio / menú de cuenta | Autorizás en discogs.com; el Worker de Cloudflare solo firma, los pedidos salen de la extensión. Es la única forma de conectar. | `infrastructure/discogs-oauth.js`, `ui/discogs-connect.js`, `oauth-worker/` | 🟡 se usa todos los días, sin revisión dedicada |
| 1.2 | Desconectar / estado de la cuenta | Menú de cuenta, popup | ACTIVO / SIN CONECTAR / DESCONECTADO | `ui/discogs-connect.js`, `popup.js` | ⚪ |
| 1.3 | Cargar la lista de deseos | Inicio | Por la API (con OAuth); si falla, lee la página web. Si no se pudo leer entera, queda la que había y se avisa (`infrastructure/wantlist-reader.js`). Avisa si la lista es privada. Al abrir la app, si la guardada tiene más de 6 h se pone al día sola (`ui/wantlist-auto-refresh.js`). | `scanner.js` (loadWantlist), `domain/wantlist-sync.js` | 🟡 884 discos cargan bien |
| 1.4 | Actualizar lista (incremental) | Botón "Actualizar lista" | Compara con la guardada: +nuevos / −quitados, y escanea solo los nuevos | `scanner.js:refreshWantlistIncremental` | 🟡 |
| 1.5 | Formatos de cada disco (para el peso del envío) | Automático | Completa los formatos que faltan una vez por sesión | `scanner.js:fillMissingWantMedia` | ✅ (arreglado 20/12) |
| 1.6 | País de la cuenta | Automático | Lee el país de tu cuenta para saber si el envío del carrito es "exacto" | `infrastructure/discogs-account-country.js` | 🟡 |

## 2. Análisis del mercado (escaneo)

| # | Función | Dónde | Qué hace | Código | Estado |
|---|---|---|---|---|---|
| 2.1 | Iniciar análisis | Botón "Iniciar análisis" | Lee las páginas de ofertas de cada disco (hasta 250 por página, con más páginas si hay más copias) | `scanner.js:startMarketplaceScan`, `domain/scan-plan.js` | ✅ 5.402 ofertas, 0 fallidos |
| 2.2 | Modo caché turbo / siempre en vivo | Cuadro al analizar, Ajustes | Turbo reutiliza ofertas leídas hace menos de 6 h (2 h para favoritos); en vivo lee todo | `scanner.js`, `infrastructure/cache-repository.js` | 🟡 (versión de caché subida a 6 el 20/12) |
| 2.3 | Lectura de cada oferta | Interno | Precio, moneda, envío, estado del disco y de la funda, vendedor, reputación, país, ID de la oferta | `domain/discogs-parser.js` | ✅ estado en español y "+envío" arreglados |
| 2.4 | Panel del análisis: avance, tiempo restante, cancelar y achicar | Durante el análisis, abajo a la izquierda | Las tiendas van apareciendo atrás, sin poder usarse hasta el final | `scanner.js`, `ui/scan-panel.js`, `ui/scan-crate.js`, `ui/scan-live.js` | ⚪ |
| 2.5 | Límite de pedidos a Discogs | Interno | Espaciado de pedidos para que Discogs no bloquee (429) | `infrastructure/discogs-rate-limiter.js`, `network.js` | 🟡 |
| 2.6 | Guardar y restaurar el análisis | Pantalla de inicio | Ofrece restaurar el último análisis, con su antigüedad. Vence a las 6 h de leer su dato más viejo | `ui/restore-screen.js`, `app.js` | ✅ usado muchas veces |
| 2.7 | Reescanear un disco / una tienda / los resultados | Botón ↻ en filas y tarjetas | Vuelve a leer sin caché | `ui/rescan-controls.js` | ⚪ |
| 2.8 | Limpiar caché | Ajustes / menú | Borra las ofertas guardadas | `ui/bindings-tools.js` | ⚪ |

## 3. Vendedores (pestaña principal)

| # | Función | Dónde | Qué hace | Código | Estado |
|---|---|---|---|---|---|
| 3.1 | Agrupar ofertas por tienda | Interno | Una tarjeta por tienda; guarda todas las copias de cada disco | `parser.js:groupListingsBySeller` | ✅ (dos copias del mismo disco arreglado) |
| 3.2 | Filtro Lote (1+ a 10+ vinilos) | Barra de filtros | Tiendas con al menos N discos tuyos | `domain/filter-engine.js` | ✅ |
| 3.3 | Filtro Estado (Cualquiera, VG, VG+, NM, M) | Barra de filtros | Copia más barata que cumple el estado | `domain/filter-engine.js` | ✅ (opción "NM o superior", arreglada 21/12) |
| 3.4 | Filtro Origen (país, UE+UK) | Barra de filtros | País desde donde envía la tienda | `domain/filter-engine.js` | ✅ (19 tiendas que quedaban afuera, arreglado 21/12) |
| 3.5 | Filtro Reputación | Barra de filtros | % positivo mínimo | `domain/filter-engine.js` | ✅ (≥ 99%) |
| 3.6 | Envía a mi país | Chip | Saca tiendas sin envío conocido a tu país y las que, según su política, no envían | `domain/filter-engine.js`, `parser.js` | ✅ (dos errores arreglados) |
| 3.7 | Envío gratis | Chip | Solo tiendas con envío gratis o umbral | `domain/filter-engine.js` | ✅ (umbral en otra moneda arreglado 21/12) |
| 3.7b | Gangas | Chip | Solo los discos más baratos que la mediana de sus ventas (sin envío); la mediana sale de la página de ofertas ya leída | `domain/filter-engine.js`, `domain/sales-history.js`, `ui/sales-history-renderer.js` | 🟡 |
| 3.8 | Favoritos | Chip | Solo tiendas con discos marcados ★ | `domain/filter-engine.js` | ✅ (arreglado 21/12) |
| 3.9 | Ordenar (coincidencia, precio promedio, calificación, envío gratis) | Pestañas sobre el listado | Orden de las tarjetas | `domain/filter-engine.js:sortSellers` | ✅ (desempate en la misma moneda, 21/12) |
| 3.10 | Buscar disco o artista | Buscador | Filtra tiendas que tienen ese disco | `domain/filter-engine.js` | ✅ (sin tildes, arreglado 21/12) |
| 3.11 | Restablecer filtros | Enlace | Vuelve a los valores por defecto | `ui/bindings-scan.js` | ⚪ |
| 3.12 | Tarjeta de tienda | Lista "Todas las tiendas" | Coincidencias, subtotal, envío, total, reputación, país, ✓ envía a tu país | `ui/seller-card-renderer.js` | 🟡 |
| 3.13 | Detalle de la tienda (filas por disco) | Desplegar tarjeta | Estado, precio, envío por disco, "LOTE ≈", incluir/excluir disco del cálculo, paginado | `ui/seller-card-renderer.js`, `renderers.js` | 🟡 |
| 3.14 | Política de envío de la tienda | Tarjeta | "Envía a Uruguay · desde €X", envío gratis desde X; tabla oficial por API | `ui/shipping-policy-renderer.js`, `infrastructure/discogs-shipping.js` | ✅ hhv, Juno, decks.de |
| 3.15 | Cálculo del envío | Tarjetas, presupuesto, compra inteligente | Exacto del carrito si coincide; si no, tabla de la tienda por peso o cantidad (230 g LP, 85 g CD, 60 g 7"); si no hay tabla, fórmula | `facade.js`, `domain/shipping-table.js`, `domain/shipping-engine.js`, `infrastructure/cart-exact.js` | ✅ (cinco arreglos) |
| 3.16 | Notas "≈ estimado" / "exacto, de tu carrito" / "En tu carrito" | Junto al envío | Marca qué es estimado y qué es real | `ui/shipping-notes.js` | ✅ |
| 3.17 | Verificar tarifa oficial (⚠️) | Botón en tarjetas con envío estimado | Consulta la política de envío de esa tienda y dice qué encontró | `ui/shipping-check.js:checkManualSellerShipping` | ⚪ |
| 3.18 | Exportar CSV de resultados | "Exportar CSV" | Descarga las tiendas y discos | `modals.js` | ⚪ |

## 4. Dónde te conviene comprar

| # | Función | Dónde | Qué hace | Código | Estado |
|---|---|---|---|---|---|
| 4.1 | Presupuesto "¿Cuánto querés gastar?" | Arriba de Vendedores | Arma 3 compras que entran en el monto, con envío | `domain/budget-planner.js`, `ui/budget-planner-ui.js` | ✅ |
| 4.2 | Priorizar: más discos / favoritos / mejores precios | Botones | Criterio para elegir los discos | `domain/budget-planner.js` | ✅ ("mejores precios" arreglado) |
| 4.3 | Tiendas: una sola / combinar | Botones | Una tienda o varias, cada una con su envío | `domain/budget-planner.js` | ✅ |
| 4.4 | "≈ $U X menos que lo que se vendieron" | Plan | Compara con el historial de ventas guardado | `domain/sales-history.js` | ⚪ |
| 4.5 | Compra inteligente: mayor catálogo / lote más económico | Tarjetas 01 y 02 | Tienda con más discos y tienda con menor precio por disco | `domain/optimizer-service.js`, `ui/smart-purchase-renderer.js` | ✅ |
| 4.6 | "Ahorrás X de envío comprando juntos" | Tarjetas 01 y 02 | Envío por separado − envío juntos | `domain/optimizer-service.js` | ✅ (arreglado) |

## 5. Carrito de Discogs

| # | Función | Dónde | Qué hace | Código | Estado |
|---|---|---|---|---|---|
| 5.1 | Al carrito (N) | Presupuesto, compra inteligente, tarjetas | Agrega a tu carrito de discogs.com la copia que se muestra de cada disco marcado (`ui/record-choice.js`); vos confirmás la compra en Discogs | `ui/cart-button.js`, `infrastructure/discogs-cart.js` | ✅ usado el 20/12 |
| 5.2 | Panel de progreso del carrito | Flotante | Progreso, minimizar, "Abrir carrito" | `ui/cart-progress-panel.js` | 🟡 |
| 5.3 | "Ya en el carrito" | Botones | Desactiva lo que ya está en el carrito | `domain/cart-orders.js` | ✅ |
| 5.4 | Envío exacto desde el carrito | Interno | Lee el carrito y usa el envío real de cada pedido | `infrastructure/cart-exact.js` | ✅ |

## 6. Lista de deseos (pestaña)

| # | Función | Dónde | Qué hace | Código | Estado |
|---|---|---|---|---|---|
| 6.1 | Grilla de discos (compacta / estándar) | Pestaña | Portadas, paginado, densidad | `renderers.js`, `ui/bindings-scan.js` | ⚪ |
| 6.2 | Ordenar por fecha y buscar | Pestaña | Por defecto, últimos agregados (como Discogs) | `domain/wantlist-sync.js` | ✅ (orden y búsqueda sin tildes arreglados 21/12) |
| 6.3 | Favoritos ★ | Estrella en cada disco | Marca prioritarios (pesan en presupuesto, caché y filtros) | `renderers.js` | ⚪ |
| 6.4 | Discos sin stock directo | Sección | Pestañas: no envían a tu país / agotados en el mundo / sin verificar; reescanear; "¿Hay stock?" | `renderers.js`, `infrastructure/discogs-market-stats.js` | ✅ clasificación (884 = 800 + 45 + 39) y "¿Hay stock?" (3 discos vs Discogs; una consulta a la vez, 21/12) |
| 6.5 | Exportar lista (Sheets / CSV) | Botón exportar | Copiar para Sheets en un clic o descargar CSV | `modals.js` | ✅ (exportar ofertas arreglado 21/12) |
| 6.6 | ~~Importar lista desde planilla~~ | — | Eliminado el 21/12 (reemplazaba la lista sin preguntar) | — | — |

## 7. Escuchar y ver discos

| # | Función | Dónde | Qué hace | Código | Estado |
|---|---|---|---|---|---|
| 7.1 | Inspector del disco | Clic en una fila | Estado explicado (Goldmine), notas del vendedor, datos del disco, lista de temas | `modals.js`, `domain/release-tracks.js`, `domain/track-match.js` (qué video es de cada tema) | ⚪ |
| 7.2 | Pre-escucha (YouTube de Discogs); el detalle del disco sigue el mismo tema, segundo y volumen (`ui/inspector-player.js`) | Botón escuchar | Barra fija con lista de temas y volumen; YouTube a través de `yt-relay.html` | `ui/preview-player.js`, `ui/preview-audio.js` | ⚪ |
| 7.3 | Adelanto de Apple Music (30 s) | Temas sin video | Busca el tema en iTunes | `infrastructure/apple-previews.js` | ⚪ |
| 7.4 | Buscar en YouTube | Inspector | Si Discogs no tiene videos | `modals.js` | ⚪ |

## 8. Estadísticas

| # | Función | Qué hace | Código | Estado |
|---|---|---|---|---|
| 8.1 | "X de N discos se consiguen con envío" | Con envío / hay copias pero no envían / ninguna copia | `ui/stats-renderer.js` | ✅ |
| 8.2 | Comprar todo, precio típico, rangos de precio | Copia más barata en el estado elegido | `domain/wantlist-stats.js` | ✅ (arreglado 21/12) |
| 8.3 | Tienda con más discos | Igual que el ranking | `domain/wantlist-stats.js` | ✅ |
| 8.4 | Desde dónde te los mandan / Estado de las copias | Mercado completo | `domain/wantlist-stats.js` | ✅ |
| 8.5 | Favoritos / Una sola copia | En el estado elegido | `domain/wantlist-stats.js` | ✅ |
| 8.6 | Precio frente a ventas recientes | Consulta el historial de ventas de Discogs (de a N discos, guardado 3 semanas) | `infrastructure/discogs-sales-history.js`, `ui/sales-history-renderer.js` | 🟡 (un caso comprobado) |
| 8.7 | Más accesibles (ranking paginado) | Lista de menor a mayor precio | `ui/stats-renderer.js` | ⚪ |

## 9. Coincidencias locales

| # | Función | Qué hace | Código | Estado |
|---|---|---|---|---|
| 9.1 | Cargar planilla (pegar, Excel, CSV) | Lee la planilla de una disquería | `local.js`, `domain/local-matcher.js` | ✅ (arreglado 21/12) |
| 9.2 | Asignar columnas | Artista, título, precio, estado, formato, ID/link, favorito | `local.js` | 🟡 |
| 9.3 | Cruzar con la lista | ID, exacto, columna única, parcial | `domain/local-matcher.js` | ✅ |

## 10. Ajustes y apariencia

| # | Función | Qué hace | Código | Estado |
|---|---|---|---|---|
| 10.1 | País del comprador | Define envíos y "envía a tu país" | `ui/bindings-scan.js` | ⚪ (solo Uruguay probado) |
| 10.2 | Moneda principal (USD, UYU, EUR… u "Original") | Moneda en que se muestran los precios | `domain/currency-service.js` | 🟡 |
| 10.3 | Cotización: del día (automática) o a mano | Tipo de cambio usado | `infrastructure/exchange-rates.js` | ⚪ (**no comparado con el cambio real que cobra Discogs / la tarjeta**) |
| 10.4 | Valores por defecto de filtros | Lote, estado, reputación | `ui/bindings-scan.js` | ⚪ |
| 10.5 | Idioma español / inglés | Toda la interfaz | `core/i18n.js`, `locales/` | ⚪ |
| 10.6 | Tema claro / oscuro (Noir) | Colores | `ui/theme-toggle.js`, `tokens.css` | ⚪ |
| 10.7 | Popup de la extensión | Estado de la cuenta y "Abrir panel" | `popup.html`, `popup.js` | ⚪ |
| 10.8 | Versión web (GitHub Pages) | Página de instalación; la app web no puede conectar la cuenta | `index.html` | ⚪ (decisión: se usa solo la extensión) |

---

## Resumen

- **Comprobadas contra Discogs o tu carrito:** filtros principales, envío y tablas de envío, presupuesto, compra
  inteligente, carrito, Estadísticas (casi toda) y Coincidencias locales.
- **Sin revisar:** reescaneo; lista de deseos
  (grilla, favoritos, sin stock, exportar e importar); inspector y pre-escucha; ajustes (moneda, cotización,
  idioma, tema); popup.
- **Nunca verificado y afecta lo que pagás:** impuestos de importación, recargo de la tarjeta o PayPal y el tipo
  de cambio real.
- **21/12, filtros:** arreglados origen, país, favoritos, buscador, orden, la opción NM, el envío gratis de
  supermegarecords y la conversión del umbral de envío gratis en otra moneda.
