/**
 * Vinyl Stock Manager • Clean Layered Architecture System
 * 
 * Layer 1: Core & Reactive State
 *  - js/core/events.js           • Centralized event contract catalog (AppEvents)
 *  - js/core/store.js            • Reactive PubSub store (AppStore)
 *  - js/elements.js              • Cached DOM element registry
 *  - js/state.js                 • Global state and defaults
 * 
 * Layer 2: Infrastructure & Data Access
 *  - js/infrastructure/cache-repository.js • LocalStorage / SessionStorage with TTL
 *  - js/network.js               • Background proxy tab bridge
 * 
 * Layer 3: Pure Domain & Business Logic (0 DOM)
 *  - js/domain/currency-service.js  • Exchange rates, conversions, formatPrice
 *  - js/domain/filter-engine.js     • Filter predicates, Goldmine rank, sorting
 *  - js/domain/shipping-engine.js   • ASP banner parser, shipping tiers, weight rules
 *  - js/domain/reading-report.js    • Qué datos de cada oferta no se pudieron leer (solo cuenta)
 *  - js/domain/discogs-parser.js    • Wantlist & Release HTML parser, seller grouping
 *  - js/domain/optimizer-service.js • Multi-vendor smart purchase candidates solver
 *  - js/domain/local-matcher.js     • Google Sheets / Excel fuzzy catalog matcher
 *  - js/domain/scan-plan.js         • Reglas del escaneo: lote, tiempo restante, resultado por disco
 * 
 * Layer 4: Orchestration & Services
 * 
 * Layer 5: UI Presentation Components
 *  - js/ui/smart-purchase-renderer.js • HTML y eventos de la tarjeta de compra inteligente (opciones A y B)
 *  - js/ui/seller-card-renderer.js  • Tarjeta de cada vendedor en la grilla de resultados
 *  - js/ui/bindings-navigation.js   • Eventos de navegación: menú, pestañas, wizard, volver, modales, país
 *  - js/ui/bindings-tools.js        • Eventos de herramientas: colección, registro, exportar, importar, configuración
 *  - js/ui/bindings-scan.js         • Eventos de escaneo y filtros
 *  - js/renderers.js                 • Seller ranking directory & stats dashboard
 *  - js/facade.js                    • Backward-compatible global window facade
 */


