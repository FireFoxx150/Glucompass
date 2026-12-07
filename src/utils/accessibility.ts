export type ThemeMode = 'light' | 'dark' | 'system';
export type FontScale = 'standard' | 'large' | 'xlarge';

export interface AccessibilityPrefs {
  theme: ThemeMode;
  fontScale: FontScale;
  highContrast: boolean;
  reducedMotion: boolean;
  colorblindSafe: boolean;
  enhancedFocus: boolean;
}

const STORAGE_KEY = 'diabass_uk_a11y_prefs_v1';

export function getDefaultAccessibilityPrefs(): AccessibilityPrefs {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  return {
    theme: 'light',
    fontScale: 'standard',
    highContrast: false,
    reducedMotion: prefersReducedMotion,
    colorblindSafe: false,
    enhancedFocus: true,
  };
}

export function loadAccessibilityPrefs(): AccessibilityPrefs {
  const defaults = getDefaultAccessibilityPrefs();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AccessibilityPrefs>;
    return {
      theme:
        parsed.theme === 'dark' || parsed.theme === 'light' || parsed.theme === 'system'
          ? parsed.theme
          : defaults.theme,
      fontScale:
        parsed.fontScale === 'large' ||
        parsed.fontScale === 'xlarge' ||
        parsed.fontScale === 'standard'
          ? parsed.fontScale
          : defaults.fontScale,
      highContrast:
        typeof parsed.highContrast === 'boolean'
          ? parsed.highContrast
          : defaults.highContrast,
      reducedMotion:
        typeof parsed.reducedMotion === 'boolean'
          ? parsed.reducedMotion
          : defaults.reducedMotion,
      colorblindSafe:
        typeof parsed.colorblindSafe === 'boolean'
          ? parsed.colorblindSafe
          : defaults.colorblindSafe,
      enhancedFocus:
        typeof parsed.enhancedFocus === 'boolean'
          ? parsed.enhancedFocus
          : defaults.enhancedFocus,
    };
  } catch {
    return defaults;
  }
}

export function saveAccessibilityPrefs(prefs: AccessibilityPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function resolveTheme(theme: ThemeMode): 'light' | 'dark' {
  if (theme === 'dark') return 'dark';
  if (theme === 'light') return 'light';
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function applyAccessibilityPrefsToDom(prefs: AccessibilityPrefs): 'light' | 'dark' {
  const resolved = resolveTheme(prefs.theme);
  const root = document.documentElement;

  root.classList.toggle('dark', resolved === 'dark');
  root.style.colorScheme = resolved;

  root.classList.toggle('a11y-high-contrast', prefs.highContrast);
  root.classList.toggle('a11y-font-large', prefs.fontScale === 'large');
  root.classList.toggle('a11y-font-xlarge', prefs.fontScale === 'xlarge');
  root.classList.toggle('a11y-reduced-motion', prefs.reducedMotion);
  root.classList.toggle('a11y-colorblind', prefs.colorblindSafe);
  root.classList.toggle('a11y-enhanced-focus', prefs.enhancedFocus);

  return resolved;
}
