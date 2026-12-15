const { test } = require('node:test');
const assert = require('node:assert');
const { matchTrack, tracksFromRelease } = require('../discogs-match-extension/js/domain/release-tracks.js');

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
