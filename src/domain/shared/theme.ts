export type ThemeMode = 'dark' | 'light';

export interface ThemeControlAttrs {
  ariaLabel: string;
  ariaPressed: boolean;
  title: string;
  nextTheme: ThemeMode;
  visibleLabel: string;
}

/**
 * Keeps aria-label, target visible label ("Light" in Dark Void, "Dark" in Light Paper),
 * and aria-pressed 100% semantically aligned:
 * "Toggle Light Paper theme" has aria-pressed=true strictly when Light Paper mode is active,
 * and aria-pressed=false when Dark Void default mode is active.
 */
export function getThemeControlAttrs(theme: ThemeMode): ThemeControlAttrs {
  const isLight = theme === 'light';
  return {
    ariaLabel: isLight ? 'Switch to Dark Void theme' : 'Switch to Light Paper theme',
    ariaPressed: isLight,
    title: isLight ? 'Light Paper mode active (click for Dark Void)' : 'Dark Void active (click for Light Paper)',
    nextTheme: isLight ? 'dark' : 'light',
    visibleLabel: isLight ? 'Dark' : 'Light',
  };
}
