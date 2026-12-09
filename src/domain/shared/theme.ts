export type ThemeMode = 'dark' | 'light';

export interface ThemeControlAttrs {
  ariaLabel: string;
  ariaPressed: boolean;
  title: string;
  nextTheme: ThemeMode;
  visibleLabel: string;
}

/**
 * Keeps aria-label, visible label ("Light"), and aria-pressed 100% semantically aligned:
 * "Toggle Light Paper theme" has aria-pressed=true strictly when Light Paper mode is active,
 * and aria-pressed=false when Dark Void default mode is active.
 */
export function getThemeControlAttrs(theme: ThemeMode): ThemeControlAttrs {
  const isLight = theme === 'light';
  return {
    ariaLabel: 'Toggle Light Paper theme',
    ariaPressed: isLight,
    title: isLight ? 'Light Paper mode active (click for Dark Void)' : 'Dark Void active (click for Light Paper)',
    nextTheme: isLight ? 'dark' : 'light',
    visibleLabel: 'Light',
  };
}
