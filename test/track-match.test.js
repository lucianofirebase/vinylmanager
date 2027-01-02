/**
 * Qué video es de cada tema (js/domain/track-match.js). Los casos copian las diferencias vistas en 101 vinilos reales de Discogs
 * (2027-01-01), con nombres inventados: temas marcados "sin video" que lo tenían, y temas que sonaban con el video de otro.
 */
const { test } = require('node:test');
const assert = require('node:assert');
require('../discogs-match-extension/js/domain/track-match.js');
const { fullTracklist, tracksFromRelease, tracksWithoutVideo } = require('../discogs-match-extension/js/domain/release-tracks.js');

const ytId = (uri) => (uri.match(/youtu\.be\/([\w-]{11})/) || [])[1] || '';
// disc('EP', 'Artista', ['A1 Tema', …], ['título de video', …]) → { A1: 'título del video que le tocó' o '' }
const release = (title, artist, tracks, videos) => ({
  title, artists: [{ name: artist }],
  tracklist: tracks.map(t => (typeof t === 'string' ? { position: t.slice(0, t.indexOf(' ')), title: t.slice(t.indexOf(' ') + 1), type_: 'track' } : t)),
  videos: videos.map((v, i) => ({ uri: 'https://youtu.be/' + String(i).padStart(11, 'v'), title: v }))
});
const disc = (...args) => {
  const data = release(...args), titles = new Map(data.videos.map(v => [ytId(v.uri), v.title]));
  return Object.fromEntries(fullTracklist(data, ytId).map(r => [r.position, titles.get(r.videoId) || '']));
};

test('ignora tildes, mayúsculas y signos, y gana el tema más largo', () => {
  assert.deepStrictEqual(disc('Varios', 'Ana', ['A1 Love', 'A2 Looking For Love', 'B1 Exprés'], ['DJ Eraldo - Looking for Love (Club Mix)', 'Montei – EXPRES']),
    { A1: '', A2: 'DJ Eraldo - Looking for Love (Club Mix)', B1: 'Montei – EXPRES' });
});

test('una aclaración entre paréntesis que el video no dice no lo deja sin video', () => {
  assert.deepStrictEqual(disc('Tarde / Sola', 'Nilda Coral', ['A1 Tarde (Original Mix)', 'B1 Sola (Original Mix)'], ['Tarde', 'Sola']), { A1: 'Tarde', B1: 'Sola' });
  assert.deepStrictEqual(disc('Proyecto 1', 'Pablo Cazal', ['B1 Amigo (Calma)'], ['Pablo Cazal - Amigo']), { B1: 'Pablo Cazal - Amigo' });
});

test('apóstrofos, "Rmx" y "Remix", "&" y "and", palabras juntas o separadas', () => {
  assert.deepStrictEqual(disc('Edad EP', 'Lenz', ["B2 Homie Don't Play"], ['Lenz- Homie Dont Play [Edad EP]']), { B2: 'Lenz- Homie Dont Play [Edad EP]' });
  assert.deepStrictEqual(disc('Grito', 'Aroma', ['A Grito', 'B Grito (Pedro Rmx)'], ['Aroma - Grito (Pedro Remix) sello 031']), { A: '', B: 'Aroma - Grito (Pedro Remix) sello 031' });
  assert.deepStrictEqual(disc('X', 'Y', ['A Salt & Water'], ['Y - Salt and Water']), { A: 'Y - Salt and Water' });
  assert.deepStrictEqual(disc('Parte 3', 'Funka', ['B1 Peep Show', 'D1 Supa Spees'], ['Supaspees', 'Funka - Peepshow']), { B1: 'Funka - Peepshow', D1: 'Supaspees' });
});

test('el video que dice el remix es del remix; el otro, del original', () => {
  const tracks = ["A1 (Don't) Take (Original)", "A2 (Don't) Take (Si Bego Remix)", 'B1 Otra'];
  assert.deepStrictEqual(disc("(Don't) Take", 'Vogel', tracks, ['Vogel - (Dont) Take (Si Bego Mix)', 'Vogel - (Dont) Take (Original Mix)']),
    { A1: 'Vogel - (Dont) Take (Original Mix)', A2: 'Vogel - (Dont) Take (Si Bego Mix)', B1: '' });
});

test('el nombre del EP en el título del video no tapa al tema', () => {
  assert.deepStrictEqual(disc('Propósito EP', 'Ruido', ['A Oh Oh', 'B Propósito'], ['Ruido - Propósito (Propósito EP)', 'Ruido - Oh Oh (Propósito EP)']),
    { A: 'Ruido - Oh Oh (Propósito EP)', B: 'Ruido - Propósito (Propósito EP)' });
  // Sonaba "Blej" al tocar "Velvet": el video solo nombra a "Velvet" como disco.
  assert.deepStrictEqual(disc('Velvet EP', 'Halo', ['A1 Blej', 'B1 Velvet'], ['Halo - Blej', 'SELLO [099, VELVET EP : HALO - blej - ]', 'SELLO [099, VELVET EP : HALO - velvet - ]']),
    { A1: 'Halo - Blej', B1: 'SELLO [099, VELVET EP : HALO - velvet - ]' });
  assert.deepStrictEqual(disc('Velvet EP', 'Halo', ['B1 Velvet'], ['Halo - Velvet EP (full)']), { B1: '' });
  // El disco "Deep Blue Sea" tiene un tema "Blue": el video del tema que da nombre al disco no es de "Blue".
  assert.deepStrictEqual(disc('Deep Blue Sea', 'Halo', ['A1 Deep Blue Sea', 'A2 Blue'], ['Halo - Deep Blue Sea']), { A1: 'Halo - Deep Blue Sea', A2: '' });
});

test('un tema que se llama como el artista no se queda con los videos de los demás', () => {
  assert.deepStrictEqual(disc('Uno', 'Halo (3)', ['A Halo', 'B Ser'], ['Halo - Ser', 'Halo - Halo']), { A: 'Halo - Halo', B: 'Halo - Ser' });
});

test('nombres muy cortos o con símbolos: solo si están solos en el título', () => {
  assert.deepStrictEqual(disc('23° / 18°', 'Dina', ['A1 23°', 'B1 18°'], ['Dina - 23°', 'Dina - 18°']), { A1: 'Dina - 23°', B1: 'Dina - 18°' });
  assert.deepStrictEqual(disc('O', 'Escoto', ['A1 O', 'B1 O (Aroma Rmx)'], ['Escoto – O (B1 Aroma RMX) (2001)', 'Escoto: O']), { A1: 'Escoto: O', B1: 'Escoto – O (B1 Aroma RMX) (2001)' });
  assert.deepStrictEqual(disc('Uno', 'Halo', ['A No', 'B Hielo'], ['Halo - No Hay Nada', 'Halo - Deshielo']), { A: '', B: '' });
});

test('nombres en japonés, ruso o con letras como œ, ø o ß', () => {
  assert.deepStrictEqual(disc('Uno', 'Halo', ['A Phœnix', 'B Straße', 'C Øst'], ['Phoenix', 'Halo - Strasse', 'Halo - Ost']), { A: 'Phoenix', B: 'Halo - Strasse', C: 'Halo - Ost' });
  assert.deepStrictEqual(disc('夜', '花子', ['A1 夜の海', 'A2 雨が降る'], ['花子「雨が降る」', '花子 - 夜の海 (1984)']), { A1: '花子 - 夜の海 (1984)', A2: '花子「雨が降る」' });
  assert.deepStrictEqual(disc('Ночь', 'Группа', ['A Тихий Йод', 'B Утро'], ['Группа - тихий йод', 'Группа - Утро']), { A: 'Группа - тихий йод', B: 'Группа - Утро' });
});

test('temas con el mismo nombre: cuál es lo dice la posición o el artista; si no, no se adivina', () => {
  const four = ['A1 Untitled', 'A2 Untitled', 'B1 Untitled', 'B2 Untitled'];
  assert.deepStrictEqual(disc('Serie', 'Beto', four, ['Beto - Untitled b1 - Serie', 'Beto - Rojo 1 (Serie)', 'Beto - Serie A2']),
    { A1: '', A2: 'Beto - Serie A2', B1: 'Beto - Untitled b1 - Serie', B2: '' });
  const various = [{ position: 'A', title: 'Sin título', artists: [{ name: 'Ana' }] }, { position: 'B', title: 'Sin título', artists: [{ name: 'Coro (2)' }] }];
  assert.deepStrictEqual(disc('Varios 1', 'Various', various, ['Coro - Sin Titulo']), { A: '', B: 'Coro - Sin Titulo' });
  assert.deepStrictEqual(disc('Solo', 'Beto', ['A Untitled'], ['Beto - Untitled']), { A: 'Beto - Untitled' });
  assert.deepStrictEqual(disc('Código', 'Beto', ['A Untitled', 'B1 Untitled'], ['Beto - Código (Untitled A) [031]', 'Beto - Código (Untitled B1)']), { A: 'Beto - Código (Untitled A) [031]', B1: 'Beto - Código (Untitled B1)' });
  // Un video sin versión no se reparte entre dos versiones del mismo tema.
  assert.deepStrictEqual(disc('Labios', 'Sei', ['A1 Labios (Vox)', 'A2 Labios (Instrumental)'], ['Sei - Labios (2002)']), { A1: '', A2: '' });
});

test('un remix, dub o instrumental no se da por encontrado si el video no lo dice', () => {
  assert.deepStrictEqual(disc('Labios', 'Sei', ['A1 Labios (Ana Remix)'], ['Sei - Labios']), { A1: '' });
});

// Los dos discos que mostró el usuario (2027-01-02), con nombres inventados.
test('una letra de diferencia o el final del nombre cortado: si solo puede ser un tema, es de ese', () => {
  assert.deepStrictEqual(disc('Volver', 'Teo Vidal', ["A1 Jugandon' 4 La Ciudad", 'A2 M1 Salto', 'B1 Te Escucho Decir Mi Nombre', 'B2 Voz Humana'],
    ["Teo Vidal - Jugandn' 4 La Ciudad [SELLO07]", 'Teo Vidal - M1 Salto [SELLO07]', 'Teo Vidal - Te Escucho Decir  [SELLO07]', 'Teo Vidal - Voz Humana [SELLO07]']),
    { A1: "Teo Vidal - Jugandn' 4 La Ciudad [SELLO07]", A2: 'Teo Vidal - M1 Salto [SELLO07]', B1: 'Teo Vidal - Te Escucho Decir  [SELLO07]', B2: 'Teo Vidal - Voz Humana [SELLO07]' });
});

test('una diferencia que cambia el nombre no es un error de tipeo', () => {
  assert.deepStrictEqual(disc('Serie', 'Halo', ['A Ciudad Parte 1', 'B Ciudad Parte 2'], ['Halo - Ciudad Parte 3']), { A: '', B: '' }, 'otro número');
  assert.deepStrictEqual(disc('Serie', 'Halo', ['A Lado Oscuro A', 'B Otra Cosa'], ['Halo - Lado Oscuro B']), { A: '', B: '' }, 'otra letra suelta');
  assert.deepStrictEqual(disc('Serie', 'Halo', ['A Te Escucho Decir Mi Nombre', 'B Te Escucho Decir Adiós'], ['Halo - Te Escucho Decir']), { A: '', B: '' }, 'puede ser de dos');
  assert.deepStrictEqual(disc('Serie', 'Halo', ['A Noche', 'B Sol'], ['Halo - Coche']), { A: '', B: '' }, 'nombre corto');
  assert.deepStrictEqual(disc('Serie', 'Marina', ['A Farina', 'B Sol'], ['Marina - Luna', 'Marina: Otra Cosa']), { A: '', B: '' }, 'el nombre del artista no cuenta');
  assert.deepStrictEqual(disc('Serie', 'Halo', ['A Volver A La Ciudad'], ['Halo - Volver A La Ciudat', 'Halo - Volver A La Ciudad']), { A: 'Halo - Volver A La Ciudad' }, 'gana el que está bien escrito');
});

test('varias versiones del mismo tema: la original de 12", la de radio y el dub, cada una con la suya', () => {
  const tracks = ['A1 Tantas Veces (Original 12" Version)', 'A2 Tantas Veces (Radio Edit)', 'A3 Tantas Veces (Sr Oxo Acappella Tool)', 'B1 Tantas Veces (Nino "D" Mella Tribal Mix)', 'B2 Tantas Veces (Dub Mix)'];
  const videos = ['Gado | Tantas Veces (Nilson Remix)', 'Hela & Enki vs Gado : Tantas Veces (H & Es Widespread Dub)', 'Gado - Tantas Veces (Vocal Club Mix)', 'Gado - Tantas Veces | House Vinyl 2003',
    'Gado - Tantas Veces (Radio edit)', 'Gado feat. Ana - Tantas Veces (Dub) | A2 (Vinyl Rip)', 'Gado feat. Ana - Tantas Veces (Original Mix) A1 (Vinyl Rip)'];
  assert.deepStrictEqual(disc('Tantas Veces', 'Gado', tracks, videos), { A1: videos[3], A2: videos[4], A3: '', B1: '', B2: videos[5] });
  assert.deepStrictEqual(disc('Tantas Veces', 'Gado', ['A Tantas Veces (Dub Mix)'], [videos[1], videos[2]]), { A: '' }, 'el dub de otro no es este');
  // Las dos son "la original": decide la que el video nombra.
  assert.deepStrictEqual(disc('Uno', 'Gado', ['A Tantas Veces (Original Mix)', 'B Tantas Veces (Album Version)'], ['Gado - Tantas Veces (Album Version)', 'Gado - Tantas Veces (Original Mix)']),
    { A: 'Gado - Tantas Veces (Original Mix)', B: 'Gado - Tantas Veces (Album Version)' });
});

test('el video que no se reconoce se sigue pudiendo escuchar, al final de la lista', () => {
  const data = release('Serie', 'Beto', ['A1 Untitled', 'A2 Untitled'], ['Beto - Untitled', 'Beto - A2 Untitled']);
  assert.deepStrictEqual(tracksFromRelease(data, ytId).map(x => x.title), ['A2 Untitled', 'Beto - Untitled']);
  assert.deepStrictEqual(tracksWithoutVideo(data, ytId), [{ title: 'A1 Untitled' }]);
});
