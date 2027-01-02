'use strict';
const test = require('node:test');
const assert = require('node:assert');
const ApplePreviews = require('../discogs-match-extension/js/infrastructure/apple-previews.js');
require('../discogs-match-extension/js/domain/track-match.js');
const { tracksFromRelease, tracksWithoutVideo, fullTracklist } = require('../discogs-match-extension/js/domain/release-tracks.js');

const ALBUMS = [
  { collectionId: 9, artistName: 'Dvh', collectionName: 'MasterMind (feat. Sam Wolf) - Single' },
  { collectionId: 1, artistName: 'S.A.M.', collectionName: 'Mastermind - EP' }
];
const TL = [
  { type_: 'heading', title: 'Side A' },
  { type_: 'track', position: 'A1', title: 'Right To Disobey' },
  { type_: 'track', position: 'A2', title: 'Cute Little Trance Track (Original Mix)' },
  { type_: 'track', position: 'B1', title: 'Mastermind' }
];
const SONGS = [
  { wrapperType: 'track', trackNumber: 3, trackName: 'Mastermind', previewUrl: 'u3' },
  { wrapperType: 'track', trackNumber: 1, trackName: 'Right to Disobey', previewUrl: 'u1' },
  { wrapperType: 'track', trackNumber: 2, trackName: 'Cute Little Trance Track', previewUrl: 'u2' }
];

test('pickAlbum: mismo artista y mismo disco (sin "- EP"); no otro disco parecido', () => {
  assert.strictEqual(ApplePreviews.pickAlbum(ALBUMS, { artist: 'S.A.M.', title: 'Mastermind' }).collectionId, 1);
  assert.strictEqual(ApplePreviews.pickAlbum(ALBUMS, { artist: 'Otro', title: 'Mastermind' }), null);
  assert.strictEqual(ApplePreviews.pickAlbum(ALBUMS, { artist: 'S.A.M. (2)', title: 'Mastermind' }).collectionId, 1);
  assert.strictEqual(ApplePreviews.pickAlbum(ALBUMS, { artist: '', title: 'Mastermind' }), null, 'sin artista no se adivina');
});

test('matchTracks: por nombre, alineado con el tracklist (los encabezados quedan vacíos)', () => {
  assert.deepStrictEqual(ApplePreviews.matchTracks(TL, SONGS), ['', 'u1', 'u2', 'u3']);
  const renamed = [{ title: 'Uno' }, { title: 'Dos' }];
  assert.deepStrictEqual(ApplePreviews.matchTracks(renamed, [{ trackNumber: 2, trackName: 'X', previewUrl: 'b' }, { trackNumber: 1, trackName: 'Y', previewUrl: 'a' }]), ['', ''], 'nunca por número de orden: el vinilo puede tener otros temas');
});

test('find: busca, guarda el resultado por disco y no repite la búsqueda', async () => {
  const data = {}; const st = { getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
  const urls = [];
  const fetchJson = async (url) => { urls.push(url); return url.includes('/search') ? { results: ALBUMS } : { results: [{ wrapperType: 'collection' }, ...SONGS] }; };
  const args = { releaseId: '5', artist: 'S.A.M.', title: 'Mastermind', tracklist: TL };
  assert.deepStrictEqual(await ApplePreviews.find(args, { storage: st, fetchJson }), ['', 'u1', 'u2', 'u3']);
  assert.ok(urls[0].includes('country=US') && urls[1].includes('id=1'));
  assert.deepStrictEqual(await ApplePreviews.find(args, { storage: st, fetchJson }), ['', 'u1', 'u2', 'u3']);
  assert.strictEqual(urls.length, 2, 'de la caché');
  assert.deepStrictEqual(await ApplePreviews.find({ ...args, releaseId: '6' }, { storage: st, fetchJson: async () => { throw new Error('red'); } }), ['', '', '', '']);
  assert.strictEqual(data.vsm_apple2_6, undefined, 'un error no se guarda');
});

test('ReleaseTracks con adelantos: el tema sin video suena con Apple en su lugar del disco', () => {
  const ytId = (u) => (u.match(/v=([\w-]{11})/) || [])[1] || '';
  const data = { tracklist: TL, videos: [{ uri: 'https://www.youtube.com/watch?v=AAAAAAAAAAA', title: 'S.A.M. - Mastermind' }] };
  const apple = ['', 'u1', '', 'u3'];
  assert.deepStrictEqual(tracksFromRelease(data, ytId, apple), [
    { audio: 'u1', title: 'A1 Right To Disobey', source: 'apple' },
    { id: 'AAAAAAAAAAA', title: 'B1 Mastermind' }
  ]);
  assert.deepStrictEqual(tracksWithoutVideo(data, ytId, apple), [{ title: 'A2 Cute Little Trance Track (Original Mix)' }]);
  assert.strictEqual(fullTracklist(data, ytId, apple)[1].apple, 'u1');
  assert.strictEqual(fullTracklist(data, ytId, apple)[3].apple, undefined, 'con video no hace falta');
});

test('find: un compilado ("Various") con el mismo título no vale si no coinciden los temas', async () => {
  const fetchJson = async (url) => url.includes('/search')
    ? { results: [{ collectionId: 3, artistName: 'Various Artists', collectionName: 'Greatest Hits' }] }
    : { results: [{ wrapperType: 'track', trackName: 'Otro tema', previewUrl: 'x' }, { wrapperType: 'track', trackName: 'Tema A', previewUrl: 'a' }] };
  const tl = [{ title: 'Tema A' }, { title: 'Tema B' }, { title: 'Tema C' }];
  assert.deepStrictEqual(await ApplePreviews.find({ artist: 'Various', title: 'Greatest Hits', tracklist: tl }, { fetchJson }), ['', '', ''], '1 de 3: no es este disco');
});
