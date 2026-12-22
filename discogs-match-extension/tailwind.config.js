/**
 * Diseño nuevo (rama rediseno): las clases que ya usa el código se vuelven a generar con la letra, los colores
 * y las esquinas de tokens.css. `node tools/build-base-css.js` escribe base.css con esto.
 * Los colores apuntan a variables: el tema oscuro solo cambia las variables.
 */
const path = require('path');

const v = (name) => `color-mix(in srgb, var(--${name}) calc(<alpha-value> * 100%), transparent)`;
const NAMES = ['bone', 'ivory-warm', 'pure-white', 'pitch-black', 'muted-graphite', 'soft-stone', 'hairline-dark', 'hairline-light',
  'hairline-subtle', 'surface-low', 'surface-mid', 'prada-red', 'prada-red-dark', 'prada-red-bg', 'prada-blue', 'prada-blue-night',
  'prada-cerulean', 'prada-emerald', 'prada-emerald-bg', 'prada-ochre', 'prada-ochre-bg', 'surface', 'surface-container',
  'surface-container-low', 'surface-container-high', 'surface-container-lowest', 'on-surface', 'on-background', 'background', 'primary', 'on-primary',
  'primary-container', 'tertiary', 'outline', 'outline-variant', 'text-main', 'text-muted'];
// Escalas de Tailwind (emerald-50…950) reducidas a cuatro papeles: fondo suave, línea, medio y tinta.
const scale = (key) => Object.fromEntries([50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map(n =>
  [n, v(`${key}-${n <= 100 ? 'tint' : n <= 400 ? 'line' : n <= 600 ? 'mid' : 'ink'}`)]));
const FAMILIES = { ok: ['emerald', 'green', 'teal'], info: ['blue', 'sky', 'indigo'], warn: ['amber', 'yellow', 'orange'], bad: ['red', 'rose'],
  plain: ['stone', 'zinc', 'gray', 'slate', 'neutral'] };

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [path.join(__dirname, 'dashboard.html'), path.join(__dirname, 'motion.js'), path.join(__dirname, 'js/**/*.js')],
  theme: {
    extend: {
      colors: Object.assign(Object.fromEntries(NAMES.map(n => [n, v(n)])),
        ...Object.entries(FAMILIES).flatMap(([key, names]) => names.map(n => ({ [n]: scale(key) })))),
      fontFamily: { sans: ['var(--font-read)'], mono: ['var(--font-read)'] },
      // Nada de mayúsculas espaciadas: todo el texto va con su espaciado natural.
      letterSpacing: { tighter: '0', tight: '0', normal: '0', wide: '0', wider: '0', widest: '0' },
      boxShadow: { '2xs': 'none', xs: 'none', sm: 'none', DEFAULT: 'none', md: 'var(--shadow-pop)', lg: 'var(--shadow-pop)', xl: 'var(--shadow-pop)', '2xl': 'var(--shadow-pop)' }
    }
  },
  plugins: []
};
