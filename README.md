# Vinyl Stock Manager

Herramientas para coleccionistas de vinilos que utilizan Discogs.

**Wishlist Matcher for Discogs** te ayuda a encontrar vendedores que tengan varios discos de tu Wantlist, comparar oportunidades de compra y aprovechar los envíos combinados para ahorrar dinero.

## Wishlist Matcher for Discogs

Extensión para **Google Chrome y Brave** que analiza los inventarios de vendedores de Discogs y encuentra coincidencias con tu lista de deseos.

### ¿Qué permite hacer?

- **Encontrar discos de tu Wantlist:** identifica vendedores que tienen disponibles varios de los discos que estás buscando.
- **Agrupar compras:** encuentra oportunidades para comprar varios discos al mismo vendedor y ahorrar en envíos.
- **Priorizar discos:** marca tus discos favoritos con una estrella para identificarlos y filtrarlos fácilmente.
- **Estimar gastos de envío:** calcula estimaciones según tu ubicación y la del vendedor.
- **Comparar precios:** muestra el subtotal, el envío estimado y el total de la compra.
- **Filtrar resultados:** ordena vendedores por cantidad de coincidencias, precio total y discos prioritarios.
- **Consultar disponibilidad:** identifica discos disponibles, ofertas sin envío y títulos sin disponibilidad mundial.

---

## Instalación

La extensión está en la Chrome Web Store (por ahora "no listada": se entra con el enlace):

**[Agregar Wishlist Matcher for Discogs a Chrome](https://chromewebstore.google.com/detail/discogs-wishlist-matcher/kakkfindfpnbdppeekefacbnbjbejlio)**

Funciona en Google Chrome, Brave o Edge en la computadora, y se actualiza sola.

## Instalación manual (alternativa)

Para probar cambios antes de que lleguen a la tienda. No necesitás saber programar ni tener una cuenta de GitHub.

### PASO 1 — Descargar la extensión

Hacé clic en el siguiente enlace para descargar el archivo (siempre es la última versión):

**[Descargar Wishlist Matcher for Discogs (.zip)](https://github.com/lucianofirebase/vinylmanager/archive/refs/heads/main.zip)**

Se descargará un archivo comprimido llamado `vinylmanager-main.zip`.

Guardalo en un lugar fácil de encontrar, como la carpeta **Descargas** de Windows.

### PASO 2 — Descomprimir el archivo

Antes de instalar la extensión, tenés que extraer los archivos del ZIP.

1. Abrí la carpeta **Descargas** de tu computadora.
2. Buscá el archivo `vinylmanager-main.zip`.
3. Hacé clic derecho sobre el archivo.
4. Seleccioná **Extraer todo...**.
5. En la ventana que aparece, hacé clic en **Extraer**.

Windows creará una carpeta llamada `vinylmanager-main`. Adentro está la carpeta de la extensión,
`discogs-match-extension`: esa es la que vas a instalar.

**Importante:** No borres ni muevas esta carpeta después de instalar la extensión. El navegador necesita acceder a ella para que la extensión funcione.

### PASO 3 — Abrir las extensiones del navegador

Según el navegador que utilices, copiá y pegá una de estas direcciones en la barra superior:

- **Google Chrome:** `chrome://extensions`
- **Brave:** `brave://extensions`

Presioná Enter.

Se abrirá una pantalla donde podés administrar las extensiones instaladas en tu navegador.

### PASO 4 — Activar el modo desarrollador

En la pantalla de extensiones:

1. Buscá el interruptor que dice **Modo de desarrollador** o **Developer mode**.
2. Se encuentra generalmente en la esquina superior derecha.
3. Activá el interruptor.

Al hacerlo, aparecerán nuevos botones en la pantalla.

No te preocupes: esto es necesario para instalar extensiones que no provienen de la tienda oficial.

### PASO 5 — Instalar Wishlist Matcher for Discogs

1. Hacé clic en el botón **Cargar descomprimida** o **Load unpacked**.
2. Se abrirá una ventana para buscar carpetas en tu computadora.
3. Entrá a la carpeta `vinylmanager-main` que extrajiste y buscá adentro la carpeta `discogs-match-extension`.
4. Seleccioná esa carpeta y hacé clic en **Seleccionar carpeta**.

¡Listo! La extensión quedará instalada en tu navegador.

### PASO 6 — Acceder a la extensión

Para tenerla siempre a mano:

1. Buscá el ícono de extensiones (pieza de rompecabezas) en la barra superior del navegador.
2. Buscá **Wishlist Matcher for Discogs**.
3. Hacé clic en el ícono de pin para fijarla a la barra de herramientas.

Ahora vas a poder acceder a ella fácilmente.

### Actualizar a una versión nueva

1. Descargá de nuevo el archivo del PASO 1 y descomprimilo.
2. Reemplazá el contenido de tu carpeta `discogs-match-extension` por el de la carpeta nueva.
3. En `chrome://extensions` (o `brave://extensions`), tocá el botón de recargar de **Wishlist Matcher for Discogs**.

No la quites ni la vuelvas a instalar: así conservás tu cuenta conectada, tus ajustes y tus análisis guardados.

---

## Cómo utilizar la extensión

### 1. Iniciar sesión en Discogs

Abrí [Discogs](https://www.discogs.com/) en una pestaña del navegador e iniciá sesión con tu cuenta habitual.

La extensión necesita que tengas una sesión activa para acceder a tu información.

### 2. Abrir el Dashboard

Hacé clic en el ícono de **Wishlist Matcher for Discogs** y seleccioná **Abrir Dashboard**.

### 3. Conectar tu cuenta

Tocá **Conectar con Discogs**. Se abre la página oficial de Discogs: revisá el permiso y tocá **Autorizar**.
Volvés a la extensión con tu cuenta conectada. No hace falta generar ningún token.

### 4. Elegir el país de destino

Seleccioná el país al que querés recibir tus discos.

Esto permite calcular estimaciones de envío según tu ubicación y la del vendedor.

### 5. Sincronizar tu Wantlist

La extensión consultará tu lista de deseos de Discogs y cargará los discos que estás buscando.

### 6. Marcar tus discos prioritarios

Podés marcar con una estrella dorada (★) los discos que más te interesa conseguir.

Después podrás filtrar los resultados para encontrar vendedores que tengan esos discos disponibles.

### 7. Analizar vendedores

Presioná **Iniciar Análisis de Vendedores**.

La extensión comenzará a analizar las ofertas disponibles en Discogs y buscará vendedores que tengan varios discos de tu Wantlist.

### 8. Explorar los resultados

Una vez terminado el análisis, vas a poder:

- Ver qué vendedores tienen más discos de tu Wantlist.
- Comparar los precios y los envíos estimados.
- Ordenar los resultados por cantidad de coincidencias.
- Buscar las opciones con menor costo total estimado.
- Filtrar vendedores que tengan tus discos prioritarios.

**El objetivo es simple:** encontrar más discos de tu lista de deseos, comprar de forma más inteligente y gastar menos en envíos.

---

*Desarrollado para la comunidad de coleccionistas de vinilos.*
