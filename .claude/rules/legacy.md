---
paths:
  - "discogs-match-extension/js/*.js"
---
# Capa legacy (js/*.js)
- Esta capa es la que corre. No agregar lógica de negocio nueva acá: delegar en `js/domain/` y llamar desde acá.
- `facade.js` reasigna globales DESPUÉS de esta capa. Si editás una función de `parser.js`, `state.js`, `optimizer.js`
  o `local.js`, revisá si `facade.js` la pisa (`npm run check:globals` lo lista); si la pisa, tu cambio no tiene efecto.
- Todo `const`/`let` de nivel superior es global compartido entre los ~35 scripts: un nombre repetido rompe la carga.
- Las funciones gigantes (`renderResults`, `startMarketplaceScan`, `renderSmartPurchase`, `loadWantlist`) no se parten
  sin tests de caracterización previos (skill `extraer-modulo`).
- No usar `typeof X !== 'undefined'` para tapar dependencias que deberían existir: que falle visible.
