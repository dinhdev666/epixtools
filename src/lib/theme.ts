export type ThemeMode = 'light' | 'system' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'epixtools-theme';
export const THEME_EVENT = 'epixtools-theme-change';
const DARK_QUERY = '(prefers-color-scheme: dark)';

let memoryTheme: ThemeMode | null = null;

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'system' || value === 'dark';
}

export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  if (mode === 'light' || mode === 'dark') return mode;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light';
  }
  return 'light';
}

export function applyTheme(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const resolved = resolveTheme(mode);
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;
}

/** Read the saved appearance. Falls back to an in-tab value if storage is blocked. */
export function readStoredTheme(): ThemeMode {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isThemeMode(stored)) return stored;
  } catch {
    // Private browsing or blocked storage: keep working in memory.
  }
  return memoryTheme ?? 'system';
}

export function persistTheme(mode: ThemeMode): void {
  memoryTheme = mode;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Storage failure must not stop the appearance from changing in this tab.
  }
  applyTheme(mode);
  window.dispatchEvent(new Event(THEME_EVENT));
}

export function subscribeTheme(onChange: () => void): () => void {
  const media = window.matchMedia(DARK_QUERY);
  const handleSystemChange = () => {
    applyTheme(readStoredTheme());
    onChange();
  };
  const handleStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY) return;
    memoryTheme = null;
    applyTheme(readStoredTheme());
    onChange();
  };
  const handleLocalChange = () => {
    applyTheme(readStoredTheme());
    onChange();
  };
  media.addEventListener('change', handleSystemChange);
  window.addEventListener('storage', handleStorage);
  window.addEventListener(THEME_EVENT, handleLocalChange);
  return () => {
    media.removeEventListener('change', handleSystemChange);
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener(THEME_EVENT, handleLocalChange);
  };
}
