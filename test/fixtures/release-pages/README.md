# Fixtures de páginas de release de Discogs

Estos HTML son **sintéticos**: imitan la estructura del marketplace de Discogs
(`.shortcut_navigable`, `.seller_info`, `.price[data-pricevalue]`, `.item_shipping`, JSON-LD)
que usa `DiscogsParser.parseReleaseHTML`. No contienen datos de usuarios reales.

Para agregar una página real: abrí `https://www.discogs.com/sell/release/<id>` en el navegador,
"Guardar como → Solo HTML", copiala acá y agregá un caso en
`test/characterization/parsers.characterization.test.js`. Después `npm run snapshots:update`
y revisá el diff del snapshot antes de commitear.
