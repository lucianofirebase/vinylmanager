// Datos inventados, los mismos de las capturas de la tienda (tools/capture-store.js).
const DISCOS = [['Talk Talk', 'Spirit Of Eden'], ['Can', 'Tago Mago'], ['Alice Coltrane', 'Journey In Satchidananda'], ['Cocteau Twins', 'Heaven Or Las Vegas'],
  ['Pharoah Sanders', 'Karma'], ['Broadcast', 'The Noise Made By People'], ['Os Mutantes', 'Os Mutantes'], ['Stereolab', 'Dots And Loops'],
  ['Arthur Russell', 'World Of Echo'], ['Slowdive', 'Souvlaki'], ['Neu!', "Neu! '75"], ['Tortoise', 'TNT'], ['Sade', 'Diamond Life'],
  ['Laraaji', 'Day Of Radiance'], ['The Durutti Column', 'LC'], ['Gal Costa', 'Gal Costa']].map(([artista, titulo], i) => ({ id: i + 1, artista, titulo, fav: [0, 3, 8].includes(i) }));
const TIENDAS = [
  { n: 'Disquería del Faro', pais: 'Portugal', rep: 99.8, votos: '2.310', ids: [1, 2, 3, 4, 5, 6, 7, 8, 9], discos: 226.10, envio: 31.22 },
  { n: 'Surco Lento', pais: 'Alemania', rep: 100, votos: '5.420', ids: [4, 6, 8, 10, 11, 13, 14], discos: 189.14, envio: 27.22 },
  { n: 'Lado B Discos', pais: 'España', rep: 99.6, votos: '1.180', ids: [2, 5, 9, 12, 15], discos: 116.31, envio: 23.22 },
  { n: 'Púa Fina', pais: 'Francia', rep: 99.9, votos: '860', ids: [1, 7, 12, 16], discos: 77.18, envio: 21.22 },
  { n: 'Vinilos del Puerto', pais: 'Uruguay', rep: 100, votos: '210', ids: [3, 10, 13], discos: 59, envio: 7 }
].map(t => ({ ...t, total: t.discos + t.envio, porDisco: (t.discos + t.envio) / t.ids.length }));
const usd = (n, d = 0) => '$' + n.toLocaleString('es-UY', { minimumFractionDigits: d, maximumFractionDigits: d });
const disco = (id) => DISCOS[id - 1];
const PALETTE = [['#E02B20', '#F3E2C0'], ['#1F3A5F', '#E9C646'], ['#2F5D4B', '#F0ECE4'], ['#5B2A86', '#F59E4B'], ['#0B0B0C', '#E5E1D4'], ['#C65A3A', '#22364A'], ['#E8B04B', '#1A1A1A'], ['#3D7C8C', '#F5F0E8']];
// Tapa inventada: un color y una forma según el número de disco.
function coverSvg(i) {
  const [bg, fg] = PALETTE[i % PALETTE.length];
  const shape = ['<circle cx="50" cy="50" r="28"/>', '<path d="M0 100 100 0V100Z"/>', '<path d="M0 32h100v11H0zM0 56h100v11H0z"/>', '<path d="M18 18h64v40H18z"/>'][(i + Math.floor(i / 4)) % 4];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 100 100"><path fill="${bg}" d="M0 0h100v100H0z"/><g fill="${fg}">${shape}</g></svg>`;
}
const tapa = (id, cls = "") => `<img class="${cls}" src="data:image/svg+xml,${encodeURIComponent(coverSvg(id - 1))}" alt="${disco(id).artista}, ${disco(id).titulo}" title="${disco(id).artista}, ${disco(id).titulo}">`;
