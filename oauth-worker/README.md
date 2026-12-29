# Backend de OAuth para "Conectar con Discogs"

Cloudflare Worker (plan gratuito) que permite conectar la cuenta de Discogs con un botón, sin tokens
manuales. Existe porque OAuth 1.0a firma cada pedido con el **Consumer Secret**, que no puede estar en la
extensión: el Worker lo guarda, guarda las credenciales de cada usuario y **firma** los pedidos.

**El Worker nunca habla con Discogs.** Discogs limita los pedidos por IP y a los que salen de Cloudflare les
responde 429 (las IP de salida de los Workers son compartidas; comprobado el 2026-12-15: 8 de 8 rechazados).
Por eso la extensión hace todos los pedidos a Discogs desde la PC del usuario, con el encabezado
`Authorization` que le firma el Worker: cada usuario usa su propio límite, igual que con el token personal.

```
Extensión ── POST /oauth/begin {return, state} ──────────▶ Worker: firma de request_token
Extensión ── POST api.discogs.com/oauth/request_token ──▶ Discogs: request token
Extensión ── POST /oauth/pending {token, secret, …} ────▶ Worker: lo guarda → URL de autorización
Usuario autoriza en discogs.com ──▶ Worker /oauth/callback ──▶ extensión #vsm_oauth=ok&code=…&state=N
Extensión ── POST /oauth/exchange {code} ───────────────▶ Worker: firma de access_token + ticket
Extensión ── POST api.discogs.com/oauth/access_token ───▶ Discogs: token del usuario
Extensión ── POST /oauth/session {ticket, token, secret} ▶ Worker: lo guarda → sesión opaca
Extensión ── GET api.discogs.com/oauth/identity (firmado) ▶ Discogs: nombre de usuario
Uso: POST /oauth/sign {url} (Bearer sesión) → firma → la extensión hace el GET a api.discogs.com
```

**Solo en la extensión.** Discogs no permite los pasos de request_token / access_token desde una página web
(su CORS no acepta POST), así que la versión web no puede conectar una cuenta.

- Código: `src/worker.js` (rutas y seguridad), `src/store.js` (almacenamiento) y `src/oauth1.js` (firma
  HMAC-SHA1, RFC 5849). Sin dependencias.
- Tests: `test/oauth-worker.test.js` (en la raíz del repo, `npm test`): el test hace de extensión contra un
  Discogs simulado que verifica cada firma, con un simulador de Durable Objects; y
  `test/regression/discogs-connect.test.js` (la app con Worker, Discogs y `chrome.identity` simulados).
- Cliente: `discogs-match-extension/js/infrastructure/discogs-oauth.js` (sesión, nonce y pedidos) y
  `discogs-match-extension/js/ui/discogs-connect.js` (botón, estado y errores).
- `BACKEND_URL` en `discogs-oauth.js` apunta al Worker publicado; vacío = la app no ofrece la conexión.

## Seguridad

**Almacenamiento: Durable Objects, no Workers KV.** KV es eventualmente consistente (un borrado puede tardar
~60 s en verse en otras regiones) y no tiene "leer y borrar" atómico: el mismo código o request token podría
canjearse dos veces desde dos regiones, y una sesión cerrada seguiría sirviendo un rato. En `store.js` cada
registro es un Durable Object con una sola instancia en el mundo que atiende sus pedidos de a uno: el canje
es atómico y un borrado vale al instante en todas partes. Se crean solos al publicar.

| Registro | Clave | Vence | Uso |
|---|---|---|---|
| Request token pendiente | `req:` + SHA-256(token) | 15 min | un solo uso (callback) |
| Código de vuelta | `code:` + SHA-256(código) | 5 min | un solo uso (`/oauth/exchange`) |
| Ticket de cierre | `fin:` + SHA-256(ticket) | 5 min | un solo uso (`/oauth/session`) |
| Sesión del usuario | `sess:` + SHA-256(sesión) | 180 días sin uso (se renueva al usarla) | hasta logout o revocación |

- **Firmas**: el Worker devuelve solo el encabezado `Authorization` de un pedido concreto (método + URL +
  nonce + hora). El Consumer Secret y el secreto del usuario no salen del Worker. El secreto del usuario pasa
  una vez por la extensión (Discogs se lo entrega al hacer access_token), que lo manda al Worker y lo descarta.
- **Credenciales**: los tokens de Discogs de cada usuario se guardan cifrados con AES-GCM (`TOKEN_ENC_KEY`),
  con la clave del registro como dato asociado: un registro copiado bajo otra clave no se puede descifrar.
  Lo guardado no contiene ni la sesión ni el código (solo sus SHA-256). Los registros vencidos se borran solos.
- **Revocación**: si el usuario revoca el acceso en Discogs, el primer pedido rechazado (401) hace que la app
  borre la sesión (acá y en el Worker) y pida reconectar. "Desconectar" la borra en el momento. Cambiar `TOKEN_ENC_KEY` sin cargar
  `TOKEN_ENC_KEY_PREVIOUS` invalida todas las sesiones de una vez (ver Mantenimiento).
- **Sesiones**: token aleatorio de 256 bits, solo en el `Authorization` (nunca en URLs). Cada sesión lleva
  únicamente a su propio registro, así que con una sesión no se llega a la cuenta de otro usuario.
- **Callback**: la vuelta solo va a páginas exactas de `ALLOWED_RETURN_URLS` (origen + ruta). La app manda un
  nonce (`state`) que vuelve en el fragmento y solo acepta el que generó: un enlace preparado por otra persona
  no puede conectarte a una cuenta ajena. El código viaja en el fragmento (`#`), que no llega a ningún servidor,
  y la app lo borra de la barra al leerlo.
- **CORS y orígenes**: solo `ALLOWED_ORIGINS` recibe permisos de CORS, y un `Origin` ajeno se rechaza (403) en
  todas las rutas de la app. Un pedido pendiente no se puede pisar (409). Se firman **GET** solo a
  las rutas que usa la app (`READ_PATHS` en `worker.js`: perfil, lista de deseos, colección, búsqueda, discos,
  estadísticas de venta y políticas de envío; ni pedidos, ni mensajes, ni inventario; sin `oauth_*` en la consulta ni
  `?token=`) y **PUT/DELETE** solo de `/users/{usuario}/wants/{id}`: con una sesión robada, lo único que se podría
  modificar es la lista de deseos. Si la app va a leer algo nuevo, primero se suma ahí y se publica el Worker.
- **Registros**: si algo falla queda la ruta y el motivo (Observability), sin tokens, secretos ni direcciones completas; los errores devuelven "Error interno" sin detalles y las
  respuestas llevan `Cache-Control: no-store`.

Riesgos que quedan (aceptados): la sesión se guarda en el `localStorage` de la app, así que un fallo de XSS en
la app podría leerla (da esas lecturas, incluido el perfil propio con el email, y cambios en la lista de deseos; se corta con "Desconectar" o revocando en Discogs). El plan gratuito
de Cloudflare permite 100.000 pedidos por día al Worker (y a los Durable Objects): cada pedido a la API es una
firma, así que alcanza para varios usuarios escaneando por día.

## Puesta en marcha (una sola vez)

Ya hecho (2026-12-15): app "VinylStock" en Discogs, Worker en `https://vsm-discogs-oauth.vinylmanager.workers.dev`
con sus 3 secretos, y `BACKEND_URL` configurado. Estos pasos quedan para rehacerlo desde cero.

Requiere Node (ya está) y una cuenta gratuita de Cloudflare. Los comandos se corren dentro de `oauth-worker/`
(desde otra carpeta, agregar `--name vsm-discogs-oauth` a `secret put`, o `-c <ruta>/wrangler.toml` a `deploy`).

1. **Registrar una app nueva en Discogs**: https://www.discogs.com/settings/developers → *Create an Application*.
   No reutilizar la app cuyas credenciales quedaron en el historial público de `scripts/config.json` (ver abajo).
   - Nombre: `Vinyl Stock Manager` (Discogs lo muestra al autorizar).
   - Callback URL: `https://vsm-discogs-oauth.<tu-subdominio>.workers.dev/oauth/callback`
     (el subdominio lo ves en el paso 4; se puede editar después).
   - Anotar **Consumer Key** y **Consumer Secret**.
2. **Entrar a Cloudflare**: `npx wrangler login`
3. **Secretos** (se escriben directo en Cloudflare; no quedan en archivos):
   - `npx wrangler secret put DISCOGS_CONSUMER_KEY`
   - `npx wrangler secret put DISCOGS_CONSUMER_SECRET`
   - `npx wrangler secret put TOKEN_ENC_KEY` con el valor de
     `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
4. **Publicar**: `npx wrangler deploy` → muestra la URL `https://vsm-discogs-oauth.<subdominio>.workers.dev`.
   (Para revisar sin publicar: `npx wrangler deploy --dry-run`.)
5. **Activar en la app**: poner esa URL (sin barra final) en `BACKEND_URL` de
   `discogs-match-extension/js/infrastructure/discogs-oauth.js`, recargar la extensión y probar
   *Ajustes → Conectar con Discogs* (y en el asistente de inicio).

## ID fijo de la extensión

La extensión se instala "sin empaquetar", y en ese caso Chrome le da a cada instalación un ID distinto (sale de
la carpeta). La vuelta de Discogs va a `https://<ID>.chromiumapp.org/discogs`, así que con IDs distintos el
Worker rechazaría la vuelta de cada amigo. Por eso `manifest.json` tiene un `"key"` (clave pública) que fija el
ID en **`kakkfindfpnbdppeekefacbnbjbejlio`** en cualquier computadora, y `wrangler.toml` ya lo tiene cargado
(un test verifica que coincidan).

- La clave privada quedó en `keys/discogs-match-extension.pem`, fuera del repositorio (`.gitignore`). Solo
  hace falta para empaquetar un `.crx` o publicar en la Chrome Web Store con el mismo ID: guardala en un lugar
  seguro. Para cargar la extensión sin empaquetar no se usa.
- **Tu instalación actual cambia de ID** la primera vez: en `chrome://extensions` quitá la extensión y volvé a
  cargar la carpeta ("Cargar descomprimida"). Lo guardado por la versión anterior (ajustes, país, token, caché,
  análisis guardado) queda con el ID viejo, así que hay que volver a elegir el país y conectar la cuenta.
- **Para tus amigos**: compartiles la carpeta `discogs-match-extension` actualizada, o el zip del repositorio
  (enlace de descarga en el README principal; la carpeta de la extensión está adentro). Cargan la carpeta en `chrome://extensions` con el
  modo de desarrollador, tocan **Conectar con Discogs**, autorizan en la página de Discogs y listo.

## Mantenimiento

- **Rotar la clave de cifrado** sin desconectar a nadie: `wrangler secret put TOKEN_ENC_KEY_PREVIOUS` con la
  clave actual, después `wrangler secret put TOKEN_ENC_KEY` con una nueva. Las sesiones se vuelven a cifrar con
  la nueva al usarse (una vez por día como mucho); pasados 180 días se puede borrar `TOKEN_ENC_KEY_PREVIOUS`.
  Para **desconectar a todos** (por ejemplo, si se filtró la clave): cambiar `TOKEN_ENC_KEY` sin cargar la anterior.
- **Rotar el Consumer Secret**: crear otra app en Discogs, cargar sus credenciales con `wrangler secret put` y
  borrar la vieja. Los usuarios tienen que volver a conectar.

## Credenciales expuestas en el historial (acción pendiente)

El commit `0b2d3a1` (2026-11-06) publicó en este repositorio (público) `scripts/config.json` con un
`consumer_key` / `consumer_secret` de Discogs del auditor Python. El archivo ya está en `.gitignore`, pero
sigue en el historial. Hay que dar por comprometidas esas credenciales: borrar esa app en
https://www.discogs.com/settings/developers (o regenerar su secreto si Discogs lo permite) y poner las nuevas
solo en el `scripts/config.json` local. Reescribir el historial no alcanza (pudo haberse copiado) y no se hizo.

## Sin token personal

Desde 2026-12-15 la cuenta conectada es la única forma de usar la API: se quitaron el campo del token personal,
el usuario manual y la detección de la sesión de discogs.com. Al abrir la app se borran los tokens que hubieran
quedado guardados de versiones anteriores. Sin cuenta conectada, los pedidos a la API salen sin identificar y
la app no deja cargar la lista ni escanear. Los registros ocultan tokens y claves de las URL.
