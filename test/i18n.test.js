// Traducciones (js/core/i18n.js + js/locales/): español e inglés tienen las mismas claves y variables, y toda
// clave que usa el código o el HTML existe en los diccionarios.
const { test, describe } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const I18n = require('./helpers/i18n.js');

const EXT = path.join(__dirname, '..', 'discogs-match-extension');
const { es, en } = I18n._dicts;

function filesUnder(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'locales' ? [] : filesUnder(p);
    return e.name.endsWith('.js') ? [p] : [];
  });
}
const SCRIPTS = [...filesUnder(path.join(EXT, 'js')), path.join(EXT, 'popup.js')];
const PAGES = ['dashboard.html', 'popup.html'].map(f => path.join(EXT, f));
const read = f => fs.readFileSync(f, 'utf8');
const rel = f => path.relative(EXT, f).replace(/\\/g, '/');

const forms = v => (typeof v === 'string' ? [v] : Object.values(v));
const placeholders = v => [...new Set(forms(v).flatMap(s => s.match(/\{\w+\}/g) || []))].sort();

describe('diccionarios', () => {
  test('español e inglés tienen las mismas claves', () => {
    const esKeys = Object.keys(es), enKeys = Object.keys(en);
    assert.deepStrictEqual(esKeys.filter(k => !(k in en)), [], 'claves solo en español');
    assert.deepStrictEqual(enKeys.filter(k => !(k in es)), [], 'claves solo en inglés');
  });

  test('cada texto usa las mismas variables {x} en los dos idiomas', () => {
    const bad = Object.keys(es).filter(k => k in en && placeholders(es[k]).join() !== placeholders(en[k]).join());
    assert.deepStrictEqual(bad, []);
  });

  test('los plurales tienen "one" y "other" en los dos idiomas', () => {
    const bad = Object.keys(es).filter(k => [es[k], en[k]].some(v => typeof v !== 'string' && !(v && v.one && v.other)));
    assert.deepStrictEqual(bad, []);
  });

  test('ningún texto queda vacío', () => {
    const bad = ['es', 'en'].flatMap(l => Object.entries(I18n._dicts[l]).filter(([, v]) => forms(v).some(s => !String(s).trim())).map(([k]) => `${l}:${k}`));
    assert.deepStrictEqual(bad, []);
  });
});

describe('claves usadas', () => {
  test('cada t(\'clave\') de los scripts existe', () => {
    const missing = [];
    for (const f of SCRIPTS) {
      for (const m of read(f).matchAll(/\bt\(\s*(['"])(\w[\w.]*\w)\1/g)) if (!(m[2] in es)) missing.push(`${rel(f)}: ${m[2]}`);
    }
    assert.deepStrictEqual(missing, []);
  });

  test('las claves en tablas (\'grade.M\', \'nav.backToX\'…) existen', () => {
    // Literales con forma de clave de un espacio de nombres conocido: los mapas que después pasan por t().
    const namespaces = new Set(Object.keys(es).map(k => k.split('.')[0]));
    const missing = [];
    for (const f of SCRIPTS) {
      for (const m of read(f).matchAll(/(['"])([a-z][a-zA-Z]*)\.([a-zA-Z](?:[\w.]*\w)?)\1/g)) {
        const key = `${m[2]}.${m[3]}`;
        if (namespaces.has(m[2]) && !(key in es) && !/^(state|stats|window|document|player)\./.test(key)) missing.push(`${rel(f)}: ${key}`);
      }
    }
    assert.deepStrictEqual(missing, []);
  });

  test('cada data-i18n* del HTML y de los scripts existe', () => {
    const missing = [];
    for (const f of [...PAGES, ...SCRIPTS.filter(f => !f.endsWith('i18n.js'))]) { // i18n.js solo los nombra en comentarios
      for (const m of read(f).matchAll(/data-i18n(?:-[a-z-]+)?="([^"$]+)"/g)) {
        for (const key of m[1].split('|').filter(Boolean)) if (!(key in es)) missing.push(`${rel(f)}: ${key}`);
      }
    }
    assert.deepStrictEqual(missing, []);
  });
});

describe('motor', () => {
  test('interpola, elige plural y formatea números según el idioma', () => {
    try {
      I18n.setLanguage('en');
      assert.strictEqual(I18n.t('sync.records', { n: 1 }), '1 record');
      assert.strictEqual(I18n.t('sync.records', { n: 5000 }), '5,000 records');
      I18n.setLanguage('es');
      assert.strictEqual(I18n.t('sync.records', { n: 5000 }), '5.000 discos');
      assert.strictEqual(I18n.t('clave.que.no.existe'), 'clave.que.no.existe');
    } finally {
      I18n.setLanguage('es');
    }
  });
});
