// Light / dark choice, saved on this device. Light is the default; +html.tsx applies it before first paint.
export type Theme = 'light' | 'dark';
const KEY = 'beyond-theme';

export function getTheme(): Theme {
  try {
    return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function setTheme(t: Theme) {
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* private mode: still switch for this visit */
  }
  document.documentElement.classList.toggle('dark', t === 'dark');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#171211' : '#fffaf8');
}
