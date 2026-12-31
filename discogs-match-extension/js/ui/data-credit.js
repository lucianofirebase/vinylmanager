/**
 * Vinyl Stock Manager • "Datos provistos por Discogs" (js/ui/data-credit.js)
 * Los términos de la API piden este aviso al lado de los datos, con link a la página de Discogs que los tiene y sin nofollow.
 * Va en cada tienda abierta (seller-card-renderer.js), el detalle de un disco (inspector-copy.js), Estadísticas
 * (stats-insights.js) y la lista de deseos (renderers.js). Estilos: .data-credit, en components.css.
 *
 * dataCreditHTML(url) → el aviso con el link.
 * discogsShopUrl(name) → los discos de tu lista que vende esa tienda. discogsWantlistUrl() → tu lista de deseos.
 */
function dataCreditHTML(url) {
  return `<a class="data-credit" href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">${t('h.datos_provistos_por_discogs')}</a>`;
}

function discogsShopUrl(name) {
  return `https://www.discogs.com/seller/${encodeURIComponent(name)}/mywants`;
}

// Sin saber el usuario, Discogs muestra la lista de quien esté conectado en ese navegador.
function discogsWantlistUrl() {
  const user = state.username || localStorage.getItem('discogs_username');
  return 'https://www.discogs.com/wantlist' + (user ? '?user=' + encodeURIComponent(user) : '');
}
