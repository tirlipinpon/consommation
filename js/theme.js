const STORAGE_KEY = 'conso-theme';

/** @returns {'light' | 'dark'} */
export function getStoredTheme() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    /* private mode */
  }
  if (typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

/** @returns {'light' | 'dark'} */
export function getTheme() {
  const attr = document.documentElement.getAttribute('data-theme');
  if (attr === 'dark' || attr === 'light') return attr;
  return getStoredTheme();
}

/**
 * @param {'light' | 'dark'} theme
 * @param {{ persist?: boolean }} [opts]
 */
export function applyTheme(theme, opts = {}) {
  const { persist = true } = opts;
  document.documentElement.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    const fromCss = getComputedStyle(document.documentElement)
      .getPropertyValue('--theme-color')
      .trim();
    if (fromCss) meta.setAttribute('content', fromCss);
  }
  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      /* private mode */
    }
  }
  document.dispatchEvent(new CustomEvent('conso:theme', { detail: { theme } }));
}

/** @returns {'light' | 'dark'} */
export function toggleTheme() {
  const next = getTheme() === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  return next;
}

/**
 * Wire a toggle button: labels, pressed state, click.
 * @param {HTMLButtonElement | null} btn
 */
export function bindThemeToggle(btn) {
  if (!btn) return;

  const sync = () => {
    const dark = getTheme() === 'dark';
    btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
    btn.setAttribute(
      'aria-label',
      dark ? 'Activer le mode clair' : 'Activer le mode sombre',
    );
    btn.title = dark ? 'Mode clair' : 'Mode sombre';
  };

  applyTheme(getTheme(), { persist: false });
  sync();
  btn.addEventListener('click', () => {
    toggleTheme();
    sync();
  });
  document.addEventListener('conso:theme', sync);
}
