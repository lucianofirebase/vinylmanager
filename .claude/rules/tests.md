---
paths:
  - "test/**"
---
# Tests
- `node:test` + `node:assert`. Sin frameworks extra. Unit tests en `test/*.test.js`.
- Sin red: fixtures en `test/fixtures/` (HTML/JSON de Discogs guardado o sintético, sin datos personales).
- Smoke y caracterización usan `test/helpers/load-dashboard.js` (Chrome headless, red bloqueada, `chrome` simulado).
- Un snapshot de `test/characterization/__snapshots__/` solo se regenera si el cambio de salida es intencional,
  y el commit lo explica.
