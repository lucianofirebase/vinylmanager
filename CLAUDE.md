# Vinyl Stock Manager

Extensión MV3 "Wishlist Matcher for Discogs" (`discogs-match-extension/`) + auditor Python independiente (`scripts/`).
La extensión corre en **dos modos**: como extensión (con `chrome.storage`) y como web estática
(GitHub Pages / iPhone: `index.html` → `dashboard.html`, sin objeto `chrome`, todo en `localStorage`).
Se usa **solo la extensión** (decisión del usuario, 2026-12-15): la web no puede conectar una cuenta de Discogs.
Publicada en la Chrome Web Store (aprobada 2026-12, visibilidad "no listada"): https://chromewebstore.google.com/detail/discogs-wishlist-matcher/kakkfindfpnbdppeekefacbnbjbejlio
— ID `kakkfindfpnbdppeekefacbnbjbejlio`. En GitHub Pages, `index.html` es la página de instalación (botón a la tienda; la
instalación a mano queda como alternativa), y Pages sigue sirviendo
`yt-relay.html`, que la extensión usa para la pre-escucha.

## Qué corre de verdad (leer antes de editar)
`dashboard.html` carga ~35 scripts clásicos que comparten globales de `window`. **El orden de carga es contrato**:
un archivo nuevo va en `dashboard.html` en la posición correcta. `facade.js` se carga casi al final y
**expone las APIs de dominio en `window`**; no debe pisar funciones legacy (`npm run check:globals` lo detecta).

Flujo real: `app.js` → `scanner.js:startMarketplaceScan` → `parser.js` (delega en `DiscogsParser`/`ShippingEngine`)
→ `parser.js:groupListingsBySeller` → `renderers.js:renderResults` + `optimizer.js:renderSmartPurchase`.

| Código nuevo que NO corre (decisión en etapa 3, ver `docs/decisiones-etapa-2.md`) | Lo que corre en su lugar |
|---|---|
| `AppStore` (salvo `displayCurrency`, que lee `CurrencyService.formatPrice`) | objeto global `state` (`state.js`) = fuente de verdad |

"Conectar con Discogs" (OAuth 1.0a): `js/infrastructure/discogs-oauth.js` + `js/ui/discogs-connect.js`, con el backend
`oauth-worker/` (Cloudflare Worker; guarda el Consumer Secret y **solo firma**: los pedidos a Discogs salen de la extensión, porque Discogs responde 429 a Cloudflare). Solo en la extensión (`chrome.identity`). Activo con `BACKEND_URL`
= https://vsm-discogs-oauth.vinylmanager.workers.dev (vacío = apagado). Es la **única** forma de conectar la cuenta: no hay token personal, usuario manual ni detección de sesión. Puesta en marcha: `oauth-worker/README.md`.

Sí se usan, como librerías: `ShippingEngine`, `DiscogsParser`, `CurrencyService`, `LocalMatcher`, `FilterEngine`, `OptimizerService`.

## Comandos
- `npm test` → unit + chequeo de globales + smoke + caracterización (todo).
- `npm run test:unit` · `npm run smoke` · `npm run check:globals` · `npm run check:syntax`
- `npm run build:css` → regenera `base.css` (clases de Tailwind que usa el código, con los colores de `tokens.css`). Correrlo al usar una clase nueva; `test/css-utilities.test.js` lo exige.
- `npm run snapshots:update` solo si un cambio de salida es **intencional**; revisar el diff de `test/characterization/__snapshots__/`.
- `node tools/build-fonts.js` → regenera `fonts/` (tipografías e íconos dentro de la extensión, sin Google Fonts). Correrlo al usar un ícono nuevo; `test/fonts-local.test.js` lo exige.
- `node tools/capture-store.js [carpeta]` → regenera las imágenes de la tienda (`store-assets/`: capturas y mosaico) con datos inventados (`tools/store-demo.js`).
- `node tools/compare-styles.js dump|diff` → compara el estilo computado de toda la app antes/después de tocar CSS (criterio: 0 diferencias).
- `node tools/build-store-zip.js [--first-upload]` → zip para la Chrome Web Store en `dist/`. Pasos y textos de la ficha: `docs/chrome-web-store.md`; política: `privacidad.html` (actualizarla si cambia qué datos se usan).
- Smoke y caracterización usan Chrome/Edge instalados vía `playwright-core` (sin red, `chrome` simulado).

## Reglas
@.agents/rules/architecture-and-code-quality.md
@.agents/rules/user-communication.md

- Antes de tocar una función, confirmar con `grep` que es la versión que corre (tabla de arriba y `facade.js`).
- No buscar con lecturas completas de `dashboard.html` (150 KB) ni `xlsx.full.min.js`: usar `grep`.
- Una tarea = un objetivo. Listar los archivos a tocar antes de editar.
- Prohibido editar: `*.zip`, `xlsx.full.min.js`, `_metadata/`, `scripts/config.json`.
- `dashboard.css` (en la rama `rediseno` ya no se carga) es **CSS legacy protegido**, no un archivo generado: se compiló una vez con Tailwind 3.4.19 y después
  se editó a mano (36 commits, ~1100 `!important`); no se puede regenerar sin perder estilos. Modificarlo requiere
  **autorización explícita del usuario** en cada caso (el hook `guard-protected.js` lo bloquea). Ver `.claude/rules/ui.md`
  y la propuesta de limpieza en `docs/propuesta-limpieza-dashboard-css.md`.
- Push a `origin` pre-aprobado por el usuario (2026-12-14): pushear sin preguntar después de cada commit con tests en verde. Nunca `--force`.
- Skills de terceros en `.claude/skills/` (solo texto, copiadas y revisadas el 2026-12-22; no se actualizan solas, revisar antes de reemplazarlas):
  `chrome-extensions` (GoogleChrome/modern-web-guidance@f86bda7), `frontend-design` (anthropics/claude-plugins-official@c9308d8),
  `workers-best-practices` (cloudflare/skills@632f781). Si contradicen las reglas o la estética de este proyecto, ganan las del proyecto.
