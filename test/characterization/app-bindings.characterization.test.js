/**
 * Caracterización de los bindings de app.js (etapa 3.4).
 * Intercepta addEventListener antes de que cargue la página y registra cada conexión
 * (elemento, evento, código del handler con espacios normalizados). Mover el código sin cambios
 * deja el inventario idéntico; un listener perdido o duplicado lo cambia.
 * Además prueba algunos comportamientos visibles de esos bindings.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { openDashboard } = require('../helpers/load-dashboard');

const SNAP = path.join(__dirname, '__snapshots__', 'appBindings.json');
const UPDATE = process.env.UPDATE_SNAPSHOTS === '1';

function recordListeners() {
  window.__listeners = [];
  // El aviso de "sin aceleración por GPU" depende de la máquina (en CI no hay GPU): se da por cerrado.
  try { localStorage.setItem('dismissed_gpu_warning', 'true'); } catch (e) {}
  const describeTarget = (t) => {
    if (t === window) return 'window';
    if (t === document) return 'document';
    if (!t || !t.tagName) return String(t && t.constructor && t.constructor.name);
    if (t.id) return '#' + t.id;
    const cls = (t.getAttribute('class') || '').trim().split(/\s+/).slice(0, 2).join('.');
    return t.tagName.toLowerCase() + (cls ? '.' + cls : '');
  };
  const orig = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, opts) {
    try {
      const src = typeof fn === 'function' ? Function.prototype.toString.call(fn) : String(fn);
      // El handler de arranque de app.js es lo que se parte en 3.4: se registra sin su código.
      if (type === 'DOMContentLoaded' && src.includes('initApp()')) { window.__listeners.push(`${describeTarget(this)} ${type} <arranque de app.js>`); return orig.call(this, type, fn, opts); }
      window.__listeners.push(`${describeTarget(this)} ${type} ${src.replace(/\s+/g, ' ').trim()}`);
    } catch (e) {}
    return orig.call(this, type, fn, opts);
  };
}

describe('caracterización: bindings de app.js', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension', initScript: recordListeners }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('inventario de listeners conectados al cargar', async () => {
    const list = await ctx.page.evaluate(() => window.__listeners.slice());
    const counts = {};
    for (const l of list) counts[l] = (counts[l] || 0) + 1;
    const inventory = Object.keys(counts).sort().map(k => (counts[k] > 1 ? `${counts[k]}x ` : '') + k);
    if (UPDATE || !fs.existsSync(SNAP)) {
      fs.writeFileSync(SNAP, JSON.stringify({ total: list.length, inventory }, null, 2) + '\n');
      return;
    }
    const expected = JSON.parse(fs.readFileSync(SNAP, 'utf8'));
    const missing = expected.inventory.filter(x => !inventory.includes(x));
    const extra = inventory.filter(x => !expected.inventory.includes(x));
    assert.deepStrictEqual({ missing: missing.map(s => s.slice(0, 160)), extra: extra.map(s => s.slice(0, 160)) }, { missing: [], extra: [] });
    assert.strictEqual(list.length, expected.total, 'cantidad total de listeners');
  });

  test('comportamiento: pestañas, filtro, Escape y botones de volver', async () => {
    const r = await ctx.page.evaluate(() => {
      const out = {};
      const calls = [];
      const wrap = (name) => { const o = window[name]; window[name] = (...a) => { calls.push([name, ...a.filter(x => typeof x !== 'object')]); }; return () => { window[name] = o; }; };
      const restore = ['switchTab', 'renderResults', 'navigateToView', 'handleHierarchicalBack', 'openSettingsModal', 'openExportSheetsModal'].map(wrap);
      try {
        const click = (id) => { const el = document.getElementById(id); if (el) el.click(); return !!el; };
        out.tabs = ['tab-btn-stats', 'tab-btn-sellers'].map(click);
        filterCountry.dispatchEvent(new Event('change'));
        sortBy.dispatchEvent(new Event('change'));
        out.back = ['nav-back-btn', 'btn-back-to-wants', 'btn-back-to-wizard'].map(click);
        out.modals = ['btn-open-settings', 'export-sheets-sidebar-btn'].map(click);
        out.calls = calls.slice();
      } finally { restore.forEach(f => f()); }
      // Escape cierra un modal abierto
      const modal = document.querySelector('.modal-overlay');
      if (modal) {
        modal.style.display = 'flex'; modal.classList.add('active', 'show', 'open');
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        out.escapeClosed = modal.style.display === 'none' || !modal.classList.contains('active');
      }
      return out;
    });
    if (UPDATE || !fs.existsSync(SNAP.replace('.json', '.behavior.json'))) {
      fs.writeFileSync(SNAP.replace('.json', '.behavior.json'), JSON.stringify(r, null, 2) + '\n');
      return;
    }
    assert.deepStrictEqual(r, JSON.parse(fs.readFileSync(SNAP.replace('.json', '.behavior.json'), 'utf8')));
  });
});
