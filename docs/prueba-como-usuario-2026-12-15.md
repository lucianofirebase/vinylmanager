# Prueba como usuario — 2026-12-15

Edge 159, perfil limpio, extensión cargada desde `main` (80d401d), cuenta de Discogs real (877 discos en la lista).
Recorrido: primer arranque → conectar → cargar lista → analizar (≈ 7 min, 5327 ofertas, 2187 vendedores) →
resultados → abrir vendedor → pre-escucha → ↻ de un vendedor lejano → estadísticas → cambio de país/moneda →
lista de deseos y navegación → modo oscuro. Anchos: 921 (ventana real), 768, 1100, 1300.

## Bugs

Arreglados: B1, B2, B3, B5 y B6, cada uno con su test de regresión. B4 no era un bug: con el Atrás real del
navegador vuelve a los resultados (la prueba usaba `history.back()` desde un script).

| # | Qué pasa | Dónde | Gravedad |
|---|---|---|---|
| B1 | Al analizar sin país, **recién después de elegir el modo** aparece "Por favor selecciona tu país…" y en esa pantalla no hay selector visible: hay que adivinar que está en la ruedita → País. | lista de deseos → Iniciar análisis | alta |
| B2 | Entre ~900 y ~1000 px de ancho la tarjeta de vendedor se rompe: **no aparece el nombre del vendedor**, el país se monta sobre "48 DE 877" y la etiqueta de envío queda en dos renglones. A 768, 1100 y 1300 se ve bien. | ranking, sección 2 | alta |
| B3 | A 921 px las pestañas del header se pisan con el selector de orden ("Lista d[Mayor coincidencia]"). | header de resultados | media |
| B4 | Botón **Atrás del navegador** (y `history.back()`) estando en la lista de deseos no volvió a los resultados; el historial quedó igual. A verificar a mano (podría ser la intervención de historial de Edge con clics sin gesto). | navegación | media |
| B5 | En pesos argentinos los precios salen con "$" solo ($1.193.689), igual que el dólar. Uruguay sí dice "$U". | moneda ARS (y probablemente otras) | media |
| B6 | Durante el escaneo, la barra inferior (< 1024 px) sigue ofreciendo ACTUALIZAR y ANALIZAR. También antes de tener cuenta o lista. | barra móvil | baja |

## Lo que anduvo bien
- Conectar con Discogs, cargar 877 discos (≈ 9 s) y analizar, con tiempo restante a la vista.
- Envío de un vendedor lejano (puesto 87): se resuelve al verlo en pantalla (tardó 4–12 s, esperando la tanda en
  curso) y se mantiene después del ↻.
- Pre-escucha: arranca al toque, con tema y avance.
- Estadísticas: los números cierran (796 + 44 + 37 = 877) y se entienden. Modo oscuro prolijo.
- Cambio de país: recalcula envíos, etiquetas ("ENVÍA A ARGENTINA") y moneda.

## Confusiones y textos
- Mezcla "tú" y voseo: "Selecciona cómo quieres", "ya tienes", "¿Cómo deseas analizar…?", "Navega o despliega",
  "Por favor selecciona tu país". "sin ventanas divididas" no se entiende.
- Restos de relleno: "DISCOGS ARCHIVE SCANNER // RADAR v2.4", "33⅓ RPM • HI-FI LATAM PROXY", corchetes
  "[ ORIGEN DE DISCOS / COMIENZO ]", "[ MODO DE ESCANEO ]", "[ MÁS ACCESIBLES ]".
- El header dice "DISCOGS MATCHER"; la extensión se llama "Discogs Wishlist Matcher".
- Primer análisis en un perfil nuevo: ofrece "USAR CACHÉ (RECOMENDADO) · INSTANTÁNEO" cuando no hay nada guardado.
- "Cargando página 2 (API)…": no dice de cuántas ni cuántos discos lleva.
- Con la lista recién cargada no dice "877 discos" (el header recién lo muestra en resultados) y dice "0 coincidencias".
- Dos "Analizar" a la vista (INICIAR ANÁLISIS y ANALIZAR abajo); "SHEETS" y "PLANILLA" juntos en una lista que vino de Discogs.
- Desplegable de país del asistente con dos flechas; país sin preseleccionar aunque el navegador sea es-UY.
- El aviso "volvé a analizar" al cambiar de país es un toast de 8 s: si mirás para otro lado, no lo ves.
- Países en inglés en estadísticas y tarjetas ("Germany", "United Kingdom") y en español en otros lados ("Brasil").
- Los filtros (Lote, Estado…) se ven en la pestaña Estadísticas pero no la afectan.
- Las casillas de cada disco en la tabla del vendedor no dicen para qué son.
- La tarjeta de vendedor tiene doble borde y mucho espacio vacío arriba y abajo.

## Mejoras que propondría (por impacto)
1. **Pedir el país al principio** (o tomarlo del perfil de Discogs / del idioma del navegador) y no dejar analizar sin él. Arregla B1.
2. **Precio y disponibilidad en la lista de deseos** después de analizar: "desde $U456 · 12 ofertas" o "sin copias", con orden por precio.
3. **Aviso de país distinto persistente** (franja arriba de los resultados con "Volver a analizar") en vez de un toast.
4. **Alertas de discos nuevos** (revisión periódica en segundo plano + notificación).
5. **Carrito por vendedor**: usar las casillas para armar la compra, con total y "abrir todo en Discogs".
6. **"¿Es buen precio?"** al lado de cada oferta, comparando con las otras copias.
7. Animaciones: números que cuentan al aparecer, transición entre vistas, tarjetas "esqueleto" mientras se consulta el envío.

Capturas: `u-00` … `u-21` en el scratchpad de la sesión (`C:\Users\PERSONAL\AppData\Local\Temp\claude\s\485317013639\scratchpad`).

## Segunda vuelta: intentar romperla (2026-12-16)

Con la cuenta conectada y los análisis con caché (~35 s para 877 discos en vez de ~7 min).

### Encontrado y arreglado
| # | Qué pasaba | Riesgo | Test |
|---|---|---|---|
| S1 | El enlace "Ver oferta" (tarjeta del vendedor y estadísticas) armaba el `href` con el ID y la URL de la oferta sin escapar: un valor raro de Discogs podía meter HTML, o un enlace `javascript:`. Ahora hay una sola función, `discogsOfferUrl` (`state.js`), que solo acepta https de discogs.com y codifica el ID. | Inyección de HTML (XSS) en la página de la extensión | `test/regression/hostile-discogs-data.test.js` |
| S2 | Exportar a CSV o copiar para Sheets dejaba pasar un título o vendedor como `=HYPERLINK(...)`, que la planilla ejecuta como fórmula; un tab o salto de línea en un título desarmaba las filas del TSV. | Inyección de fórmulas en Excel/Sheets | ídem |
| S3 | Cancelar un reanálisis guardaba los resultados parciales como si fuera un análisis terminado: se perdían los resultados completos anteriores, en pantalla y en "Retomá tu último análisis". Ahora vuelven los anteriores, con un aviso. | Pérdida de datos | `test/regression/cancel-rescan-keeps-results.test.js` |
| S4 | Después de cancelar, el botón del escaneo siguiente decía "Cancelando..." desde el principio. | Confusión | ídem |

### Probado y resistió
- HTML y comillas en títulos, artistas, sellos, vendedores, países y estados de todas las vistas (lista, vendedores, detalle, estadísticas, inspector, coincidencias locales, planilla local de 3000 filas).
- `localStorage` corrupto o manipulado: JSON roto, tipos equivocados, país con HTML, tasas negativas o `NaN`, wants con `null`. Arranca en el asistente sin errores.
- Doble clic en "Usar caché", tres "↻" seguidos (avisa "Ya hay un escaneo en curso"), "Analizar" durante el escaneo (deshabilitado arriba y abajo).
- Ocho cambios de país en dos segundos: termina con el último país, moneda y chips de envío coherentes.
- Buscador con `(`, `[a-`, `\`, `.*`, 5000 caracteres y HTML: es texto plano, sin errores ni inyección.
- `postMessage` del reproductor: solo acepta mensajes del iframe propio; `yt-relay.html` solo reenvía comandos de la API.

### Menores (arreglados después, `test/regression/minor-ui-glitches.test.js`)
- Doble clic en "Iniciar análisis" abría y cerraba el diálogo: ahora el fondo ignora el segundo clic de un doble clic.
- El encabezado seguía diciendo "342 coincidencias" cuando la búsqueda dejaba 0 vendedores: ahora baja a 0.
- "No se encontraron vendedores": textos en "tú"; pasados a la sesión del idioma.
