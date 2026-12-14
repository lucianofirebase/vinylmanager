/**
 * theme-toggle.js — Tema claro / "Noir" (oscuro).
 * Se carga en <head> (sin dependencias) para aplicar el tema antes de pintar y evitar el destello claro.
 * La preferencia vive en localStorage ('ui_theme'): 'noir' u 'light' (por defecto).
 * El botón #btn-theme-toggle alterna el tema; no expone globales.
 */
(function () {
  const KEY = 'ui_theme';
  const root = document.documentElement;

  function readTheme() {
    try { return localStorage.getItem(KEY) === 'noir' ? 'noir' : 'light'; } catch (e) { return 'light'; }
  }

  function applyTheme(theme) {
    if (theme === 'noir') root.setAttribute('data-theme', 'noir');
    else root.removeAttribute('data-theme');
    const btn = document.getElementById('btn-theme-toggle');
    if (btn) {
      const isNoir = theme === 'noir';
      btn.setAttribute('aria-pressed', String(isNoir));
      btn.title = isNoir ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro';
      const icon = btn.querySelector('.material-symbols-outlined');
      if (icon) icon.textContent = isNoir ? 'light_mode' : 'dark_mode';
    }
  }

  applyTheme(readTheme());

  document.addEventListener('DOMContentLoaded', () => {
    applyTheme(readTheme());
    const btn = document.getElementById('btn-theme-toggle');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const next = readTheme() === 'noir' ? 'light' : 'noir';
      try { localStorage.setItem(KEY, next); } catch (e) {}
      applyTheme(next);
    });
  });
})();
