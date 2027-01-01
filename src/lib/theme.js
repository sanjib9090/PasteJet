const THEMES = ['dark', 'light'];
const THEME_COLORS = { dark: '#0a0b0d', light: '#f7f6f2' };

/** Returns the theme to boot with: saved choice first, system preference second. */
export function getInitialTheme() {
  try {
    const saved = localStorage.getItem('theme');
    if (THEMES.includes(saved)) return saved;
  } catch {
    /* localStorage can be unavailable in private mode */
  }
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches) {
    return 'light';
  }
  return 'dark';
}

/** Applies the theme to the document so CSS variables switch everywhere at once. */
export function applyTheme(theme) {
  const next = THEMES.includes(theme) ? theme : 'dark';
  document.documentElement.dataset.theme = next;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEME_COLORS[next]);
  return next;
}
