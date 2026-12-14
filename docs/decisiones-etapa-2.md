# Etapa 2.1 · Qué versión sobrevive en cada par duplicado

Estado: **aprobada e implementada** (2026-12-14): 2.3a `f9aa69f`, 2.3b `056037e`, 2.2 en el commit siguiente. 3.2 y 3.3 resueltas (ver al final). Base: `main` @ `a45b74e`.

Evidencia: se cargó `dashboard.html` en Chrome (arnés de `test/helpers/load-dashboard.js`) y se inspeccionó
qué función queda en `window` después de cargar los 34 scripts; más `grep` de todas las referencias.

**Principio:** sobrevive la versión que **hoy corre**. Así borrar la otra no cambia el comportamiento
y los snapshots de caracterización no deberían moverse.

## A. Módulos de la arquitectura paralela que no corren

| Módulo | Única referencia externa | Decisión | Cuándo |
|---|---|---|---|
| `ui/router.js` (`AppRouter`, 117 l.) | `facade.js:88` (namespace `App`, nadie lo lee) | **Borrar**. Corre `app.js: switchTab/navigateToView` | 2.3 |
| `ui/radar-renderer.js` (221 l.) | `facade.js:70-72` (fallback que nunca se activa: `scanner.js` ya define las funciones) | **Borrar** | 2.3 |
| `ui/wants-grid-renderer.js` (293 l.) | `facade.js:87` | **Borrar**. Es una copia divergente de `renderWantsListInManager` (no tiene el arreglo de favoritos de 1.1). Si se parte `renderers.js`, se parte desde la versión que corre | 2.3 |
| `infrastructure/api-client.js` (`DiscogsApiClient`, 91 l.) | solo `scan-coordinator.js` | **Borrar**. Corre `network.js` | 2.3 |
| `renderers.js: toggleWantPriority` | ninguna | **Borrar**. La estrella real es `toggleStar` en `renderWantsListInManager` | 2.3 |
| `facade.js: global.App = {...}` | ninguna | **Borrar** el namespace | 2.3 |
| `services/scan-coordinator.js` (415 l.) + `DiscogsParser.groupListingsBySeller` + `CacheRepository.cacheWants/getWantlist/setWantlist` | solo entre ellos | **Borrado en 3.2** (no se adoptó; ver al final) | 3.2 |
| `ui/smart-purchase-renderer.js` (308 l.) | `facade.js:86` | **Reemplazado en 3.3** (ver al final) | 3.3 |
| `core/store.js` (`AppStore`) + `core/events.js` | `app.js` escribe `displayCurrency`; `CurrencyService.formatPrice` (la que corre) la lee | **Mantener**. Solo `displayCurrency` es real; quitar `wants`/`currentTab` del store si existen sin uso | 2.3 |

Además: corregir el mensaje de `dashboard.js` ("16 decoupled modules active") para que no mienta.

## B. Funciones que `facade.js` reasigna: corre la de dominio

Verificado en el navegador: para las 22 reasignaciones, `window.X` es la flecha de `facade.js` que delega en el
módulo de dominio. Las copias legacy están muertas **aunque algunas tengan implementación propia distinta**.

| Copia legacy muerta | Qué corre | Decisión |
|---|---|---|
| `parser.js`: `calculateSellerShipping`, `parseWantlistHTML`, `parseLocalePrice`, `detectCurrencyInContext`, `parseShippingPoliciesJson`, `parseFreeShippingThresholds` (delegadores) | `facade.js` → `ShippingEngine` / `DiscogsParser` / `CurrencyService` | **Borrar las legacy**; `facade.js` queda como único punto que expone la API en `window` |
| `optimizer.js`: `getSmartPurchaseCombo`, `calculateWishlistCompletaStats` (delegadores) | `facade.js` → `OptimizerService` | **Borrar las legacy** |
| `state.js`: `formatPrice`, `isDomesticSeller`, `getConditionRank`, `upgradeDiscogsImageUrl` (**implementación propia**) + sus `window.X = X` (`state.js:430-437`) | `facade.js` → `CurrencyService` / `ShippingEngine` / `FilterEngine` / `DiscogsParser` | **Borrar las legacy**. No cambia nada visible: hoy ya no corren |
| `local.js: parseSheetText` (implementación propia) | `facade.js` → `LocalMatcher` | **Borrar la legacy** |
| `parser.js: parseReleaseHTML` | la **legacy** (desde 1.2, por el 4º argumento) | **Mantener legacy**; `facade.js` ya la respeta |

### Caso especial: `getCountryFlag` tiene dos versiones vivas
`state.js:240` la declara con `const`. Las llamadas directas `getCountryFlag(...)` del código legacy usan esa
(`currencyService.getCountryFlag`, la instancia); solo quien llama a `window.getCountryFlag` usa la de `facade.js`
(`CurrencyService.getCountryFlag`). **Decisión:** dejar una sola, la de `facade.js`, tras verificar en 2.3 que
ambas devuelven lo mismo para todos los países de `CURRENCY_MAP`. `check-globals` se amplía para detectar
reasignaciones de `facade.js` sobre `const`/`let`, que hoy se le escapaban.

## C. Duplicados auxiliares (M2/M3)

| Duplicado | Sobrevive | Se borra |
|---|---|---|
| Regex de envío gratis y `doesRegionMatchBuyer` (`parser.js:304-335`) | `shipping-engine.js` | `parser.js` (sin referencias: código muerto) |
| Lista de países UE (4 copias) | `ShippingEngine.EURO_COUNTRIES` / `isCountryEU` | copia local en `parser.js: groupListingsBySeller` (usar `isCountryEU`); `discogs-parser.js:732` cae con 3.2 |
| `escapeHTML` (4 copias) | `state.js` | las de `ui/*` caen con los módulos borrados; `monitor.js` es otra página y conserva la suya |
| `formatPrice` / `getCountryFlag` / `upgradeDiscogsImageUrl` en `smart-purchase-renderer.js` | — | cayeron con 3.3 |
| `currentAppView` declarado con `var` en `state.js:7` y `modals.js:10` | `state.js` | la redeclaración de `modals.js` |

## D. Caché de ASP (2.2, M1)

Sobrevive el formato **de `parser.js`** (`discogs_asp_banner_v12_`, 24 h, clave en minúsculas): es el que se
escribe y lee hoy y el que tiene tus datos guardados. Se mueve a `CacheRepository` como
`getCachedAspBanner`/`setCachedAspBanner` (el nombre que `DiscogsParser` ya busca), y se borran
`CacheRepository.getAspBanner/setAspBanner` (formato `v9_`, sin uso). `parser.js` delega en el repositorio.

Efecto esperado: `DiscogsParser.parseReleaseHTML` empieza a encontrar umbrales cacheados al parsear. El umbral
final por vendedor no debería cambiar (`groupListingsBySeller` ya le da prioridad al caché); se verifica con
un snapshot nuevo antes del cambio.

## Orden propuesto
1. **2.3a** Borrar todo lo de A (excepto lo postergado) y B. Smoke + caracterización: cero diffs.
2. **2.3b** C (auxiliares) y `getCountryFlag`. Cero diffs.
3. **2.2** Caché de ASP, con snapshot previo. Un commit por paso.

## Resolución 3.2 (2026-12-14)

`ScanCoordinator` **no se adoptó y se borró**. No lo usaba nada; su `loadWantlist` dependía de `apiClient` (borrado en 2.3a)
y su bucle de escaneo divergía del que corre: agrupaba con `DiscogsParser.groupListingsBySeller` (copia distinta de
`parser.js`), copiaba `communityStats` con `Object.assign` (pisaba valores con `null`) y no manejaba la interfaz.

En su lugar se partió `scanner.js:startMarketplaceScan` (351 → 83 líneas): reglas puras a `domain/scan-plan.js`
(`ScanPlan`, con tests unitarios) y la interfaz/cierre a funciones con nombre en `scanner.js`. Se borraron además
`DiscogsParser.groupListingsBySeller` y los métodos de `CacheRepository` que solo usaba `ScanCoordinator`
(`cacheWants`, `getWantlist`, `setWantlist`, `get/save/clearScanSession`, `clearAllCaches`). Red de seguridad:
`test/characterization/scan.characterization.test.js`.

## Resolución 3.3 (2026-12-14)

Se conservó `optimizer.js: renderSmartPurchase`. `SmartPurchaseRenderer` era una copia vieja de la tarjeta: al dibujar
las dos con los mismos datos, a la copia le faltaban los tooltips del recibo, el título de la barra de cobertura y la
nota de garantía de condición. Su contenido se reemplazó por el código que corre, movido sin cambios:
`ui/smart-purchase-renderer.js` tiene la galería (una sola para A y B), el HTML y los eventos; `renderSmartPurchase`
(413 → 30 líneas) coordina y toma los cálculos de `OptimizerService.calculateSmartPurchaseCandidates`. Única
diferencia posible: los ids de disco se comparan como texto al decidir qué discos están cubiertos.
Red de seguridad: `test/characterization/smart-purchase.characterization.test.js`.
