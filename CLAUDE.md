# Vinyl Stock Manager

Extensión MV3 "Discogs Wishlist Matcher" (`discogs-match-extension/`) + auditor Python independiente (`scripts/`).
La extensión corre en **dos modos**: como extensión (con `chrome.storage`) y como web estática
(GitHub Pages / iPhone: `index.html` → `dashboard.html`, sin objeto `chrome`, todo en `localStorage`).

## Qué corre de verdad (leer antes de editar)
`dashboard.html` carga ~35 scripts clásicos que comparten globales de `window`. **El orden de carga es contrato**:
un archivo nuevo va en `dashboard.html` en la posición correcta. `facade.js` se carga casi al final y
**expone las APIs de dominio en `window`**; no debe pisar funciones legacy (`npm run check:globals` lo detecta).

Flujo real: `app.js` → `scanner.js:startMarketplaceScan` → `parser.js` (delega en `DiscogsParser`/`ShippingEngine`)
→ `parser.js:groupListingsBySeller` → `renderers.js:renderResults` + `optimizer.js:renderSmartPurchase`.

| Código nuevo que NO corre (decisión en etapa 3, ver `docs/decisiones-etapa-2.md`) | Lo que corre en su lugar |
|---|---|
| `services/scan-coordinator.js` (`ScanCoordinator`) | `scanner.js:startMarketplaceScan` |
| `ui/smart-purchase-renderer.js` | `optimizer.js: renderSmartPurchase` |
| `DiscogsParser.groupListingsBySeller` | `parser.js: groupListingsBySeller` |
| `AppStore` (salvo `displayCurrency`, que lee `CurrencyService.formatPrice`) | objeto global `state` (`state.js`) = fuente de verdad |

Sí se usan, como librerías: `ShippingEngine`, `DiscogsParser`, `CurrencyService`, `LocalMatcher`, `FilterEngine`, `OptimizerService`.

## Comandos
- `npm test` → unit + chequeo de globales + smoke + caracterización (todo).
- `npm run test:unit` · `npm run smoke` · `npm run check:globals` · `npm run check:syntax`
- `npm run snapshots:update` solo si un cambio de salida es **intencional**; revisar el diff de `test/characterization/__snapshots__/`.
- Smoke y caracterización usan Chrome/Edge instalados vía `playwright-core` (sin red, `chrome` simulado).

## Reglas
@.agents/rules/architecture-and-code-quality.md
@.agents/rules/user-communication.md

- Antes de tocar una función, confirmar con `grep` que es la versión que corre (tabla de arriba y `facade.js`).
- No buscar con lecturas completas de `dashboard.html` (150 KB) ni `xlsx.full.min.js`: usar `grep`.
- Una tarea = un objetivo. Listar los archivos a tocar antes de editar.
- Prohibido editar: `*.zip`, `xlsx.full.min.js`, `_metadata/`, `dashboard.css` (generado por Tailwind), `scripts/config.json`.
- Push a `origin` pre-aprobado por el usuario (2026-12-14): pushear sin preguntar después de cada commit con tests en verde. Nunca `--force`.
