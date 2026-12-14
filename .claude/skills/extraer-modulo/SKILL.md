---
name: extraer-modulo
description: Procedimiento para sacar una función de un archivo legacy (js/*.js) a un módulo propio sin cambiar comportamiento. Usar en cualquier partición de scanner.js, renderers.js, app.js, optimizer.js o parser.js.
---
# Extraer una función de un archivo legacy

Pasos, en orden. No saltear ninguno.

1. **Confirmar que es la versión que corre**: `grep -n "nombreFuncion" discogs-match-extension -r` y
   `npm run check:globals` (¿la pisa `facade.js`? ¿hay otra copia en `js/domain/` o `js/ui/`?).
2. **Listar llamadores**: todos los usos, incluidos `onclick=` en `dashboard.html` y `popup.js`.
3. **Caracterización primero**: si la función no está cubierta en `test/characterization/`, agregar un caso
   (agente `qa`) y generar el snapshot con el código SIN cambios. `npm test` en verde.
4. **Mover**: crear el archivo nuevo en la capa que corresponde (`js/domain/` si no toca DOM, `js/ui/` si renderiza).
   Mantener el mismo nombre global para no romper llamadores. Borrar el original (no dejar dos copias).
5. **Orden de carga**: agregar el `<script>` en `dashboard.html` ANTES de su primer uso en tiempo de carga.
6. **facade.js**: si reasignaba esa función, decidir explícitamente (plan aprobado) si sigue o se quita.
7. **Verificar**: `npm run check:syntax`, `npm run check:globals`, `npm test`. Ningún snapshot debería cambiar.
8. **Si es UI de escaneo**: pedir al usuario un escaneo real de ~10 discos y comparar resultados.
9. Un commit por función extraída, mensaje `refactor: extract <funcion> to <archivo>`.
