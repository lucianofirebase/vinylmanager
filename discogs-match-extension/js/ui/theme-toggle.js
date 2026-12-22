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
      btn.title = isNoir ? t('theme.toLight') : t('theme.toDark');
      const icon = btn.querySelector('.material-symbols-outlined');
      if (icon) icon.textContent = isNoir ? 'light_mode' : 'dark_mode';
    }
  }

  let wanted = null;
  // El tema nuevo se descubre como un círculo que crece desde el botón. Sin soporte o con "reducir movimiento", directo.
  function switchTheme(theme, btn) {
    wanted = theme;
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || document.hidden || typeof document.startViewTransition !== 'function') { applyTheme(theme); return; }
    const box = btn.getBoundingClientRect();
    const x = box.width ? box.left + box.width / 2 : innerWidth;
    const y = box.width ? box.top + box.height / 2 : 0;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    root.classList.add('is-theme-switching');
    const change = document.startViewTransition(() => applyTheme(wanted)); // con dos clics seguidos vale el último
    change.ready.then(() => root.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 380, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', pseudoElement: '::view-transition-new(root)' }
    )).catch(() => {});
    change.finished.catch(() => {}).then(() => root.classList.remove('is-theme-switching'));
  }

  applyTheme(readTheme());

  document.addEventListener('DOMContentLoaded', () => {
    applyTheme(readTheme());
    const btn = document.getElementById('btn-theme-toggle');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const next = readTheme() === 'noir' ? 'light' : 'noir';
      try { localStorage.setItem(KEY, next); } catch (e) {}
      switchTheme(next, btn);
    });
  });
})();
