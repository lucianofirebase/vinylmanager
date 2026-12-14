---
paths:
  - "discogs-match-extension/js/ui/**"
  - "discogs-match-extension/*.html"
---
# UI
- Usar `escapeHTML`, `formatPrice`, `getCountryFlag`, `upgradeDiscogsImageUrl` existentes (`state.js` / `CurrencyService`);
  no crear copias locales (ya hay 4 `escapeHTML`, ver auditoría M3).
- Todo texto que venga de Discogs (vendedor, título, país) se escapa, también dentro de atributos `id`/`data-*`.
- Script nuevo en `dashboard.html`: respetar el orden de capas (core → domain → infrastructure → services → ui → legacy → facade → app).
- `dashboard.css` es generado (Tailwind): cambiar `tailwind-input.css` / clases, no el CSS compilado.
