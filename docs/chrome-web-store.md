# Publicar en la Chrome Web Store

Panel: https://chrome.google.com/webstore/devconsole · Política de privacidad:
https://lucianofirebase.github.io/vinylmanager/privacidad.html (archivo `privacidad.html` en la raíz del repo).

## 1. Paquete

```powershell
node tools/build-store-zip.js --first-upload
```

Genera `dist/discogs-match-extension-store-v<versión>-first-upload.zip`.

- Saca el campo `key` del manifest, porque la tienda no lo acepta.
- Agrega `keys/discogs-match-extension.pem` como `key.pem`, para que la tienda conserve el ID actual
  `kakkfindfpnbdppeekefacbnbjbejlio`. Ese es el ID que acepta el Worker de "Conectar con Discogs".

**Después de subirlo, mirar la pestaña Paquete del panel:**

- **El ID es `kakkfindfpnbdppeekefacbnbjbejlio`:** listo, no hay que tocar el Worker.
- **El ID es otro:** agregarlo, separado por coma, en `oauth-worker/wrangler.toml`:
  - `ALLOWED_ORIGINS`, como `chrome-extension://<id>`;
  - `ALLOWED_RETURN_URLS`, como `https://<id>.chromiumapp.org/discogs`.

  Después, volver a desplegar el Worker. Sin esto, la versión de la tienda no puede conectar la cuenta.

**Actualizaciones:**

1. Subir `"version"` en `manifest.json`.
2. Correr `node tools/build-store-zip.js` (sin `--first-upload`).
3. En el panel: Paquete → Subir paquete nuevo.

## 2. Ficha de Play Store (pestaña "Ficha de la tienda")

- **Idioma:** Español (Latinoamérica).
- **Categoría:** Compras (Shopping).
- **Nombre:** sale del manifest (Wishlist Matcher for Discogs).
- **Descripción breve:** sale del manifest. Tope de 132 caracteres.

**Descripción:**

```
Encontrá los vendedores de Discogs que tienen más discos de tu lista de deseos y ahorrá en envíos combinados.

Cómo funciona
1. Conectás tu cuenta de Discogs (la contraseña la escribís en discogs.com; la extensión nunca la ve).
2. La extensión lee tu lista de deseos y busca las copias en venta de cada disco en el marketplace.
3. Te muestra un ranking de vendedores por cantidad de coincidencias, con el precio total y el envío a tu país.

Qué podés hacer
• Ranking de vendedores con los discos que tienen de tu lista, precio y envío estimado.
• Compra inteligente: combinaciones de vendedores que cubren más discos por menos plata.
• Presupuesto: decís cuánto querés gastar y te arma las compras que entran, con el envío incluido.
• Filtros por estado del disco (escala Goldmine), país, reputación y cantidad mínima de coincidencias.
• Gangas: solo los discos que hoy cuestan menos que la mediana de sus ventas en Discogs.
• Marcar discos prioritarios para que pesen más en el ranking.
• Inspector de cada copia: estado del disco y de la funda, comentarios del vendedor y pre-escucha.
• Estadísticas de tu lista y comparación con una planilla de stock (Excel o CSV) que cargues vos.
• Guardado del último análisis para retomarlo sin volver a escanear.
• Qué cambió desde el último escaneo: copias nuevas, rebajas y discos que volvieron a conseguirse.
• Tema claro y oscuro.

Privacidad
Los resultados quedan en tu navegador. Sin publicidad, sin analítica, sin rastreo.
Política completa: https://lucianofirebase.github.io/vinylmanager/privacidad.html

Es gratis. Si te sirve, hay un link para dejar una propina voluntaria por Mercado Pago: la recibe el autor (no Google), se paga en el sitio de Mercado Pago y no desbloquea ninguna función.

Esta aplicación usa la API de Discogs, pero no está afiliada a Discogs ni cuenta con su patrocinio o aval. «Discogs» es una marca de Zink Media, LLC.
```

**Imágenes (en `store-assets/`):**

- Ícono 128×128: `discogs-match-extension/icons/icon128.png`.
- Capturas 1280×800: `store-assets/captura-*.png`. Mínimo 1, máximo 5. Rehacerlas si cambia el aspecto de la app.
- Mosaico promocional pequeño 440×280: `store-assets/promo-440x280.png`.
- Las capturas y el mosaico se regeneran juntos con `node tools/capture-store.js`, con datos inventados (`tools/store-demo.js`).

## 3. Prácticas de privacidad (pestaña "Privacidad")

**Propósito único:**

```
Comparar la lista de deseos de Discogs del usuario con el marketplace de Discogs para mostrar qué vendedores tienen más de esos discos en venta y cuánto cuesta comprarlos con envío.
```

**Justificación de permisos:**

| Permiso | Justificación |
|---|---|
| `storage` | Guardar en el navegador la lista de deseos, las preferencias (país, moneda, filtros) y la sesión de conexión con Discogs. |
| `unlimitedStorage` | El último análisis (miles de ofertas de cientos de vendedores) se guarda localmente para retomarlo sin volver a escanear; supera el límite de 10 MB. |
| `identity` | Abrir la ventana de autorización OAuth de Discogs (`chrome.identity.launchWebAuthFlow`) para conectar la cuenta. |
| `scripting` | Inyectar en esa pestaña de discogs.com el script que pide las páginas del marketplace, si el content script todavía no cargó. |
| `declarativeNetRequestWithHostAccess` (reemplaza a `declarativeNetRequest` desde 1.1.1) | Enviar el encabezado `Referer: https://www.discogs.com/` en los pedidos de la extensión a discogs.com (imágenes y páginas), que Discogs exige. Regla fija en `rules.json`, limitada a los pedidos que hace la propia extensión. |
| Permiso de host `*.discogs.com`, `api.discogs.com` | Leer la lista de deseos (API de Discogs), las ofertas, vendedores y envíos del marketplace de Discogs y el carrito del usuario; agregar o quitar del carrito las ofertas que el usuario elige. |
| Permiso de host `itunes.apple.com` (nuevo en 1.1.0) | Buscar en el buscador público de iTunes el adelanto de 30 segundos de los temas que no tienen video en Discogs (solo se envían el artista y el título del disco). El buscador no admite pedidos desde una extensión sin este permiso. |

**Código remoto:**

- Respuesta: **No, no uso código remoto.**
- Todo el JavaScript va dentro del paquete; la CSP es `script-src 'self'`.
- El único iframe externo es el reproductor de YouTube (pre-escucha), que muestra un video y no ejecuta código en la extensión.

**Uso de datos (marcar):**

- ✔ **Información de autenticación:** el token OAuth de Discogs, guardado cifrado en el servidor de conexión.
- ✔ **Contenido del sitio web:** las páginas y datos del marketplace de Discogs que se leen para el análisis, y el carrito de Discogs del usuario.
- Lo demás, sin marcar:
  - información personal identificable;
  - salud;
  - información financiera y de pago;
  - comunicaciones personales;
  - ubicación;
  - historial web;
  - actividad del usuario.

  El país de envío es una preferencia que se guarda solo en el navegador.

**Certificar las tres declaraciones:**

1. No vendo ni transfiero datos a terceros fuera de los casos permitidos.
2. No los uso para fines ajenos al propósito único.
3. No los uso para crédito o préstamos.

**URL de la política de privacidad:** https://lucianofirebase.github.io/vinylmanager/privacidad.html

## 4. Distribución

- **Visibilidad:**
  - "No listada" para empezar: solo entra quien tiene el link.
  - "Pública" cuando ya esté probada.
- **Regiones:** todas.
- **Aprobada en 2026-12** (no listada): https://chromewebstore.google.com/detail/discogs-wishlist-matcher/kakkfindfpnbdppeekefacbnbjbejlio
  - `index.html` y el README ya apuntan a la tienda; la instalación manual queda como alternativa.
  - Pendiente: pasar la visibilidad a "Pública" cuando se decida.
