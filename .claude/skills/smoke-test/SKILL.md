---
name: smoke-test
description: Verifica que dashboard.html carga sin errores y que las funciones clave del escaneo existen y se ejecutan. Usar después de cualquier cambio en discogs-match-extension/ y antes de dar una tarea por terminada.
---
# Smoke test del dashboard

1. Si no existe `node_modules/playwright-core`, correr `npm install` (pedir permiso).
2. Correr `npm run smoke`. Abre `dashboard.html` en Chrome/Edge headless en modo extensión (con `chrome`
   simulado) y en modo web (sin `chrome`), con toda la red externa bloqueada.
3. Correr `npm run check:globals` (colisiones de globales entre los ~35 scripts).
4. Si falla:
   - "Errores de página" → excepción al cargar: el mensaje dice el script y la línea.
   - "Faltan globales" → una función que usa el escaneo dejó de existir (revisar el último refactor y `facade.js`).
   - `console.error` inesperado → si es esperable (red bloqueada), agregarlo a `IGNORED_CONSOLE` en
     `test/smoke/dashboard.smoke.test.js` con un comentario del por qué; si no, es un bug.
5. Una función global nueva que el escaneo necesite → agregarla a `REQUIRED_GLOBALS` en ese archivo.
