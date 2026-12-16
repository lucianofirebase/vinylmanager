// Carga el módulo de traducción y los diccionarios en Node (globalThis.I18n / globalThis.t), en español
// salvo que se pida otro idioma: los módulos de dominio usan t() al armar textos.
const I18n = require('../../discogs-match-extension/js/core/i18n.js');
require('../../discogs-match-extension/js/locales/es-static.js');
require('../../discogs-match-extension/js/locales/en-static.js');
require('../../discogs-match-extension/js/locales/es.js');
require('../../discogs-match-extension/js/locales/en.js');
I18n.setLanguage('es');
module.exports = I18n;
