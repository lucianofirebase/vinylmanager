# Backend de OAuth para "Conectar con Discogs"

Cloudflare Worker (plan gratuito) que permite conectar la cuenta de Discogs con un botón, sin tokens
manuales. Existe porque OAuth 1.0a firma cada pedido con el **Consumer Secret**, que no puede estar en la
extensión ni en la web: el Worker lo guarda y firma los pedidos de lectura de cada usuario conectado.

```
App ──"Conectar con Discogs"──▶ Worker /oauth/start ──▶ discogs.com/oauth/authorize (el usuario autoriza)
App ◀── #vsm_oauth=ok&code=… ── Worker /oauth/callback ◀──────────────┘
App ── POST /oauth/session {code} ──▶ Worker → sesión opaca
App ── GET /api/users/…/wants (Bearer sesión) ──▶ Worker firma con OAuth ──▶ api.discogs.com
```

- Código: `src/worker.js` (rutas y seguridad) y `src/oauth1.js` (firma HMAC-SHA1, RFC 5849). Sin dependencias.
- Tests: `test/oauth-worker.test.js` (en la raíz del repo, `npm test`), con un Discogs simulado que verifica cada firma.
- Cliente: `discogs-match-extension/js/infrastructure/discogs-oauth.js` (sesión y pedidos) y
  `discogs-match-extension/js/ui/discogs-connect.js` (botón, estado y errores).
- Mientras `BACKEND_URL` esté vacío en `discogs-oauth.js`, la app no ofrece la conexión y todo sigue como antes.

## Seguridad

- Consumer Key/Secret y la clave de cifrado son **secretos del Worker** (`wrangler secret put`), nunca van al repo.
- Los tokens de cada usuario se guardan **cifrados (AES-GCM)** en KV, bajo el SHA-256 de su sesión.
- Solo se vuelve a URLs permitidas (`ALLOWED_RETURN_URLS`) y solo esos orígenes pueden llamar al Worker (`ALLOWED_ORIGINS`).
- Request token y código de canje son de un solo uso y vencen (15 min / 2 min); el código viaja en el
  fragmento (`#`), que no se envía a ningún servidor, y la app lo borra de la barra al leerlo.
- El proxy hace **solo GET** a `api.discogs.com` (la app solo lee): con una sesión robada no se puede modificar la cuenta.
- Si el usuario revoca el acceso en Discogs, el Worker borra la sesión y la app pide reconectar.
- No se loguean tokens ni secretos (ni en el Worker ni en la app).

## Puesta en marcha (una sola vez)

Requiere Node (ya está) y una cuenta gratuita de Cloudflare. Los comandos se corren dentro de `oauth-worker/`.

1. **Registrar la app en Discogs**: https://www.discogs.com/settings/developers → *Create an Application*.
   - Nombre: `Vinyl Stock Manager` (o el que prefieras; Discogs lo muestra al autorizar).
   - Callback URL: `https://vsm-discogs-oauth.<tu-subdominio>.workers.dev/oauth/callback`
     (el subdominio lo ves después del paso 5; se puede editar más tarde).
   - Anotar **Consumer Key** y **Consumer Secret**.
2. **Entrar a Cloudflare**: `npx wrangler login`
3. **Crear el KV**: `npx wrangler kv namespace create OAUTH_KV` y pegar el `id` en `wrangler.toml`.
4. **ID de la extensión** (en `chrome://extensions`): reemplazar `REEMPLAZAR_ID_EXTENSION` en `wrangler.toml`
   (aparece dos veces). Ojo: una extensión cargada "sin empaquetar" cambia de ID si cambia la carpeta.
5. **Secretos**:
   - `npx wrangler secret put DISCOGS_CONSUMER_KEY`
   - `npx wrangler secret put DISCOGS_CONSUMER_SECRET`
   - `npx wrangler secret put TOKEN_ENC_KEY` con el valor de
     `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
6. **Publicar**: `npx wrangler deploy` → muestra la URL `https://vsm-discogs-oauth.<subdominio>.workers.dev`.
7. **Activar en la app**: poner esa URL (sin barra final) en `BACKEND_URL` de
   `discogs-match-extension/js/infrastructure/discogs-oauth.js`, recargar la extensión y probar
   *Ajustes → Conectar con Discogs* (y en el asistente de inicio).

## Compatibilidad

El token personal (Ajustes → Token de Acceso Personal) sigue funcionando cuando no hay cuenta conectada.
Con la cuenta conectada, los pedidos a la API van por el Worker y el token personal no se usa ni se envía.
Cuando OAuth esté validado, se puede retirar el token personal en un cambio aparte.
