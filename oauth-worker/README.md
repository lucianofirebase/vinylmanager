# Backend de OAuth para "Conectar con Discogs"

Cloudflare Worker (plan gratuito) que permite conectar la cuenta de Discogs con un botón, sin tokens
manuales. Existe porque OAuth 1.0a firma cada pedido con el **Consumer Secret**, que no puede estar en la
extensión ni en la web: el Worker lo guarda y firma los pedidos de lectura de cada usuario conectado.

```
App ──"Conectar"── /oauth/start?return=…&state=N ──▶ discogs.com/oauth/authorize (el usuario autoriza)
App ◀── #vsm_oauth=ok&code=…&state=N ── /oauth/callback ◀──────────┘
App (acepta solo si N es el nonce que ella generó) ── POST /oauth/session {code} ──▶ sesión opaca
App ── GET /api/users/…/wants (Bearer sesión) ──▶ Worker firma con OAuth ──▶ api.discogs.com
```

- Código: `src/worker.js` (rutas y seguridad), `src/store.js` (almacenamiento) y `src/oauth1.js` (firma
  HMAC-SHA1, RFC 5849). Sin dependencias.
- Tests: `test/oauth-worker.test.js` (en la raíz del repo, `npm test`), con un Discogs simulado que verifica
  cada firma y un simulador de Durable Objects.
- Cliente: `discogs-match-extension/js/infrastructure/discogs-oauth.js` (sesión, nonce y pedidos) y
  `discogs-match-extension/js/ui/discogs-connect.js` (botón, estado y errores).
- Mientras `BACKEND_URL` esté vacío en `discogs-oauth.js`, la app no ofrece la conexión y todo sigue como antes.

## Seguridad

**Almacenamiento: Durable Objects, no Workers KV.** KV es eventualmente consistente (un borrado puede tardar
~60 s en verse en otras regiones) y no tiene "leer y borrar" atómico: el mismo código o request token podría
canjearse dos veces desde dos regiones, y una sesión cerrada seguiría sirviendo un rato. En `store.js` cada
registro es un Durable Object con una sola instancia en el mundo que atiende sus pedidos de a uno: el canje
es atómico y un borrado vale al instante en todas partes. Se crean solos al publicar.

| Registro | Clave | Vence | Uso |
|---|---|---|---|
| Request token pendiente | `req:` + SHA-256(token) | 15 min | un solo uso (callback) |
| Código de canje | `code:` + SHA-256(código) | 2 min | un solo uso (`/oauth/session`) |
| Sesión del usuario | `sess:` + SHA-256(sesión) | 180 días sin uso (se renueva al usarla) | hasta logout o revocación |

- **Credenciales**: los tokens de Discogs de cada usuario se guardan cifrados con AES-GCM (`TOKEN_ENC_KEY`),
  con la clave del registro como dato asociado: un registro copiado bajo otra clave no se puede descifrar.
  Lo guardado no contiene ni la sesión ni el código (solo sus SHA-256). Los registros vencidos se borran solos.
- **Revocación**: si el usuario revoca el acceso en Discogs, el primer pedido rechazado borra la sesión y la
  app pide reconectar. "Desconectar" la borra en el momento. Cambiar `TOKEN_ENC_KEY` sin cargar
  `TOKEN_ENC_KEY_PREVIOUS` invalida todas las sesiones de una vez (ver Mantenimiento).
- **Sesiones**: token aleatorio de 256 bits, solo en el `Authorization` (nunca en URLs). Cada sesión lleva
  únicamente a su propio registro, así que con una sesión no se llega a la cuenta de otro usuario.
- **Callback**: la vuelta solo va a páginas exactas de `ALLOWED_RETURN_URLS` (origen + ruta). La app manda un
  nonce (`state`) que vuelve en el fragmento y solo acepta el que generó: un enlace preparado por otra persona
  no puede conectarte a una cuenta ajena. El código viaja en el fragmento (`#`), que no llega a ningún servidor,
  y la app lo borra de la barra al leerlo.
- **CORS y orígenes**: solo `ALLOWED_ORIGINS` recibe permisos de CORS, y un `Origin` ajeno se rechaza (403) en
  las rutas que usan sesión o código. El proxy hace **solo GET** a `api.discogs.com`, no acepta `oauth_*` en la
  consulta ni reenvía `?token=`: con una sesión robada no se puede modificar la cuenta.
- **Registros**: no se loguean tokens ni secretos; los errores devuelven "Error interno" sin detalles y las
  respuestas llevan `Cache-Control: no-store`.

Riesgos que quedan (aceptados): la sesión se guarda en el `localStorage` de la app, así que un fallo de XSS en
la app podría leerla (solo da lectura, y se corta con "Desconectar" o revocando en Discogs). El plan gratuito
de Cloudflare permite 100.000 pedidos por día al Worker.

## Puesta en marcha (una sola vez)

Requiere Node (ya está) y una cuenta gratuita de Cloudflare. Los comandos se corren dentro de `oauth-worker/`.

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
- **Para tus amigos**: compartiles la carpeta `discogs-match-extension` actualizada (o un zip nuevo hecho desde
  ella; el `.zip` viejo del repositorio no tiene el `"key"`). Cargan la carpeta en `chrome://extensions` con el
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

## Compatibilidad

El token personal (Ajustes → Token de Acceso Personal) sigue funcionando cuando no hay cuenta conectada; va en
el encabezado `Authorization`, no en la URL, y los registros ocultan tokens. Con la cuenta conectada, los pedidos
a la API van por el Worker y el token personal no se usa ni se envía. No hay token por defecto en el código.
Cuando OAuth esté validado, se puede retirar el campo del token personal en un cambio aparte.
