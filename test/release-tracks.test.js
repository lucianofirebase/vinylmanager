const { test } = require('node:test');
const assert = require('node:assert');
const { matchTrack, tracksFromRelease, tracksWithoutVideo, fullTracklist, searchLinks } = require('../discogs-match-extension/js/domain/release-tracks.js');

const ytId = (uri) => (uri.match(/(?:v=|youtu\.be\/)([\w-]{11})/) || [])[1] || '';

test('matchTrack: ignora tildes y signos, y gana el tema más largo', () => {
  const tl = [{ position: 'A1', title: 'Love' }, { position: 'A2', title: 'Looking For Love' }];
  assert.deepStrictEqual(matchTrack('DJ Eraldo Palmero - Looking for Love (Club Mix)', tl), { position: 'A2', title: 'Looking For Love' });
  assert.deepStrictEqual(matchTrack('Montei – EXPRÉS', [{ position: 'A1', title: 'Exprés' }]), { position: 'A1', title: 'Exprés' });
  assert.strictEqual(matchTrack('Algo', [{ position: 'B1', title: 'No' }]), null);
});

test('tracksFromRelease: saca los no embebibles y los que no son de YouTube', () => {
  const data = {
    tracklist: [{ position: 'B2', title: 'Racket' }],
    videos: [
      { uri: 'https://www.youtube.com/watch?v=AAAAAAAAAAA', title: 'Zybelka - Racket', embed: true },
      { uri: 'https://www.youtube.com/watch?v=BBBBBBBBBBB', title: 'Bloqueado', embed: false },
      { uri: 'https://vimeo.com/123', title: 'Otro sitio' }
    ]
  };
  assert.deepStrictEqual(tracksFromRelease(data, ytId), [{ id: 'AAAAAAAAAAA', title: 'B2 Racket' }]);
  assert.deepStrictEqual(tracksFromRelease(null, ytId), []);
});

test('tracksFromRelease: un video por tema, en el orden del disco, sin repetidos', () => {
  const data = {
    tracklist: [{ position: 'A1', title: 'Exprés' }, { position: 'A2', title: 'Dónde Estay' }, { position: 'B1', title: 'Zephyr' }],
    videos: [
      { uri: 'https://youtu.be/ZZZZZZZZZZ1', title: 'Montei - Zephyr' },
      { uri: 'https://youtu.be/EEEEEEEEEE1', title: 'Montei - Exprés (Original Mix)' },
      { uri: 'https://youtu.be/EEEEEEEEEE2', title: 'Montei - Expres [live]' },       // otro video del mismo tema
      { uri: 'https://youtu.be/ZZZZZZZZZZ1', title: 'Montei - Zephyr (repetido)' },  // mismo video
      { uri: 'https://youtu.be/FFFFFFFFFF1', title: 'Montei - Full EP' },
      { uri: 'https://youtu.be/FFFFFFFFFF2', title: 'Montei – Full EP' }               // mismo título, otra subida
    ]
  };
  assert.deepStrictEqual(tracksFromRelease(data, ytId), [
    { id: 'EEEEEEEEEE1', title: 'A1 Exprés' },
    { id: 'ZZZZZZZZZZ1', title: 'B1 Zephyr' },
    { id: 'FFFFFFFFFF1', title: 'Montei - Full EP' }
  ]);
});

test('tracksWithoutVideo: temas del tracklist sin video, sin encabezados', () => {
  const data = {
    tracklist: [{ position: '', title: 'Lado A', type_: 'heading' }, { position: 'A1', title: 'Exprés', type_: 'track' },
      { position: 'A2', title: 'Dónde Estay', type_: 'track' }, { position: 'B1', title: 'Zephyr' }],
    videos: [{ uri: 'https://youtu.be/AAAAAAAAAAA', title: 'Montei - Expres' }, { uri: 'https://youtu.be/BBBBBBBBBBB', title: 'Zephyr', embed: false }]
  };
  assert.deepStrictEqual(tracksWithoutVideo(data, ytId), [{ title: 'A2 Dónde Estay' }, { title: 'B1 Zephyr' }]);
  assert.deepStrictEqual(tracksWithoutVideo(null, ytId), []);
});

test('searchLinks: buscar en YouTube y abrir en Discogs', () => {
  assert.deepStrictEqual(searchLinks({ releaseId: 123, artist: 'Montei', title: 'Enough & Co' }), {
    youtube: 'https://www.youtube.com/results?search_query=Montei%20Enough%20%26%20Co',
    discogs: 'https://www.discogs.com/release/123'
  });
  assert.strictEqual(searchLinks({ title: 'Solo' }).discogs, '');
});

test('fullTracklist: todo el disco, con encabezados, partes y el video de cada tema si lo hay', () => {
  const ytId = (u) => (u.match(/v=([\w-]{11})/) || [])[1] || '';
  const data = {
    tracklist: [
      { type_: 'heading', title: 'Side A' },
      { type_: 'track', position: 'A1', title: 'Exprés', duration: '4:10' },
      { type_: 'track', position: 'A2', title: 'Sin video', duration: '' },
      { type_: 'index', position: 'B', title: 'La suite', sub_tracks: [{ position: 'B1', title: 'Parte uno', duration: '2:00' }] }
    ],
    videos: [{ uri: 'https://www.youtube.com/watch?v=AAAAAAAAAAA', title: 'Banda - Exprés (Original Mix)' }]
  };
  assert.deepStrictEqual(fullTracklist(data, ytId), [
    { heading: 'Side A' },
    { position: 'A1', title: 'Exprés', duration: '4:10', videoId: 'AAAAAAAAAAA' },
    { position: 'A2', title: 'Sin video', duration: '', videoId: '' },
    { position: 'B', title: 'La suite', duration: '', videoId: '' },
    { position: 'B1', title: 'Parte uno', duration: '2:00', videoId: '', sub: true }
  ]);
  assert.deepStrictEqual(fullTracklist(null, ytId), []);
});
