---
paths:
  - "discogs-match-extension/js/domain/**"
  - "discogs-match-extension/js/infrastructure/**"
---
# Dominio e infraestructura
- Sin DOM directo (salvo `DOMParser` para parsear HTML). Sin `document`, sin `window.state`.
- Mantener el patrón IIFE `(function(global){...})(typeof window !== 'undefined' ? window : globalThis)`
  y el `module.exports` final: los tests de Node dependen de eso.
- Todo cambio de comportamiento va con su test en `test/` (o actualiza un snapshot de caracterización a propósito).
- Las dependencias se reciben por parámetro (ej. `currencyService`, `cacheRepo`) con fallback a `global.X`.
