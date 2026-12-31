/**
 * Datos inventados para las imágenes de la tienda (tools/capture-store.js): discos, tapas dibujadas, tiendas y precios.
 * Nada es real: ni los artistas, ni las tiendas, ni la cuenta. Las tapas salen de coverSvg, sin red.
 */
const RECORDS = [
  ['Marea Alta', 'Invierno Largo', 1988], ['Kristalluhr', 'Nachtbus', 1974], ['The Pale Orchard', 'Salt And Paper', 1993],
  ['Octavio Ruma', 'Siete Lunas', 1969], ['Velvet Antenna', 'Second Signal', 1997], ['Os Girassóis', 'Sol De Concreto', 1970],
  ['Sora Minakawa', 'Glass Umbrella', 1983], ['Halvorsen Trio', 'Fjellvind', 1976], ['Cine Continuo', 'Luces De Ruta', 1990],
  ['Lantern District', 'Upper Rooms', 1985], ['Bahía Norte', 'Domingo Largo', 1968], ['Tidewater Unit', 'Low Harbour', 1981],
  ['Nube Baja', 'Once Canciones', 1987], ['Grand Motel', 'Checkout Time', 1978], ['Paper Satellites', 'Orbit Songs', 1999],
  ['Orquesta Andén', 'Último Tren', 1964], ['Winterhaus', 'Elf Zimmer', 1980], ['Cassius Wrenfield', 'The Long Way Round', 1973],
  ['Telar', 'Hilos', 1991], ['Rua Sete', 'Samba Do Elevador', 1972], ['Polar Radio Club', 'Static And Snow', 1995],
  ['Los Mapas Rotos', 'Norte Provisorio', 1984], ['Blue Cabinet', 'Drawer Music', 1986], ['Elka Y Los Relojes', 'Medianoche En Punto', 1966],
  ['Moth Cartography', 'Evening Maps', 2001], ['Ostkai', 'Zweite Schicht', 1979], ['Harbor Street Choir', 'Morning Shift', 1971],
  ['Trópico Mínimo', 'Playa Sin Nombre', 1992], ['The Quiet Engineers', 'Blueprints', 1982], ['Banda Do Farol', 'Sal E Neblina', 1975],
  ['Ada Lindqvist Group', 'Northern Rooms', 1977], ['Cuarto Creciente', 'Media Luz', 1989], ['Sunday Transmitter', 'Tape Garden', 1998],
  ['Vidrio Molido', 'Barrio Industrial', 1986], ['Copper Lanes', 'Night Delivery', 1970], ['Der Kleine Hafen', 'Lieder Vom Kai', 1967],
  ['Radio Pampa', 'Onda Corta', 1994], ['Umbra Quartet', 'Four Corners', 1965], ['Planta Alta', 'Casa De Citas', 1996], ['Slow Meridian', 'Longitudes', 2003]
];
const FAVORITES = [1, 4, 7, 12, 19, 27]; // números de disco (desde 1)
const NOT_SHIPPED = [15, 28, 37], NO_COPIES = [24, 38]; // con copias que no envían a tu país; sin ninguna copia
const PRICES = [18, 24, 12, 32, 21, 27, 9, 38, 16, 64, 23, 29]; // lo que cuesta cada disco, antes del nivel de precios de la tienda
const PAID = { 2: 17.5, 5: 36 }; // discos con las ventas ya consultadas: la mediana de lo que se pagó, en dólares

// Tienda, país, moneda, reputación, calificaciones, nivel de precios y sus discos (en negativo, en VG: el filtro los deja afuera).
const SHOPS = [
  ['Surco Lento', 'Germany', 'EUR', 99.8, 2310, 1, [1, 2, 4, 5, 6, 7, 9, 11, 12, 16, 19, 20, 27, 30]],
  ['Púa Fina', 'France', 'EUR', 100, 5420, 1.08, [2, 3, 7, 8, 10, 13, 17, 26, 29, 31, 36, -4]],
  ['Aguja Norte', 'Portugal', 'EUR', 99.6, 1180, 0.94, [4, 5, 9, 12, 14, 21, 25, 33, 40]],
  ['Mesa Catorce', 'Spain', 'EUR', 99.9, 860, 1.05, [1, 6, 18, 19, 22, 32, 39, -11]],
  ['Disquería del Faro', 'Spain', 'EUR', 99.4, 640, 0.86, [3, 11, 13, 22, 23, 34]],
  ['Cajón de Lluvia', 'Germany', 'EUR', 100, 3275, 1.1, [8, 14, 18, 27, 35, -2, -30]],
  ['Sótano Azul', 'Portugal', 'EUR', 99.7, 1945, 0.97, [7, 17, 31, 26]],
  ['Tercera Bandeja', 'Uruguay', 'USD', 100, 210, 1.15, [10, 16, 34, -23]]
];

// Los colores de las tapas: fondo, forma y acento.
const PALETTE = [['#E02B20', '#F3E2C0', '#22364A'], ['#1F3A5F', '#E9C646', '#F0ECE4'], ['#2F5D4B', '#F0ECE4', '#E8B04B'], ['#5B2A86', '#F59E4B', '#F3E2C0'],
  ['#0B0B0C', '#E5E1D4', '#E02B20'], ['#C65A3A', '#22364A', '#F3E2C0'], ['#E8B04B', '#1A1A1A', '#C65A3A'], ['#3D7C8C', '#F5F0E8', '#1F3A5F'], ['#F0ECE4', '#1F3A5F', '#E02B20']];
const range = (n) => [...Array(n).keys()];
// Cada composición recibe el color de la forma (f) y el acento (a), en un cuadrado de 100.
const SHAPES = [
  (f, a) => `<circle cx="50" cy="50" r="29" fill="${f}"/><circle cx="50" cy="50" r="9" fill="${a}"/>`,
  (f, a) => `<path d="M0 100 100 0V100Z" fill="${f}"/><circle cx="29" cy="29" r="11" fill="${a}"/>`,
  (f, a) => range(5).map(i => `<path d="M0 ${20 + i * 13}h100v${7 - i}H0z" fill="${i === 2 ? a : f}"/>`).join(''),
  (f, a) => `<path d="M16 62a34 34 0 0 1 68 0z" fill="${f}"/><path d="M16 67h68v4H16zM16 76h68v3H16zM16 84h68v2H16z" fill="${a}"/>`,
  (f, a) => [40, 31, 22, 13].map((r, i) => `<circle cx="50" cy="50" r="${r}" fill="none" stroke="${i === 3 ? a : f}" stroke-width="4"/>`).join(''),
  (f, a) => `<path d="M0 0h50a50 50 0 0 1-50 50zM100 50v50H50a50 50 0 0 1 50-50z" fill="${f}"/><path d="M50 50V0a50 50 0 0 1 50 50zM50 50v50A50 50 0 0 1 0 50z" fill="${a}"/>`,
  (f, a) => range(7).map(i => `<path d="M${14 + i * 11} ${80 - [22, 40, 58, 34, 50, 28, 16][i]}h6V80h-6z" fill="${i === 4 ? a : f}"/>`).join(''),
  (f, a) => range(25).map(i => `<circle cx="${18 + (i % 5) * 16}" cy="${18 + Math.floor(i / 5) * 16}" r="${i === 13 ? 7 : 2 + (i * 3) % 4}" fill="${i === 13 ? a : f}"/>`).join(''),
  (f, a) => range(4).map(i => `<path d="M0 ${40 + i * 14}q12.500-14 25 0t25 0 25 0 25 0" fill="none" stroke="${i === 1 ? a : f}" stroke-width="5"/>`).join(''),
  (f, a) => `<path d="M22 86V48a28 28 0 0 1 56 0v38z" fill="${f}"/><path d="M36 86V50a14 14 0 0 1 28 0v36z" fill="${a}"/>`,
  (f, a) => `<path d="M20 20h38v60H20z" fill="${f}"/><path d="M64 20h16v27H64z" fill="${a}"/><path d="M64 53h16v27H64z" fill="${f}"/>`
];
function coverSvg(n) {
  const [bg, form, accent] = PALETTE[(n * 4) % PALETTE.length];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 100 100"><path fill="${bg}" d="M0 0h100v100H0z"/>${SHAPES[(n * 7) % SHAPES.length](form, accent)}</svg>`;
}

const DEMO = { records: RECORDS, favorites: FAVORITES, notShipped: NOT_SHIPPED, noCopies: NO_COPIES, prices: PRICES, paid: PAID, shops: SHOPS };

/**
 * Corre dentro de la app: la deja como después de conectar la cuenta y terminar un análisis. budget: el presupuesto escrito;
 * justScanned: con el resumen de lo que se acaba de leer; paid: con las ventas de algunos discos ya consultadas.
 */
function seedDemo({ demo, theme, budget, justScanned, paid }) {
  document.documentElement.dataset.theme = theme;
  // Sin red: lo que la app iría a buscar ya está cargado, así ninguna tarjeta queda consultando.
  for (const f of ['verifyDisplayedSellersAsp', 'syncCartOnce', 'saveCompletedScanResults']) window[f] = () => {};
  window.loadSellerShippingPolicies = async () => {};
  DiscogsOAuth.isConnected = () => true; DiscogsOAuth.getUsername = () => 'coleccionista_del_sur';
  setLoggedInUser('coleccionista_del_sur');
  document.getElementById('buyer-country').value = state.buyerCountry = 'Uruguay';
  state.displayCurrency = 'USD'; appStore.setState({ displayCurrency: 'USD' });
  if (budget) localStorage.setItem(BUDGET_STORAGE_KEY, JSON.stringify(budget));

  state.wants = demo.records.map(([artist, title, year], i) => ({
    id: i + 1, artist, title, year, image: `https://i.discogs.com/tapa-${i + 1}.svg`, isPriority: demo.favorites.includes(i + 1), formats: 'LP, Album',
    dateAdded: new Date(Date.UTC(2026, 10, 30 - i)).toISOString(), totalWorldListings: demo.noCopies.includes(i + 1) ? 0 : 4 + (i * 5) % 19,
    unshippableCount: demo.notShipped.includes(i + 1) ? 3 : 0
  }));
  const grades = ['Near Mint (NM or M-)', 'Very Good Plus (VG+)', 'Mint (M)', 'Near Mint (NM or M-)', 'Very Good Plus (VG+)'];
  state.allListings = demo.shops.flatMap(([sellerName, shipsFrom, currency, rating, ratingCount, level, ids], s) => ids.map((n, k) => {
    const id = Math.abs(n);
    return { releaseId: id, listingId: String(1000 * (s + 1) + id), sellerName, sellerId: s + 1, shipsFrom, currency, rating, ratingCount, thresholds: {},
      priceVal: Math.round(demo.prices[id % demo.prices.length] * level * (n < 0 ? 0.6 : 1) * 2) / 2, shippingVal: null,
      mediaCondition: n < 0 ? 'Very Good (VG)' : grades[(id + k) % 5], sleeveCondition: grades[(id + k * 2 + 1) % 5] };
  }));
  demo.shops.forEach(([name]) => shopTone(name)); // el mismo color para cada tienda en todas las imágenes
  if (paid) Object.entries(demo.paid).forEach(([id, median]) => localStorage.setItem(DiscogsSalesHistory.CACHE_PREFIX + id, JSON.stringify({ savedAt: Date.now(),
    history: { currency: 'USD', lastSold: '2026-12-09', average: median, median, high: median * 1.4, low: median * 0.6, sales: [{ date: '2026-12-09', media: 'Near Mint (NM or M-)', sleeve: 'Near Mint (NM or M-)', price: median }] } })));
  if (justScanned) state.readingReport = Object.assign(ReadingReport.newReport(), { records: state.wants.length, rows: state.allListings.length, offers: state.allListings.length });
  groupListingsBySeller();
  state.groupedSellers.forEach(x => { x.aspChecked = true; x.shippingPolicy = { status: 'success', country: 'Uruguay', currency: x.currency, shipsToCountry: true, freeShipping: false, methods: [] }; });
}

module.exports = { DEMO, coverSvg, seedDemo };
