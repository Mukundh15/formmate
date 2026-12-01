export type Theme = 'system' | 'light' | 'dark';

const dark = matchMedia('(prefers-color-scheme: dark)');
let current: Theme = 'system';

function apply() {
  document.documentElement.classList.toggle('dark', current === 'dark' || (current === 'system' && dark.matches));
}

export async function loadTheme() {
  dark.addEventListener('change', apply);
  const { theme } = await chrome.storage.local.get('theme');
  current = (theme as Theme | undefined) ?? 'system';
  apply();
  return current;
}

export function setTheme(theme: Theme) {
  current = theme;
  apply();
  return chrome.storage.local.set({ theme });
}

export const getTheme = () => current;
